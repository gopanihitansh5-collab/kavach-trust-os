"""Pre-payment scam-risk model.

A logistic-regression model trained on synthetic data that mimics the patterns of
authorised-push-payment scams (new payee accounts, many unrelated payers (mule signal),
amounts far above the user's normal, payment made during a long live call, impersonating
payee names, and so on).  Logistic regression is chosen on purpose: every score breaks
down into per-feature log-odds contributions, so each decision can be explained to the
user, to the bank and to an auditor.

In production the same interface would be trained on labelled fraud data from the
Paytm and PSP-bank risk teams; the synthetic generator only stands in for that data.
"""
from __future__ import annotations

import hashlib
import math
import re
from dataclasses import dataclass

import numpy as np

from .lang import norm
from sklearn.linear_model import LogisticRegression
from sklearn.preprocessing import StandardScaler

MODEL_NAME = "kavach-risk-lr-v1"

IMPERSONATION = re.compile(
    r"\b(rbi|cbi|police|ncb|customs|court|income ?tax|cyber ?cell|safe|custody|verify|verification|refund|kyc|govt|government|fedex|courier|trai|ed)\b",
    re.I,
)

# A recurring household biller or utility. A real biller receives from hundreds of payers by
# design, so the mule-like "many payers" pattern must not read as fraud on its own.
BILLER = re.compile(
    r"\b(electricity|water\s*bill|gas\s*bill|broadband|dth|postpaid|utility|"
    r"municipal|property\s*tax|water\s*tax|msedcl|bescom|tata\s*power|adani\s*electricity|"
    r"jio|airtel|vi\b|bsnl|act\s*fibernet|hathway)\b",
    re.I,
)

FEATURES = [
    "log_payee_age_days",
    "first_time_payee",
    "payee_distinct_payers_24h",
    "payee_fraud_reports",
    "log_amount_ratio",
    "amount_over_10k",
    "live_call",
    "screen_share",
    "impersonation_text",
    "known_biller",
    "night_time",
    "verified_merchant",
]

LABELS = {
    "log_payee_age_days": {
        "mr": ("हे खाते फक्त {payee_age_days} दिवस जुने आहे", "हे खाते जुने आणि स्थिर आहे"),
        "en": ("Payee account is only {payee_age_days} days old", "Payee account is well established"),
        "hi": ("पाने वाला खाता सिर्फ़ {payee_age_days} दिन पुराना है", "पाने वाला खाता पुराना और भरोसेमंद है"),
    },
    "first_time_payee": {
        "mr": ("तुम्ही यांना आधी कधीही पैसे पाठवले नाहीत", "तुम्ही यांना आधी पैसे पाठवले आहेत"),
        "en": ("You have never paid this payee before", "You have paid this payee before"),
        "hi": ("आपने इस पाने वाले को पहले कभी भुगतान नहीं किया", "आपने पहले भी इसे भुगतान किया है"),
    },
    "payee_distinct_payers_24h": {
        "mr": ("या खात्यात 24 तासांत {payee_distinct_payers_24h} अनोळखी लोकांकडून पैसे आले (म्यूल पॅटर्न)", "या खात्यात येणारे पैसे नेहमीसारखे आहेत"),
        "en": ("Payee received money from {payee_distinct_payers_24h} unrelated people in 24h (mule pattern)",
               "Normal incoming activity for payee"),
        "hi": ("पाने वाले को 24 घंटे में {payee_distinct_payers_24h} अनजान लोगों से पैसा मिला (म्यूल पैटर्न)",
               "पाने वाले की आमद सामान्य है"),
    },
    "payee_fraud_reports": {
        "mr": ("या खात्याविरुद्ध {payee_fraud_reports} तक्रारी आहेत", "या खात्याविरुद्ध तक्रार नाही"),
        "en": ("Payee has {payee_fraud_reports} prior fraud reports", "No fraud reports on payee"),
        "hi": ("पाने वाले के खिलाफ़ {payee_fraud_reports} शिकायतें दर्ज हैं", "पाने वाले पर कोई शिकायत नहीं"),
    },
    "log_amount_ratio": {
        "mr": ("रक्कम तुमच्या नेहमीच्या पेमेंटच्या {amount_ratio:.0f} पट आहे", "रक्कम तुमच्यासाठी नेहमीसारखी आहे"),
        "en": ("Amount is {amount_ratio:.0f}x your usual payment", "Amount is normal for you"),
        "hi": ("राशि आपके सामान्य भुगतान का {amount_ratio:.0f} गुना है", "राशि आपके लिए सामान्य है"),
    },
    "amount_over_10k": {
        "mr": ("₹10,000 पेक्षा मोठे पेमेंट", "छोटी रक्कम"),
        "en": ("High-value transfer above ₹10,000", "Small amount"),
        "hi": ("₹10,000 से अधिक का भुगतान", "छोटी राशि"),
    },
    "live_call": {
        "mr": ("तुम्ही {call_minutes:.0f} मिनिटांच्या फोन कॉलदरम्यान पैसे पाठवत आहात", "मोठ्या कॉलदरम्यान पेमेंट नाही"),
        "en": ("You are paying during a {call_minutes:.0f}-minute phone call", "Not paying during a long call"),
        "hi": ("आप {call_minutes:.0f} मिनट की फ़ोन कॉल के दौरान भुगतान कर रही हैं", "लंबी कॉल के दौरान भुगतान नहीं"),
    },
    "screen_share": {
        "mr": ("स्क्रीन शेअरिंग अ‍ॅप चालू आहे", "स्क्रीन शेअरिंग चालू नाही"),
        "en": ("A screen-sharing app is active", "No screen sharing"),
        "hi": ("स्क्रीन शेयरिंग ऐप चालू है", "स्क्रीन शेयरिंग चालू नहीं है"),
    },
    "impersonation_text": {
        "mr": ("नाव/नोंद एखाद्या अधिकाऱ्यासारखी आहे ('{impersonation_hit}')", "अधिकाऱ्यासारखे नाव नाही"),
        "en": ("Payee name/note imitates an authority ('{impersonation_hit}')", "No impersonation keywords"),
        "hi": ("पाने वाले का नाम/नोट किसी अधिकारी जैसा है ('{impersonation_hit}')", "कोई अधिकारी जैसा नाम नहीं"),
    },
    "known_biller": {
        "mr": ("हे नेहमीचे बिल किंवा सेवा दिसते", "ओळखीचे बिल नाही"),
        "en": ("This looks like a regular biller or utility", "Not a recognised biller"),
        "hi": ("यह कोई नियमित बिलर या यूटिलिटी लगता है", "कोई पहचाना हुआ बिलर नहीं"),
    },
    "night_time": {
        "mr": ("वेळ नेहमीपेक्षा वेगळी आहे", "वेळ नेहमीची आहे"),
        "en": ("Unusual time of day", "Normal time of day"),
        "hi": ("असामान्य समय", "सामान्य समय"),
    },
    "verified_merchant": {
        "mr": ("पैसे घेणारा पडताळलेला व्यापारी नाही", "पैसे घेणारा पडताळलेला व्यापारी आहे"),
        "en": ("Unverified payee", "Payee is a verified merchant"),
        "hi": ("पाने वाला सत्यापित व्यापारी नहीं है", "पाने वाला सत्यापित व्यापारी है"),
    },
}


@dataclass
class PayeeProfile:
    vpa: str
    name: str
    age_days: int
    distinct_payers_24h: int
    fraud_reports: int
    verified_merchant: bool
    paid_before: bool


# Demo payee directory: in production this comes from Paytm's payee graph and the PSP bank / NPCI risk feeds.
PAYEES: dict[str, PayeeProfile] = {
    p.vpa: p
    for p in [
        PayeeProfile("sharmakirana@ptys", "Sharma Kirana Store", 1460, 38, 0, True, True),
        PayeeProfile("rohit.sharma@oksbi", "Rohit Sharma (son)", 2100, 2, 0, False, True),
        PayeeProfile("msedcl.bill@ptybl", "MSEDCL Electricity", 4000, 900, 0, True, True),
        PayeeProfile("landlord.patil@okhdfc", "Suresh Patil", 1800, 1, 0, False, True),
        PayeeProfile("rohit.k.new@okhdfc", "Rohit Kumar", 4, 1, 0, False, False),
        PayeeProfile("rbi.safe.acct9@okaxis", "Safe Custody Account", 2, 31, 3, False, False),
        PayeeProfile("kyc.update.help@ybl", "KYC Update Desk", 5, 57, 6, False, False),
        PayeeProfile("task.rewards77@ibl", "Daily Task Rewards", 9, 140, 4, False, False),
        PayeeProfile("olx.buyer.army@paytm", "Army Officer Buyer", 14, 12, 1, False, False),
        PayeeProfile("anita.tuition@okicici", "Anita Tuition Classes", 700, 6, 0, False, False),
        # Accounts surfaced by the Trust Graph (kavach/graph.py): shells, cash-out points
        # and a second verified merchant, so every node in the demo network can be scored
        # through the same customer-check pipeline.
        PayeeProfile("safe.custody.collect@okhdfc", "Custody Collection A/C", 1, 22, 2, False, False),
        PayeeProfile("verify.refund.desk@ybl", "Verification Refund Desk", 3, 19, 2, False, False),
        PayeeProfile("cashout.kiranashop@okaxis", "Kiran Merchants (cash-out)", 18, 210, 1, False, False),
        PayeeProfile("lucky.task.payout@okaxis", "Task Payout Wallet", 6, 48, 2, False, False),
        PayeeProfile("reward.claim.hub@paytm", "Reward Claim Hub", 7, 61, 1, False, False),
        PayeeProfile("quick.cash.point@ybl", "Quick Cash Point", 120, 180, 1, False, False),
        PayeeProfile("army.buyer.id@okhdfc", "Army Buyer ID Verify", 11, 9, 0, False, False),
        PayeeProfile("mahila.bachat@okicici", "Mahila Bachat Group", 300, 12, 0, False, True),
        PayeeProfile("city.cab.payments@paytm", "City Cab Payments", 500, 90, 0, True, True),
    ]
}


def payee_profile(vpa: str, name: str = "") -> PayeeProfile:
    """Known payees come from the directory; unknown ones get a neutral, deterministic profile."""
    if vpa in PAYEES:
        return PAYEES[vpa]
    h = int(hashlib.sha256(vpa.encode()).hexdigest(), 16)
    return PayeeProfile(vpa, name or vpa, age_days=200 + h % 1500, distinct_payers_24h=1 + h % 4,
                        fraud_reports=0, verified_merchant=False, paid_before=False)


def featurize(amount: float, payee: PayeeProfile, ctx: dict, usual_amount: float = 900.0, hour: int = 14,
              note: str = "") -> tuple[np.ndarray, dict]:
    imp = IMPERSONATION.search(f"{payee.name} {payee.vpa} {note}")
    biller = BILLER.search(f"{payee.name} {payee.vpa} {note}")
    call_min = float(ctx.get("call_duration_s", 0) or 0) / 60.0
    raw = {
        "payee_age_days": payee.age_days,
        "payee_distinct_payers_24h": payee.distinct_payers_24h,
        "payee_fraud_reports": payee.fraud_reports,
        "amount_ratio": max(amount / max(usual_amount, 1.0), 0.01),
        "call_minutes": call_min,
        "impersonation_hit": imp.group(0) if imp else "",
    }
    x = np.array([
        math.log1p(payee.age_days),
        0.0 if payee.paid_before else 1.0,
        # Many payers is normal for a biller/utility and for a verified merchant; keep a small
        # residual for a biller so a scammer who borrows a utility name is not fully exonerated.
        (math.log1p(payee.distinct_payers_24h) if not payee.verified_merchant else 0.0)
        * (0.25 if biller else 1.0),
        float(min(payee.fraud_reports, 10)),
        math.log(raw["amount_ratio"]),
        1.0 if amount > 10_000 else 0.0,
        math.log1p(min(call_min, 180.0)) if ctx.get("on_call") else 0.0,
        1.0 if ctx.get("screen_share") else 0.0,
        1.0 if imp else 0.0,
        1.0 if biller else 0.0,
        1.0 if hour < 6 or hour >= 23 else 0.0,
        1.0 if payee.verified_merchant else 0.0,
    ])
    return x, raw


def synth_dataset(n: int = 12_000, seed: int = 7) -> tuple[np.ndarray, np.ndarray]:
    """Synthetic labelled payments. ~6% scams (over-sampled vs reality so the model learns the pattern)."""
    rng = np.random.default_rng(seed)
    X, y = [], []
    for _ in range(n):
        scam = rng.random() < 0.06
        usual = float(rng.lognormal(6.6, 0.7))
        if scam:
            kind = rng.choice(["digital_arrest", "kyc", "task", "marketplace"])
            age = int(rng.integers(1, 60) if rng.random() < 0.65 else rng.integers(60, 3000))
            payers = int(rng.integers(5, 200) if rng.random() < 0.6 else rng.integers(0, 6))
            reports = int(rng.poisson(1.5)) if rng.random() < 0.5 else 0
            amount = usual * float(rng.lognormal(2.6, 1.0)) if kind != "task" else usual * float(rng.lognormal(0.8, 0.8))
            on_call = rng.random() < (0.75 if kind in ("digital_arrest", "kyc") else 0.3)
            call_s = float(rng.uniform(120, 7200)) if on_call else 0.0
            screen = rng.random() < (0.35 if kind == "kyc" else 0.08)
            imp = rng.random() < (0.55 if kind in ("digital_arrest", "kyc") else 0.1)
            paid_before = rng.random() < 0.05
            merchant = rng.random() < 0.02
            hour = int(rng.integers(0, 24))
        else:
            age = int(rng.integers(30, 4000) if rng.random() < 0.9 else rng.integers(1, 30))
            merchant = rng.random() < 0.55
            payers = int(rng.integers(5, 1000)) if merchant else int(rng.integers(0, 6))
            reports = int(rng.random() < 0.01)
            amount = usual * float(rng.lognormal(0.0, 1.1))
            on_call = rng.random() < 0.15
            call_s = float(rng.uniform(30, 2400)) if on_call else 0.0
            screen = rng.random() < 0.01
            imp = rng.random() < 0.02
            paid_before = rng.random() < 0.6
            hour = int(rng.integers(7, 23)) if rng.random() < 0.95 else int(rng.integers(0, 7))
        p = PayeeProfile("x", "x", age, payers, reports, merchant, paid_before)
        x, _ = featurize(amount, p, {"on_call": on_call, "call_duration_s": call_s, "screen_share": screen},
                         usual_amount=usual, hour=hour)
        x[FEATURES.index("impersonation_text")] = 1.0 if imp else 0.0
        # A biller/utility payment is common and genuine; a minority of scams borrow the wording.
        is_biller = rng.random() < (0.08 if scam else 0.28)
        x[FEATURES.index("known_biller")] = 1.0 if is_biller else 0.0
        if is_biller and not merchant:
            x[FEATURES.index("payee_distinct_payers_24h")] *= 0.25
        X.append(x)
        y.append(int(scam) if rng.random() > 0.01 else int(not scam))  # 1% label noise, as in real fraud data
    return np.array(X), np.array(y)


class RiskModel:
    def __init__(self) -> None:
        X, y = synth_dataset()
        self.scaler = StandardScaler().fit(X)
        self.clf = LogisticRegression(max_iter=2000).fit(self.scaler.transform(X), y)
        self.coef = self.clf.coef_[0]
        # Explanations are relative to a typical genuine payment, not to the dataset mean,
        # so "why is this risky" reads naturally and absent signals never appear as reasons.
        self.base_z = self.scaler.transform(np.median(X[y == 0], axis=0).reshape(1, -1))[0]
        self.base_logit = float(self.clf.intercept_[0] + (self.coef * self.base_z).sum())

    def score(self, amount: float, payee: PayeeProfile, ctx: dict, *, usual_amount: float = 900.0,
              hour: int = 14, note: str = "", lang: str = "en") -> dict:
        lang = norm(lang)
        x, raw = featurize(amount, payee, ctx, usual_amount, hour, note)
        z = self.scaler.transform(x.reshape(1, -1))[0]
        contrib = self.coef * (z - self.base_z)
        logit = self.base_logit + float(contrib.sum())
        p = 1.0 / (1.0 + math.exp(-logit))
        reasons = []
        for i, f in enumerate(FEATURES):
            c = float(contrib[i])
            if abs(c) < 0.15:
                continue
            up, down = LABELS[f][lang]
            reasons.append({"feature": f, "label": (up if c > 0 else down).format(**raw), "contribution": round(c, 2)})
        # ISSUE-1: the "mule pattern" wording only makes sense for a payee with many
        # unrelated payers. A normal small merchant with 1-6 payers must not be labelled
        # as a mule, even if the feature nudges the score up slightly.
        reasons = [
            r for r in reasons
            if not (r["feature"] == "payee_distinct_payers_24h" and payee.distinct_payers_24h < 10)
        ]
        reasons.sort(key=lambda r: -r["contribution"])
        return {"risk_score": round(p, 4), "logit": round(logit, 3), "band": band(p),
                "reasons": [r for r in reasons if r["contribution"] > 0][:6] or reasons[:3],
                "model": MODEL_NAME}

    def describe(self) -> dict:
        """The whole formula: risk = sigmoid(base + sum(weight * (value - typical)))."""
        typical = self.base_z * self.scaler.scale_ + self.scaler.mean_
        return {"model": MODEL_NAME, "base": round(self.base_logit, 6),
                "features": [{"id": f, "weight": round(float(self.coef[i] / self.scaler.scale_[i]), 6),
                              "typical": round(float(typical[i]), 6)} for i, f in enumerate(FEATURES)]}


def band(p: float) -> str:
    return "low" if p < 0.15 else "medium" if p < 0.35 else "high" if p < 0.75 else "critical"


risk_model = RiskModel()
