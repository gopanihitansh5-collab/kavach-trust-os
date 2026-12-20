"""Live web intelligence for the Trust Council, backed by Exa search.

Graph Analyst uses this on payments that are not auto-released: it searches the
public web for fresh reports on the payee name / payment note so the evidence
file carries today's scam patterns, not only the static rules.  Everything here
is evidence only.  It never changes the risk score, the decision thresholds or
the final action; kavach.decision still decides.

Without EXA_API_KEY (or with KAVACH_OFFLINE=1) lookup() returns immediately with
available=False and the product works exactly as before.
"""
from __future__ import annotations

import hashlib
import re
import time
from typing import Any

import httpx

from . import untrusted
from .config import settings

EXA_URL = "https://api.exa.ai/search"
CACHE_TTL_S = 900.0
_CACHE: dict[str, tuple[float, dict[str, Any]]] = {}

_TOPICS = (
    "digital arrest", "police impersonation", "cbi", "customs", "courier",
    "parcel", "drugs", "fake", "fraud", "scam", "phishing", "upi", "kyc",
    "job offer", "task", "investment", "refund", "lottery", "army",
)


def _key(query: str) -> str:
    return hashlib.sha256(query.encode("utf-8")).hexdigest()[:20]


def build_query(payment: dict[str, Any]) -> str:
    """Build a privacy-conscious query: payee name and note only, no user or account data."""
    name = untrusted.clean(payment.get("payee_name") or "", 80)
    name = re.sub(r"[^\w\s\u0900-\u097F]+", " ", name)
    name_words = [w for w in name.split() if not w.isdigit()][:5]
    note = untrusted.clean(payment.get("note") or "", 80)
    note = re.sub(r"\d{4,}", " ", note)
    note_words = [w for w in re.findall(r"[A-Za-z\u0900-\u097F]+", note) if len(w) > 2][:6]
    subject = " ".join(name_words) or "UPI payee"
    return (" ".join([subject, "UPI payment scam fraud report", " ".join(note_words)])).strip()


def _topics_in(text: str) -> list[str]:
    low = text.lower()
    return [t for t in _TOPICS if t in low]


def _safe_url(url: Any) -> str:
    u = str(url or "").strip()
    return u[:300] if u.startswith(("https://", "http://")) else ""


def lookup(payment: dict[str, Any], *, force: bool = False) -> dict[str, Any]:
    """Run one cached Exa search.  Never raises; returns an auditable evidence block."""
    query = build_query(payment)
    if not force and not settings.exa_api_key:
        return {"available": False, "provider": "exa", "reason": "not_configured",
                "query": query, "results": [], "topics": [], "latency_ms": 0.0}
    if not force and settings.offline:
        return {"available": False, "provider": "exa", "reason": "offline",
                "query": query, "results": [], "topics": [], "latency_ms": 0.0}
    key = _key(query)
    now = time.monotonic()
    hit = _CACHE.get(key)
    if hit and now - hit[0] < CACHE_TTL_S and not force:
        cached = dict(hit[1])
        cached["cached"] = True
        return cached
    started = time.perf_counter()
    try:
        resp = httpx.post(
            EXA_URL,
            headers={"x-api-key": settings.exa_api_key, "content-type": "application/json"},
            json={
                "query": query,
                "numResults": 3,
                "type": "auto",
                "contents": {"highlights": {"numSentences": 2}},
            },
            timeout=settings.exa_timeout_s,
        )
        resp.raise_for_status()
        raw = resp.json()
        results: list[dict[str, Any]] = []
        topics: list[str] = []
        for item in (raw.get("results") or [])[:3]:
            highlights = item.get("highlights") or []
            if not isinstance(highlights, list):
                highlights = []
            clean_highlights = [untrusted.clean(h, 220) for h in highlights[:2]]
            title = untrusted.clean(item.get("title") or "", 120)
            url = _safe_url(item.get("url"))
            if not (title or clean_highlights) or not url:
                continue
            results.append({"title": title, "url": url, "highlights": clean_highlights})
            for t in _topics_in(title + " " + " ".join(clean_highlights)):
                if t not in topics:
                    topics.append(t)
        out: dict[str, Any] = {
            "available": True,
            "provider": "exa",
            "query": query,
            "results": results,
            "result_count": len(results),
            "topics": topics[:5],
            "latency_ms": round((time.perf_counter() - started) * 1000, 1),
        }
        _CACHE[key] = (now, out)
        if len(_CACHE) > 128:
            for k in sorted(_CACHE, key=lambda k: _CACHE[k][0])[:32]:
                _CACHE.pop(k, None)
        return out
    except Exception as exc:  # network, quota, bad key: never break the assessment
        return {"available": False, "provider": "exa", "reason": "error",
                "error": type(exc).__name__, "query": query, "results": [],
                "topics": [], "latency_ms": round((time.perf_counter() - started) * 1000, 1)}


def summary_line(web: dict[str, Any]) -> str:
    if not web.get("available"):
        reason = str(web.get("reason") or "unavailable").replace("_", " ")
        return f"Live web search (Exa) not run: {reason}."
    n = int(web.get("result_count") or 0)
    topics = ", ".join(web.get("topics") or []) or "no scam keywords"
    suffix = " (cached)" if web.get("cached") else ""
    return f"Live web search (Exa) returned {n} public result(s){suffix}; topics: {topics}."
