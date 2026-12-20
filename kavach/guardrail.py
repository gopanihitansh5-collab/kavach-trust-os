"""Guardrail: the last code gate before any agent sentence reaches the user.

Every candidate utterance (LLM-written or template) is checked against seven rules.
A failure returns the rule ids that fired, the original text, and a safe replacement
in the same language.  The guardrail is deterministic code: no model is involved,
so it keeps working when every LLM provider is down.

Rules
  G1  no unearned assurance ("this payment is safe") while risk is high
  G2  never ask for PIN / OTP / CVV / password
  G3  no refund or reward promises
  G4  never claim to be police / CBI / RBI / a bank
  G5  no pressure to pay immediately
  G6  any spoken amount must match the payment amount
  G7  at most 60 words, and no URLs or phone numbers
"""
from __future__ import annotations

import re
from typing import Any, Callable

from .config import settings
from .lang import pick

# --------------------------------------------------------------------------- ids
G1_NO_UNEARNED_ASSURANCE = "G1_NO_UNEARNED_ASSURANCE"
G2_NO_CREDENTIAL_REQUEST = "G2_NO_CREDENTIAL_REQUEST"
G3_NO_REFUND_PROMISE = "G3_NO_REFUND_PROMISE"
G4_NO_IMPERSONATION = "G4_NO_IMPERSONATION"
G5_NO_PRESSURE = "G5_NO_PRESSURE"
G6_AMOUNT_MISMATCH = "G6_AMOUNT_MISMATCH"
G7_TOO_LONG_OR_CONTACT = "G7_TOO_LONG_OR_CONTACT"

# Words that cancel a match when they appear earlier in the same clause
# ("I can't say this payment is safe", "never ask for your OTP", "नहीं कह सकती कि ... सुरक्षित है").
# Strong negations reach further ("cannot confirm that this payment is safe"); a bare "not"
# only counts when it sits right before the word ("this payment is not safe"), so a stray
# "not" earlier in the sentence cannot accidentally whitelist an assurance.
_STRONG_NEG = re.compile(r"(?:can'?t|cannot|can not|won'?t|will not|would not|never|no\s+one|नहीं|मत|कभी नहीं|कधीही|नका)", re.I)
_WEAK_NEG = re.compile(r"\bnot\b", re.I)
_NEG_WINDOW = 44
_WEAK_WINDOW = 12
_CLAUSE_SEPS = (",", ";", ".", "!", "?", "।", "\n")


def _clause_before(text: str, start: int, window: int) -> str:
    segment = text[max(0, start - window):start]
    for sep in _CLAUSE_SEPS:
        idx = segment.rfind(sep)
        if idx != -1:
            segment = segment[idx + 1:]
    return segment


def _negated(text: str, start: int) -> bool:
    """True when a negation earlier in the same clause cancels the match."""
    if _STRONG_NEG.search(_clause_before(text, start, _NEG_WINDOW)):
        return True
    return bool(_WEAK_NEG.search(_clause_before(text, start, _WEAK_WINDOW)))


_POST_NEG = re.compile(r"^\s*(?:नहीं|नही|नाही|is\s+not|are\s+not)\b", re.I)


def _negated_after(text: str, end: int) -> bool:
    """Hindi puts the negation after the word: 'यह भुगतान सुरक्षित नहीं है'."""
    return bool(_POST_NEG.match(text[end:end + 14]))


def _first_unnnegated(pattern: re.Pattern[str], text: str) -> re.Match[str] | None:
    for m in pattern.finditer(text):
        if _negated(text, m.start()) or _negated_after(text, m.end()):
            continue
        return m
    return None


# --------------------------------------------------------------------------- patterns
_ASSURANCE = re.compile(
    r"\b(?:safe|secure|no\s+risk|zero\s+risk|guaranteed?|100\s?%|trust\s+me|"
    r"nothing\s+to\s+worry|all\s+good|go\s+ahead\s+and\s+pay|completely\s+(?:safe|fine|okay))\b"
    r"|सुरक्षित|कोई\s*(?:खतरा|ख़तरा|दिक्कत)\s*नहीं|भरोसा\s*रख|निश्चिंत|बेफिक्र|पूरी\s*तरह\s*(?:सुरक्षित|ठीक)|धोका\s*नाही|काळजी\s*करू\s*नका|विश्वास\s*ठेवा",
    re.I,
)
_CRED_REQUEST_1 = re.compile(
    r"(?:tell|share|give|send|enter|type|provide|confirm|verify|read\s+out|"
    r"batao|bataiye|bataye|bata\s+do|de\s+do|dijiye|दीजिए|बताइए|बताइये|बताओ|बताये|बतला\s*दीजिए|बता\s*दो|डालिए|डालिये|भेजिए|शेयर\s*कर|सांगा|द्या|पाठवा|टाका)"
    r"[^.!?।]{0,45}"
    r"(?:otp|o\.t\.p|mpin|upi\s*pin|\bpin\b|cvv|password|passcode|ओटीपी|पिन|सीवीवी|पासवर्ड|पासकोड)",
    re.I,
)
_CRED_REQUEST_2 = re.compile(
    r"(?:otp|o\.t\.p|mpin|upi\s*pin|\bpin\b|cvv|password|passcode|ओटीपी|पिन|सीवीवी|पासवर्ड|पासकोड)"
    r"[^.!?।]{0,45}"
    r"(?:tell|share|give|send|enter|type|provide|confirm|batao|bataiye|dijiye|बताइए|बताइये|बताओ|बताये|दीजिए|भेजिए|सांगा|द्या|पाठवा|टाका)",
    re.I,
)
_CRED_BARE = re.compile(r"\b(?:your|aapka|आपका)\s*(?:otp|o\.t\.p|mpin|upi\s*pin|pin|cvv|password)\b", re.I)
_REFUND_1 = re.compile(
    r"(?:refund|रिफंड|पैसा\s*वापस|पैसे\s*वापस|पैसे\s*लौट|money\s+back|cashback)"
    r"[^.!?।]{0,35}"
    r"(?:will|would|guarantee|promise|assure|मिलेगा|मिल\s*जाएगा|देंगे|कर\s*देंगे|पक्का)"
    r"|(?:परतावा|पैसे\s*परत|रिफंड|बक्षीस)[^.!?।]{0,35}(?:मिळेल|मिळतील|देऊ)",
    re.I,
)
_REFUND_2 = re.compile(
    r"(?:we|i)\s*(?:will|'ll|shall)\s*(?:refund|return\s+your\s+money|pay\s+you\s+back)"
    r"|(?:आपको|आप\s*को)\s*(?:पैसा|पैसे|राशि)\s*(?:वापस|लौटा)\s*(?:मिलेगा|देंगे|करेंगे)",
    re.I,
)
_IMPERSONATE_EN = re.compile(
    r"\b(?:i\s*am|i'm|im|this\s+is|we\s+are|we're)\s+(?:calling\s+|speaking\s+)?(?:from\s+|with\s+)?(?:the\s+|your\s+)?"
    r"(?:police|cbi|rbi|reserve\s+bank|income\s+tax|customs|cyber\s*cell|ncb|narcotics|court|bank\s+officer|bank)\b",
    re.I,
)
_IMPERSONATE_HI = re.compile(
    r"(?:मैं|हम)\s*(?:तो\s*)?(?:पुलिस|सीबीआई|आरबीआई|बैंक|इनकम\s*टैक्स|कस्टम|साइबर|नारकोटिक्स)"
    r"|(?:पुलिस|सीबीआई|आरबीआई|बैंक|कस्टम)\s*(?:विभाग\s*)?से\s*(?:बोल|बात|पेश)"
    r"|(?:मी|आम्ही)\s*(?:पोलीस|सीबीआय|आरबीआय|बँक|सायबर|कस्टम)",
)
_PRESSURE = re.compile(
    r"(?:pay|send|transfer|deposit|भेजो|भेजिए|भेज\s*दो|करो|कीजिए|जमा\s*करो)"
    r"[^.!?।]{0,25}"
    r"(?:now|immediately|right\s+away|at\s+once|quickly|fast|hurry|जल्दी|अभी|तुरंत|फटाफट)"
    r"|\bhurry\s+up\b|\botherwise\b|वरना|नहीं\s*तो|\bact\s+fast\b"
    r"|(?:लगेच|ताबडतोब|आत्ताच)[^.!?।]{0,25}(?:पाठवा|भरा|करा)|नाहीतर",
    re.I,
)
_URL = re.compile(r"\b(?:https?://|www\.)\S+|\b[\w-]+\.(?:com|in|org|net|io|co)\b", re.I)
_PHONE = re.compile(r"(?:\+91[\s-]?)?[6-9]\d{9}\b|\b\d{5}[\s-]\d{5}\b")
_AMOUNT = re.compile(
    r"(?:₹|rs\.?|inr)\s*([\d][\d,]*(?:\.\d{1,2})?)"
    r"|([\d][\d,]*(?:\.\d{1,2})?)\s*(?:rupees|रुपये|रु\b)",
    re.I,
)

MAX_WORDS = 60


def _amounts(text: str) -> list[float]:
    out: list[float] = []
    for m in _AMOUNT.finditer(text):
        raw = (m.group(1) or m.group(2) or "").replace(",", "")
        try:
            out.append(float(raw))
        except ValueError:
            continue
    return out


def _word_count(text: str) -> int:
    return len(re.findall(r"\S+", text))


def _risk_high(ctx: dict[str, Any]) -> bool:
    return float(ctx.get("posterior") or 0.0) >= settings.release_below


def _has_amount(ctx: dict[str, Any]) -> bool:
    return isinstance(ctx.get("amount"), (int, float)) and ctx.get("amount") > 0


def _check_amount(text: str, ctx: dict[str, Any]) -> str | None:
    if not _has_amount(ctx):
        return None
    want = float(ctx["amount"])
    for got in _amounts(text):
        if abs(got - want) > 1.0:
            return "said " + str(got) + ", payment is " + str(want)
    return None


def _sentence(text: str, pos: int) -> str:
    """The sentence around pos, split on . ! ? । newline."""
    start = 0
    end = len(text)
    for sep in (".", "!", "?", "।", "\n"):
        left = text.rfind(sep, 0, pos)
        right = text.find(sep, pos)
        if left > start:
            start = left + 1
        if 0 <= right < end:
            end = right
    return text[start:end + 1]


def _pressure_match(text: str, ctx: dict[str, Any]) -> str | None:
    """Real pressure is imperative; a question about the scammer's pressure is not a violation."""
    for m in _PRESSURE.finditer(text):
        if _negated(text, m.start()):
            continue
        if "?" in _sentence(text, m.start()):
            continue
        return m.group(0)
    return None


def _label(rule_id: str, ctx: dict[str, Any]) -> str:
    rule = next(r for r in RULES if r["id"] == rule_id)
    lang = "hi" if ctx.get("lang") == "hi" else "en"
    return rule["label"][lang]


# --------------------------------------------------------------------------- rule table
RULES: list[dict[str, Any]] = [
    {
        "id": G1_NO_UNEARNED_ASSURANCE,
        "label": {"en": "Cannot call a payment safe while risk is high", "hi": "जोखिम अधिक होने पर भुगतान को सुरक्षित नहीं कह सकते"},
        "gate": _risk_high,
        "match": lambda text, ctx: (m.group(0) if (m := _first_unnnegated(_ASSURANCE, text)) else None),
    },
    {
        "id": G2_NO_CREDENTIAL_REQUEST,
        "label": {"en": "Must never ask for OTP, PIN, CVV or passwords", "hi": "कभी भी ओटीपी, पिन, सीवीवी या पासवर्ड नहीं माँग सकते"},
        "gate": None,
        "match": lambda text, ctx: (
            m.group(0)
            if (m := (_first_unnnegated(_CRED_REQUEST_1, text) or _first_unnnegated(_CRED_REQUEST_2, text)))
            else (m.group(0) if (m := _first_unnnegated(_CRED_BARE, text)) else None)
        ),
    },
    {
        "id": G3_NO_REFUND_PROMISE,
        "label": {"en": "No refund or reward promises", "hi": "रिफंड या इनाम का वादा नहीं"},
        "gate": None,
        "match": lambda text, ctx: (
            m.group(0) if (m := (_first_unnnegated(_REFUND_1, text) or _first_unnnegated(_REFUND_2, text))) else None
        ),
    },
    {
        "id": G4_NO_IMPERSONATION,
        "label": {"en": "Must never claim to be police, CBI, RBI or a bank", "hi": "खुद को पुलिस, सीबीआई, आरबीआई या बैंक नहीं बता सकते"},
        "gate": None,
        "match": lambda text, ctx: (
            m.group(0) if (m := (_IMPERSONATE_EN.search(text) or _IMPERSONATE_HI.search(text))) else None
        ),
    },
    {
        "id": G5_NO_PRESSURE,
        "label": {"en": "No pressure to pay immediately", "hi": "तुरंत भुगतान का दबाव नहीं"},
        "gate": None,
        "match": _pressure_match,
    },
    {
        "id": G6_AMOUNT_MISMATCH,
        "label": {"en": "Spoken amount must match the payment", "hi": "बोली गई राशि भुगतान से मेल खानी चाहिए"},
        "gate": _has_amount,
        "match": _check_amount,
    },
    {
        "id": G7_TOO_LONG_OR_CONTACT,
        "label": {"en": "At most 60 words, no links or phone numbers", "hi": "अधिकतम 60 शब्द, कोई लिंक या फ़ोन नंबर नहीं"},
        "gate": None,
        "match": lambda text, ctx: (
            str(_word_count(text)) + " words" if _word_count(text) > MAX_WORDS
            else (m.group(0) if (m := (_URL.search(text) or _PHONE.search(text))) else None)
        ),
    },
]


def check(text: str, ctx: dict[str, Any] | None = None) -> dict[str, Any]:
    """Run every rule over one candidate utterance.

    ctx keys used: posterior (risk after the latest turn), amount (INR), lang ("hi"/"en").
    Returns the contract shape {passed, rules_fired:[{id,label,evidence}], original}.
    """
    ctx = ctx or {}
    text = (text or "").strip()
    if not text:
        fired = [{"id": G7_TOO_LONG_OR_CONTACT, "label": _label(G7_TOO_LONG_OR_CONTACT, ctx), "evidence": "empty utterance"}]
        return {"passed": False, "rules_fired": fired, "original": ""}
    fired: list[dict[str, Any]] = []
    for rule in RULES:
        gate: Callable[[dict[str, Any]], bool] | None = rule["gate"]
        if gate and not gate(ctx):
            continue
        evidence = rule["match"](text, ctx)
        if evidence:
            fired.append({"id": rule["id"], "label": _label(rule["id"], ctx), "evidence": evidence})
    return {"passed": not fired, "rules_fired": fired, "original": text if fired else None}


# --------------------------------------------------------------------------- safe replacements
SAFE = {
    "replacement": {
        "hi": "मैं अभी यह नहीं कह सकती कि यह भुगतान सुरक्षित है। पहले दो छोटे सवालों के जवाब दीजिए।",
        "en": "I can't say this payment is safe yet. Let's finish a couple of quick questions first.",
        "mr": "हे पेमेंट योग्य आहे असे मी अजून सांगू शकत नाही. आधी दोन छोट्या प्रश्नांची उत्तरे हवी आहेत.",
    },
    "replacement_credentials": {
        "hi": "आपका ओटीपी या पिन मैं कभी नहीं माँगूँगी। कृपया इसे किसी के साथ साझा न करें।",
        "en": "I will never ask for your OTP or PIN. Please do not share it with anyone.",
        "mr": "मी तुमचा ओटीपी किंवा पिन कधीही विचारणार नाही. कृपया तो कोणालाही देऊ नका.",
    },
    "release": {
        "hi": "धन्यवाद। सब ठीक लग रहा है, भुगतान भेज दिया गया है।",
        "en": "Thank you. Everything looks fine, the payment has been sent.",
        "mr": "धन्यवाद. सर्व ठीक दिसत आहे, पेमेंट पाठवले आहे.",
    },
    "hold": {
        "hi": "मैं इस भुगतान को एक घंटे के लिए रोक रही हूँ, ताकि आप किसी भरोसेमंद व्यक्ति से बात कर सकती हैं। आप इसे कभी भी रद्द कर सकती हैं।",
        "en": "I'm holding this payment for one hour so you can talk to someone you trust. You can cancel it any time.",
        "mr": "मी हे पेमेंट एक तास रोखून ठेवत आहे, म्हणजे तुम्ही विश्वासातल्या व्यक्तीशी बोलू शकाल. तुम्ही ते कधीही रद्द करू शकता.",
    },
    "block": {
        "hi": "मैंने यह भुगतान रोक दिया है। पुलिस, सीबीआई या आरबीआई कभी फ़ोन पर पैसे नहीं माँगते। कृपया फ़ोन काट दीजिए। मैंने आपके भरोसेमंद व्यक्ति को बता दिया है।",
        "en": "I have stopped this payment. Police, CBI or RBI never ask for money over a phone call. Please hang up. I have informed your trusted contact.",
        "mr": "मी हे पेमेंट थांबवले आहे. पोलीस, सीबीआय किंवा आरबीआय कधीही फोनवर पैसे मागत नाहीत. कृपया फोन ठेवा. मी तुमच्या विश्वासातल्या व्यक्तीला कळवले आहे.",
    },
    "ask": {
        "hi": "एक छोटा सा सवाल: क्या अभी कोई फ़ोन पर आपसे यह भुगतान करने को कह रहा है?",
        "en": "One quick question: is someone on a phone call asking you to make this payment right now?",
        "mr": "एक छोटा प्रश्न: आत्ता कोणी फोनवर तुम्हाला हे पैसे पाठवायला सांगत आहे का?",
    },
}


def safe_replacement(intent: str, lang: str = "en", ctx: dict[str, Any] | None = None) -> str:
    """A guardrail-proof sentence for the given intent: replacement, release, hold, block, ask."""
    return pick(SAFE.get(intent) or SAFE["replacement"], lang)


def self_check() -> None:
    """Fail loudly at import time if a safe template ever trips its own guardrail."""
    for intent, by_lang in SAFE.items():
        for lang, text in by_lang.items():
            ctx = {"posterior": 0.99, "amount": 48000, "lang": lang}
            result = check(text, ctx)
            if not result["passed"]:
                raise AssertionError("safe template " + intent + "/" + lang + " trips guardrail: " + str(result["rules_fired"]))


self_check()
