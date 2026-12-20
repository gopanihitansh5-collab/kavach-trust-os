"""LLM client with multi-provider fallback.

Order of attempts for every call:
  1. Agentic orchestration service (if AGENTIC_URL is set): it picks the best verified model itself.
  2. NVIDIA NIM models in KAVACH_NIM_MODELS order.
  3. Fallback OpenAI-compatible provider models (FALLBACK_MODELS).
A model that fails is put on a short cooldown so the next call skips it.
If every attempt fails (or KAVACH_OFFLINE=1), callers receive ``None`` and use their
deterministic fallback, so the product keeps working without any LLM.
"""
from __future__ import annotations

import asyncio
import json
import logging
import re
import time
from collections import deque
from dataclasses import dataclass, field
from typing import Any

import httpx

from .config import settings

log = logging.getLogger("kavach.llm")


@dataclass
class LLMResult:
    text: str
    model: str
    provider: str
    latency_ms: float
    fallback: bool  # True when the first choice in the chain was not the one that answered


@dataclass
class _Target:
    provider: str
    base_url: str
    api_key: str
    model: str
    extra: dict = field(default_factory=dict)

    @property
    def name(self) -> str:
        return f"{self.provider}/{self.model}" if self.provider != "nvidia" else self.model


@dataclass
class LLMStats:
    calls: int = 0
    fallbacks: int = 0
    failures: int = 0
    total_latency_ms: float = 0.0
    last_model: str | None = None
    last_latency_ms: float | None = None

    @property
    def avg_latency_ms(self) -> float:
        return round(self.total_latency_ms / self.calls, 1) if self.calls else 0.0


@dataclass
class _TargetStats:
    ok: int = 0
    failed: int = 0
    last_error: str | None = None
    latencies: deque = field(default_factory=lambda: deque(maxlen=200))


def _quantile(values: Any, q: float) -> float | None:
    ordered = sorted(values)
    return round(ordered[min(len(ordered) - 1, int(q * len(ordered)))], 1) if ordered else None


class LLMClient:
    def __init__(self) -> None:
        self.stats = LLMStats()
        self._cooldown: dict[str, float] = {}
        self.by_target: dict[str, _TargetStats] = {}
        self.by_surface: dict[str, dict[str, int]] = {}
        self._http: httpx.AsyncClient | None = None
        self._http_loop: Any = None
        self.targets: list[_Target] = []
        if settings.nvidia_api_key:
            for m in settings.nim_models:
                extra = {}
                if "nemotron" in m:  # answer directly; reasoning traces add latency and eat tokens
                    extra = {"chat_template_kwargs": {"enable_thinking": False}}
                self.targets.append(_Target("nvidia", settings.nvidia_base_url, settings.nvidia_api_key, m, extra))
        if settings.fallback_api_key and settings.fallback_base_url:
            for m in settings.fallback_models:
                self.targets.append(_Target("fallback", settings.fallback_base_url, settings.fallback_api_key, m))

    def _client(self) -> httpx.AsyncClient:
        """One pooled client per event loop (recreated after a loop closes, e.g. in tests)."""
        loop = asyncio.get_running_loop()
        if self._http is None or self._http.is_closed or self._http_loop is not loop:
            self._http = httpx.AsyncClient(timeout=settings.llm_timeout_s)
            self._http_loop = loop
        return self._http

    @property
    def mode(self) -> str:
        if settings.offline or (not self.targets and not settings.agentic_url):
            return "offline"
        return "agentic" if settings.agentic_url else "direct"

    def chain(self) -> list[str]:
        names = [t.name for t in self.targets]
        return (["agentic/auto"] + names) if settings.agentic_url else names

    def health(self) -> dict[str, Any]:
        """Provider-chain status without exposing keys or endpoints credentials."""
        now = time.monotonic()
        return {
            "mode": self.mode,
            "chain": self.chain(),
            "configured": [
                {"name": t.name, "provider": t.provider, "cooldown_s": round(max(0.0, self._cooldown.get(t.name, 0.0) - now), 1)}
                for t in self.targets
            ],
            "agentic_configured": bool(settings.agentic_url),
            "cooldowns": {k: round(max(0.0, v - now), 1) for k, v in self._cooldown.items() if v > now},
            "calls": self.stats.calls,
            "fallbacks": self.stats.fallbacks,
            "failures": self.stats.failures,
            "last_model": self.stats.last_model,
            "last_latency_ms": self.stats.last_latency_ms,
            "avg_latency_ms": self.stats.avg_latency_ms,
        }

    def note_surface(self, surface: str, outcome: str) -> None:
        """Count how a feature was actually answered: llm, deterministic, guardrail_blocked, ungrounded."""
        row = self.by_surface.setdefault(surface, {})
        row[outcome] = row.get(outcome, 0) + 1

    def telemetry(self) -> dict[str, Any]:
        """Latency and fallback picture since this process started (no prompts, no keys)."""
        targets = []
        for name, s in self.by_target.items():
            total = s.ok + s.failed
            targets.append({"name": name, "attempts": total, "ok": s.ok, "failed": s.failed,
                            "success_rate": round(s.ok / total, 3) if total else None,
                            "p50_ms": _quantile(s.latencies, 0.5), "p95_ms": _quantile(s.latencies, 0.95),
                            "last_error": s.last_error})
        return {"mode": self.mode, "calls": self.stats.calls, "fallbacks": self.stats.fallbacks,
                "exhausted": self.stats.failures, "targets": targets, "surfaces": self.by_surface}

    async def complete(self, system: str, user: str, *, max_tokens: int = 300, temperature: float = 0.2) -> LLMResult | None:
        if self.mode == "offline":
            return None
        first = True
        if settings.agentic_url and self._available("agentic"):
            res = await self._agentic(system, user, max_tokens)
            if res:
                return self._record(res, fallback=False)
            first = False
        for t in self.targets:
            if not self._available(t.name):
                first = False
                continue
            res = await self._openai_compat(t, system, user, max_tokens, temperature)
            if res:
                return self._record(res, fallback=not first)
            first = False
        self.stats.failures += 1
        return None

    async def complete_json(self, system: str, user: str, *, max_tokens: int = 300) -> tuple[dict | None, LLMResult | None]:
        res = await self.complete(system + "\nRespond with a single JSON object only. No prose, no code fences.", user,
                                  max_tokens=max_tokens, temperature=0.0)
        if not res:
            return None, None
        return parse_json(res.text), res

    # ---- internals -------------------------------------------------------
    def _available(self, name: str) -> bool:
        return self._cooldown.get(name, 0.0) <= time.monotonic()

    def _fail(self, name: str, why: str) -> None:
        log.warning("llm target %s failed: %s", name, why[:200])
        self._cooldown[name] = time.monotonic() + settings.llm_cooldown_s
        s = self.by_target.setdefault(name, _TargetStats())
        s.failed += 1
        # A category only: exception text can contain URLs.
        s.last_error = why.split(" status=")[0] if why.startswith("HTTP") else why.split("(")[0][:40]

    def _record(self, res: LLMResult, *, fallback: bool) -> LLMResult:
        res.fallback = fallback
        s = self.by_target.setdefault("agentic" if res.provider == "agentic" else res.model, _TargetStats())
        s.ok += 1
        s.latencies.append(res.latency_ms)
        self.stats.calls += 1
        self.stats.total_latency_ms += res.latency_ms
        self.stats.fallbacks += int(fallback)
        self.stats.last_model, self.stats.last_latency_ms = res.model, res.latency_ms
        return res

    async def _openai_compat(self, t: _Target, system: str, user: str, max_tokens: int, temperature: float) -> LLMResult | None:
        body = {
            "model": t.model,
            "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}],
            "max_tokens": max_tokens,
            "temperature": temperature,
            **t.extra,
        }
        started = time.perf_counter()
        try:
            r = await self._client().post(f"{t.base_url.rstrip('/')}/chat/completions", json=body,
                                      headers={"Authorization": f"Bearer {t.api_key}"})
            if r.status_code != 200:
                self._fail(t.name, f"HTTP {r.status_code}")
                return None
            msg = r.json()["choices"][0]["message"]
            text = strip_think(msg.get("content") or "")
            if not text.strip():
                self._fail(t.name, "empty content")
                return None
        except Exception as exc:  # network, timeout, malformed JSON
            self._fail(t.name, repr(exc))
            return None
        return LLMResult(text.strip(), t.name, t.provider, round((time.perf_counter() - started) * 1000, 1), False)

    async def _agentic(self, system: str, user: str, max_tokens: int) -> LLMResult | None:
        started = time.perf_counter()
        headers = {"x-api-key": settings.agentic_api_key} if settings.agentic_api_key else {}
        payload = {
            "task": f"{system}\n\n---\n{user}",
            "task_type": "general",
            "constraints": {"quality_profile": "speed", "max_attempts": 2},
            "options": {"max_tokens": max_tokens},
        }
        try:
            r = await self._client().post(f"{settings.agentic_url.rstrip('/')}/v1/orchestrate", json=payload, headers=headers)
            data = r.json()
            ex = data.get("execution") or {}
            text = strip_think(ex.get("text") or "")
            if r.status_code != 200 or data.get("status") == "failed" or not text.strip():
                self._fail("agentic", f"HTTP {r.status_code} status={data.get('status')}")
                return None
        except Exception as exc:
            self._fail("agentic", repr(exc))
            return None
        model = f"agentic→{ex.get('model') or '?'}"
        return LLMResult(text.strip(), model, "agentic", round((time.perf_counter() - started) * 1000, 1), False)


_THINK = re.compile(r"<think>.*?</think>", re.S | re.I)


def strip_think(text: str) -> str:
    return _THINK.sub("", text).strip()


def parse_json(text: str) -> dict | None:
    """Lenient JSON extraction: handles code fences and leading/trailing prose."""
    text = text.strip().removeprefix("```json").removeprefix("```").removesuffix("```").strip()
    try:
        out = json.loads(text)
        return out if isinstance(out, dict) else None
    except json.JSONDecodeError:
        m = re.search(r"\{.*\}", text, re.S)
        if not m:
            return None
        try:
            out = json.loads(m.group(0))
            return out if isinstance(out, dict) else None
        except json.JSONDecodeError:
            return None


llm = LLMClient()
