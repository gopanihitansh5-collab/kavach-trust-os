"""Beneficiary graph intelligence.

The risk model answers "is this payment risky?".  This module answers the
complementary question the ops team asks: "who is on the other side, and how much
relationship evidence do we have?"  It stays separate from the risk score so the
existing model's calibration and explanations are preserved; the case file reports
both and the Trust Council weighs them together.

In production the input is the PSP/payee graph: saved beneficiaries, prior payment
counts, account age, incoming payer diversity and prior fraud reports.  Here it is
derived from the synthetic payee directory and the paid_before flag.
"""
from __future__ import annotations

from dataclasses import asdict, dataclass
from typing import Any

from .risk import PAYEES, PayeeProfile, payee_profile


@dataclass
class BeneficiaryIntel:
    vpa: str
    name: str
    known: bool
    paid_before: bool
    age_days: int
    distinct_payers_24h: int
    fraud_reports: int
    verified_merchant: bool
    trust_level: str  # trusted | established | new | unknown | high_risk
    trust_score: int  # 0-100
    summary: str
    reasons: list[str]

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


def beneficiary_intel(vpa: str, name: str = "", user_id: str = "u_kamla") -> BeneficiaryIntel:
    profile: PayeeProfile = payee_profile(vpa, name)
    known = vpa in PAYEES
    display = profile.name or name or vpa

    if profile.fraud_reports > 0:
        level = "high_risk"
        score = max(0, 20 - min(profile.fraud_reports, 5) * 3)
        summary = f"High risk: {profile.fraud_reports} prior fraud report(s) on this payee."
    elif profile.paid_before and profile.age_days >= 90 and profile.distinct_payers_24h < 10:
        level = "trusted"
        score = 88 if profile.verified_merchant else 78
        summary = f"Trusted relationship: paid before, account {profile.age_days} days old, no fraud reports."
    elif profile.paid_before and profile.age_days >= 30:
        level = "established"
        score = 68
        summary = f"Established payee: paid before, account {profile.age_days} days old."
    elif profile.age_days < 30 or not profile.paid_before:
        level = "new"
        score = 34 if profile.age_days < 30 else 42
        summary = f"New or unverified payee: account {profile.age_days} days old, never paid before."
    else:
        level = "unknown"
        score = 48
        summary = "Unknown payee: limited relationship evidence."

    reasons: list[str] = []
    if profile.age_days < 30:
        reasons.append(f"Account only {profile.age_days} days old")
    if not profile.paid_before:
        reasons.append("No prior successful payment from this user")
    if profile.distinct_payers_24h >= 10:
        reasons.append(f"{profile.distinct_payers_24h} unrelated payers in 24h")
    if profile.fraud_reports:
        reasons.append(f"{profile.fraud_reports} prior fraud report(s)")
    if profile.verified_merchant:
        reasons.append("Verified merchant")
    if profile.paid_before:
        reasons.append("User has paid this beneficiary before")

    return BeneficiaryIntel(
        vpa=vpa,
        name=display,
        known=known,
        paid_before=profile.paid_before,
        age_days=profile.age_days,
        distinct_payers_24h=profile.distinct_payers_24h,
        fraud_reports=profile.fraud_reports,
        verified_merchant=profile.verified_merchant,
        trust_level=level,
        trust_score=score,
        summary=summary,
        reasons=reasons,
    )


def graph_intel(vpa: str, name: str = "", user_id: str = "u_kamla") -> dict[str, Any]:
    """Compact mule / graph risk view for the ops case file."""
    b = beneficiary_intel(vpa, name, user_id)
    # Mule-likeness: many unrelated payers, very new account, prior reports.  Bounded 0-1.
    raw = 0.0
    if not b.verified_merchant:
        raw += min(b.distinct_payers_24h, 120) / 120.0 * 0.45
    if b.age_days < 30:
        raw += (1.0 - b.age_days / 30.0) * 0.25
    if b.fraud_reports:
        raw += min(b.fraud_reports, 5) / 5.0 * 0.30
    mule_score = round(max(0.0, min(1.0, raw)), 2)
    signals: list[str] = []
    if b.distinct_payers_24h >= 10:
        signals.append("payer_diversity")
    if b.age_days < 30:
        signals.append("new_account")
    if b.fraud_reports:
        signals.append("prior_reports")
    if b.verified_merchant:
        signals.append("verified_merchant")
    if b.paid_before:
        signals.append("repeat_beneficiary")
    network: dict[str, Any] = {}
    try:  # Trust Graph is additive: a payee outside the demo network must never break trust
        from .graph import network_summary

        network = network_summary(vpa)
    except Exception:  # pragma: no cover - defensive, graph module is deterministic
        network = {}
    return {"mule_score": mule_score, "signals": signals, "beneficiary": b.to_dict(), "network": network}


def build_trust(vpa: str, name: str = "", user_id: str = "u_kamla") -> dict[str, Any]:
    g = graph_intel(vpa, name, user_id)
    return {"beneficiary": g["beneficiary"], "graph": {"mule_score": g["mule_score"], "signals": g["signals"],
                                                        "network": g.get("network") or {}}}
