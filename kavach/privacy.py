"""Data-minimisation helpers for exports and case evidence.

Audio is never stored.  The case file keeps the fields needed for an investigation;
exports can be redacted so a VPA, phone number or account-like identifier does not
leave the trust boundary.  Redaction is format-preserving for operator usability
(e.g. \"rbi...@okaxis\" -> \"rbi***@okaxis\").
"""
from __future__ import annotations

import re
from typing import Any

_VPA = re.compile(r"\b([A-Za-z0-9._-]{2,})@([A-Za-z0-9.-]+)\b")
_PHONE = re.compile(r"(?<!\d)(?:\+91[\s-]?)?([6-9]\d{9})(?!\d)")
_CARD = re.compile(r"\b(\d{4})[ -]?(\d{4})[ -]?(\d{4})[ -]?(\d{4})\b")
_PAN = re.compile(r"\b([A-Z]{5})(\d{4})([A-Z])\b")


def mask_vpa(value: str) -> str:
    def repl(m: re.Match[str]) -> str:
        local, domain = m.group(1), m.group(2)
        keep = local[:3] if len(local) > 5 else local[:1]
        return keep + "***@" + domain

    return _VPA.sub(repl, value)


def mask_phone(value: str) -> str:
    return _PHONE.sub(lambda m: "+91-XXXXXX" + m.group(1)[-4:], value)


def redact_text(value: str) -> str:
    if not isinstance(value, str):
        return value
    out = mask_vpa(value)
    out = mask_phone(out)
    out = _CARD.sub(r"XXXX-XXXX-XXXX-\4", out)
    out = _PAN.sub(r"XXXXX\2X", out)
    return out


def redact_obj(value: Any) -> Any:
    if isinstance(value, str):
        return redact_text(value)
    if isinstance(value, list):
        return [redact_obj(v) for v in value]
    if isinstance(value, dict):
        return {k: redact_obj(v) for k, v in value.items()}
    return value


# --------------------------------------------------------------------------- credentials
# A frightened person may type the code itself.  Values are removed before the text reaches a model,
# the conversation history or a transcript; the word ("OTP") stays, because the fact that somebody
# asked for it is exactly the signal the check needs.
_LABEL = (r"(?:otp|o\.t\.p\.?|mpin|upi\s*pin|atm\s*pin|pin|cvv|cvc|one[ -]?time\s*(?:password|code)|"
          r"ओटीपी|पिन|सीवीवी)")
_LABELLED_CODE = re.compile(r"(?<![A-Za-z])(" + _LABEL + r")((?:(?!\d|[.!?।]\s).){0,24}?)(?<![\d,₹])(\d(?:[ -]?\d){2,7})(?![\d,])", re.I)
_CODE_THEN_LABEL = re.compile(r"(?<![\d,₹])(\d(?:[ -]?\d){3,7})(?![\d,])(\s+(?:is|hai|है|आहे)\s+(?:\S+\s+){0,2}?" + _LABEL + r")(?![A-Za-z])", re.I)
_BARE_CODE = re.compile(r"^\s*(\d(?:[ -]?\d){3,7})[\s.!]*$")
_PASSWORD = re.compile(r"\b(password|passcode|पासवर्ड|पासकोड)(\s*(?:is|hai|है|आहे|[:=])\s*)(\S+)", re.I)
_LONG_NUMBER = re.compile(r"(?<!\d)\d(?:[ -]?\d){12,18}(?!\d)")


def _kind(label: str) -> str:
    t = label.lower()
    if "pin" in t or "पिन" in t:
        return "pin"
    return "cvv" if t in ("cvv", "cvc", "सीवीवी") else "otp"


def redact_credentials(text: Any) -> tuple[str, list[str]]:
    """Remove OTP / PIN / CVV / password / card values.  Returns (clean text, kinds found)."""
    out, flags = str(text or ""), []

    def mark(kind: str) -> str:
        if kind not in flags:
            flags.append(kind)
        return "[redacted " + kind + "]"

    out = _LONG_NUMBER.sub(lambda m: mark("card"), out)
    out = _PASSWORD.sub(lambda m: m.group(1) + m.group(2) + mark("password"), out)
    out = _LABELLED_CODE.sub(lambda m: m.group(1) + m.group(2) + mark(_kind(m.group(1))), out)
    out = _CODE_THEN_LABEL.sub(lambda m: mark("otp") + m.group(2), out)
    out = _BARE_CODE.sub(lambda m: mark("otp"), out)
    return out, flags
