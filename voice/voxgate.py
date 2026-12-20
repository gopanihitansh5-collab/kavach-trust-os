"""VoxGate for Kavach — approved questions, sensitive-input gate, explained scorecard, human review.

Adapted from the VoxGate pattern for regulated voice intake:
  * approved questions stay verbatim; the model handles only the conversation around them;
  * sensitive input (OTP, PIN, CVV, card numbers) is never accepted or stored;
  * an additive, explained scorecard shows every point's reason;
  * risky outcomes are parked for a named human reviewer — nothing auto-releases from voice.
"""
from __future__ import annotations

import re
from typing import Any

from kavach.signals import weight_for, label_for

PACK_VERSION = "voxgate-kavach-1.0"
REVIEWER = "Fraud Operations"

# Approved, reviewed question text. Imported from the deterministic agent so the
# voice path, the text path and the audit pack stay byte-identical.
from kavach.agent import QUESTIONS  # noqa: E402

APPROVED_QUESTIONS = {topic: dict(by_lang) for topic, by_lang in QUESTIONS.items()}

_SENSITIVE = [
    ("otp", re.compile(r"\b(?:otp|o\.t\.p|one[ -]?time\s*(?:password|code))\b|ओटीपी", re.I)),
    ("pin", re.compile(r"\b(?:mpin|upi\s*pin|atm\s*pin|pin)\b|पिन", re.I)),
    ("cvv", re.compile(r"\b(?:cvv|cvc|card\s*security\s*code)\b|सीवीवी", re.I)),
    ("card", re.compile(r"\b(?:\d[ -]?){13,19}\b|\b\d{4}[ -]\d{4}[ -]\d{4}[ -]\d{4}\b")),
    ("password", re.compile(r"\b(?:password|passcode|net\s*banking\s*password)\b|पासवर्ड|पासकोड", re.I)),
]


def scan_sensitive(text: str) -> dict[str, Any]:
    """Detect and redact sensitive credentials. Never returns the matched secret."""
    raw = str(text or "")
    flags: list[str] = []
    redacted = raw
    for name, pattern in _SENSITIVE:
        if pattern.search(redacted):
            flags.append(name)
            redacted = pattern.sub("[redacted " + name + "]", redacted)
    # long digit runs are treated as card-like even without a label
    m = re.search(r"\b\d{12,19}\b", redacted)
    if m and "card" not in flags:
        flags.append("card")
        redacted = redacted.replace(m.group(0), "[redacted card]")
    return {"sensitive": bool(flags), "flags": flags, "redacted": redacted,
            "policy": "sensitive_input_never_stored" if flags else "ok"}


def scorecard(posterior: float, prior: float, signals: dict[str, Any]) -> dict[str, Any]:
    """Additive, explained scorecard: prior + every learned signal with its weight."""
    p = float(posterior or 0.0)
    pr = float(prior or 0.0)
    entries = []
    for name, value in (signals or {}).items():
        if value is None or name == "payment_purpose":
            continue
        w = weight_for(name, value)
        if w is None or w == 0:
            continue
        entries.append({"signal": name, "value": value, "log_odds": round(float(w), 2),
                        "label": label_for(name, value, "en")})
    entries.sort(key=lambda e: -abs(e["log_odds"]))
    band = "critical" if p >= 0.75 else "high" if p >= 0.35 else "medium" if p >= 0.15 else "low"
    return {"prior": round(pr, 3), "posterior": round(p, 3), "band": band,
            "version": PACK_VERSION, "terms": entries,
            "explanation": "posterior = sigmoid(logit(prior) + sum(signal log-odds)); missing answers add nothing."}


def review_gate(posterior: float, action: str | None = None) -> dict[str, Any]:
    """VoxGate human-review gate: never auto-release a risky voice outcome."""
    p = float(posterior or 0.0)
    act = action or ("block_and_alert" if p >= 0.75 else "hold" if p >= 0.30 else "release")
    required = act in ("hold", "block_and_alert") or p >= 0.30
    return {
        "human_review_required": bool(required),
        "reviewer": REVIEWER if required else None,
        "reason": ("Outcome is " + act + " at " + str(round(p * 100)) + "% posterior; parked for a named reviewer before any money moves."
                   if required else "Voice check is below the hold threshold; policy release stands."),
        "auto_release": bool(act == "release" and p < 0.30),
        "pack_version": PACK_VERSION,
        "questions_verbatim": True,
    }


def envelope(*, posterior: float, prior: float, signals: dict[str, Any], action: str | None = None,
             sensitive_flags: list[str] | None = None) -> dict[str, Any]:
    return {
        "pack_version": PACK_VERSION,
        "approved_questions_verbatim": True,
        "scorecard": scorecard(posterior, prior, signals),
        "review": review_gate(posterior, action),
        "sensitive_input": {"redacted": bool(sensitive_flags), "flags": list(sensitive_flags or []),
                            "policy": "sensitive_input_never_stored" if sensitive_flags else "ok"},
    }


def pack_summary() -> dict[str, Any]:
    return {"pack_version": PACK_VERSION, "topics": list(APPROVED_QUESTIONS),
            "languages": ["en", "hi"], "questions_verbatim": True,
            "reviewer": REVIEWER, "sensitive_policy": "redact_and_never_store"}
