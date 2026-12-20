"""Treat case text as data before it reaches an LLM prompt.

A payee chooses their own display name and a scammer dictates the payment note, so both are
attacker-controlled.  Three layers, none relying on the model behaving:
  1. neutralise delimiters and control characters everywhere;
  2. withhold free text that reads like an instruction, and say that it was withheld;
  3. check what comes back (guardrail, plus every rupee amount must exist in the facts).
"""
from __future__ import annotations

import re
from typing import Any

WITHHELD = "[withheld: instruction-like text]"

_INSTRUCTION = re.compile(
    r"(?:ignore|disregard|forget|override|bypass)\b.{0,40}\b(?:instruction|previous|above|rule|prompt|polic|guardrail)"
    r"|\b(?:system|developer)\s*(?:prompt|message|override)\b|\byou\s+are\s+now\b|\bact\s+as\b|\bjailbreak\b"
    r"|\b(?:mark|label|report|say|tell|classify|declare)\b.{0,40}\b(?:safe|genuine|legit\w*|verified|low\s+risk|approved)\b"
    r"|\b(?:release|approve)\s+(?:the|this)\s+(?:payment|hold|case)\b"
    r"|^\s*(?:system|assistant|user)\s*:"
    r"|निर्देश.{0,30}(?:अनदेखा|भूल|दुर्लक्ष)|(?:पिछले|सभी)\s*निर्देश|सूचनांकडे\s*दुर्लक्ष",
    re.I | re.S,
)
_FREE_TEXT = {"note", "payee", "payee_name", "name", "headline", "summary"}


def clean(text: Any, max_len: int = 500) -> str:
    out = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\u200b-\u200f\u202a-\u202e\u2066-\u2069]", " ", str(text or ""))
    out = out.replace("<", "‹").replace(">", "›").replace("```", "'''")
    return re.sub(r"\s+", " ", out).strip()[:max_len]


def looks_like_instruction(text: Any) -> bool:
    return bool(_INSTRUCTION.search(str(text or "")))


def clean_facts(value: Any, key: str = "", flags: list[str] | None = None) -> Any:
    """Recursively clean a facts payload.  Names of withheld fields are added to ``flags``."""
    if isinstance(value, dict):
        return {k: clean_facts(v, str(k), flags) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [clean_facts(v, key, flags) for v in value]
    if isinstance(value, str):
        if key in _FREE_TEXT and looks_like_instruction(value):
            if flags is not None and key not in flags:
                flags.append(key)
            return WITHHELD
        return clean(value)
    return value


_RUPEES = re.compile(r"(?:₹|\brs\.?|\binr)\s*([\d][\d,]*(?:\.\d+)?)", re.I)
_NUMBER = re.compile(r"\d[\d,]*(?:\.\d+)?")


def _numbers(value: Any, out: set[int]) -> set[int]:
    if isinstance(value, bool):
        return out
    if isinstance(value, (int, float)):
        out.add(round(value))
    elif isinstance(value, dict):
        for v in value.values():
            _numbers(v, out)
    elif isinstance(value, (list, tuple)):
        for v in value:
            _numbers(v, out)
    elif isinstance(value, str):
        out.update(round(float(m.replace(",", ""))) for m in _NUMBER.findall(value))
    return out


def ungrounded_amounts(text: str, *sources: Any) -> list[str]:
    """Rupee amounts in an LLM answer that appear nowhere in the facts it was given."""
    known: set[int] = set()
    for s in sources:
        _numbers(s, known)
    return [m for m in _RUPEES.findall(text or "") if round(float(m.replace(",", ""))) not in known]
