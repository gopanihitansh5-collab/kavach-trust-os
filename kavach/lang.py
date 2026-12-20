"""Supported languages in one place.  Unknown codes fall back to English."""
from __future__ import annotations

from typing import Any, Mapping

LANGS = ("en", "hi", "mr")
LOCALE = {"en": "en-IN", "hi": "hi-IN", "mr": "mr-IN"}
NAME = {"en": "English", "hi": "Hindi", "mr": "Marathi"}
DEVANAGARI = ("hi", "mr")


def norm(lang: Any) -> str:
    code = str(lang or "").strip().lower().split("-")[0]
    return code if code in LANGS else "en"


def pick(table: Mapping[str, Any], lang: Any) -> Any:
    """The entry for a language; English when a translation is missing."""
    return table.get(norm(lang), table["en"])
