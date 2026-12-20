"""Adaptive conversation planner.

The old agent asked a fixed sequence of questions.  This planner chooses the next
question by its expected value of information (EVSI): how much the answer could
change the decision, weighted by how likely each answer is given the current
posterior.  The result is explainable, deterministic and cheap.

EVSI uses the same asymmetric loss matrix as the business: missing a scam is far
more expensive than an unnecessary hold, and blocking a genuine payment has a real
friction cost.  The planner never decides release/hold/block; it only chooses what
to learn next.  The policy in kavach.decision still makes the decision.
"""
from __future__ import annotations

from typing import Any

from .config import settings
from .signals import weight_for

# Topics in display / tie-break order.  `confirm` is a closing question and has no
# signal, so it is never selected by EVSI; it is the fallback when nothing else is
# worth asking.
TOPICS: list[dict[str, Any]] = [
    {"topic": "on_call", "signal": "on_call_instructed", "label": "live call instruction"},
    {"topic": "authority", "signal": "authority_claim", "label": "claimed authority"},
    {"topic": "payee", "signal": "knows_payee_personally", "label": "payee relationship"},
    {"topic": "history", "signal": "known_beneficiary", "label": "repeat beneficiary history"},
    {"topic": "credentials", "signal": "credential_or_app_request", "label": "credential / remote-access request"},
    {"topic": "secrecy", "signal": "secrecy_requested", "label": "secrecy instruction"},
    {"topic": "reward", "signal": "reward_or_refund_promise", "label": "reward / refund promise"},
    {"topic": "investment", "signal": "investment_or_job_offer", "label": "investment / job offer"},
]
TOPIC_BY_SIGNAL = {item["signal"]: item["topic"] for item in TOPICS}
TOPIC_ORDER = {item["topic"]: i for i, item in enumerate(TOPICS)}

# Cost matrix (normalised units).  False negatives are the most expensive error.
# A hold buys time; a block on a genuine payment costs trust and support time.
LOSS = {
    "release": {"scam": 1.00, "genuine": 0.00},
    "hold": {"scam": 0.52, "genuine": 0.20},
    "block_and_alert": {"scam": 0.34, "genuine": 0.72},
}
# These costs are chosen so the planner's loss-minimising action agrees with the
# policy thresholds (release < 0.30, block >= 0.75).  They are a decision-theoretic
# explanation of the policy, not a second policy: kavach.decision remains the
# authority for the final action.
QUERY_COST = 0.012
MIN_EVSI = 0.0015
MAX_NEGATIVE_LOG_ODDS = 3.0

# Base belief that a signal is TRUE, as a simple affine function of the current
# posterior.  These are calibrated priors for a short UPI safety check, not learned
# correlations; they only rank questions and are deliberately conservative.
Q_TRUE = {
    "on_call_instructed": lambda p, s: 0.12 + 0.78 * p,
    "authority_claim": lambda p, s: 0.03 + 0.86 * p,
    "knows_payee_personally": lambda p, s: 0.82 - 0.52 * p,
    "known_beneficiary": lambda p, s: 0.70 - 0.42 * p,
    "credential_or_app_request": lambda p, s: 0.03 + 0.72 * p,
    "secrecy_requested": lambda p, s: 0.03 + 0.68 * p,
    "reward_or_refund_promise": lambda p, s: 0.04 + 0.58 * p,
    "investment_or_job_offer": lambda p, s: 0.03 + 0.50 * p,
}


def _clip(p: float, lo: float = 0.001, hi: float = 0.999) -> float:
    return max(lo, min(hi, float(p)))


def _logit(p: float) -> float:
    p = _clip(p)
    return __import__("math").log(p / (1.0 - p))


def _sigmoid(x: float) -> float:
    if x >= 0:
        return 1.0 / (1.0 + __import__("math").exp(-x))
    z = __import__("math").exp(x)
    return z / (1.0 + z)


def expected_loss(p: float) -> tuple[str, float]:
    """Return (best action, expected loss) for belief p at the fixed policy thresholds."""
    p = _clip(p)
    best_action, best_loss = "release", 1e9
    for action in ("release", "hold", "block_and_alert"):
        loss = p * LOSS[action]["scam"] + (1.0 - p) * LOSS[action]["genuine"]
        if loss < best_loss:
            best_action, best_loss = action, loss
    return best_action, best_loss


def decision_confidence(p: float) -> float:
    """0 at maximum uncertainty, 1 at certainty.  Used for UI/explainability only."""
    p = _clip(p)
    return round(1.0 - 2.0 * min(p, 1.0 - p), 3)


def _prospective_posterior(p: float, signal: str, value: bool, *, on_call: bool, neg_used: float, prior: float, device_on_call: bool = False) -> float:
    weight = weight_for(signal, value)
    if weight is None:
        return p
    if signal == "knows_payee_personally" and value is True and on_call:
        weight = round(weight * 0.4, 2)
    elif weight < 0 and device_on_call and signal in ("on_call_instructed", "knows_payee_personally", "known_beneficiary"):
        weight = round(weight * 0.4, 2)  # kept equal to agent.LIVE_CALL_DISCOUNT by tests/test_refinement.py
    if weight < 0:
        room = max(0.0, MAX_NEGATIVE_LOG_ODDS - neg_used)
        weight = -min(-weight, room)
    q = _sigmoid(_logit(p) + weight)
    if prior >= settings.block_above:
        q = max(q, settings.block_above)
    return _clip(q)


def _evsi_for(check: Any, signal: str) -> dict[str, Any] | None:
    p = _clip(float(getattr(check, "posterior", 0.5)))
    current_best, current_loss = expected_loss(p)
    q_true = _clip(Q_TRUE.get(signal, lambda _p, _s: 0.5)(p, getattr(check, "signals", {})), 0.02, 0.98)
    on_call = bool(getattr(check, "signals", {}).get("on_call_instructed"))
    neg_used = float(getattr(check, "neg_used", 0.0) or 0.0)
    prior = float(getattr(check, "prior", p) or p)

    p_true = _prospective_posterior(p, signal, True, on_call=on_call, neg_used=neg_used, prior=prior,
                                    device_on_call=bool(getattr(check, "device_on_call", False)))
    p_false = _prospective_posterior(p, signal, False, on_call=on_call, neg_used=neg_used, prior=prior,
                                    device_on_call=bool(getattr(check, "device_on_call", False)))
    _, loss_true = expected_loss(p_true)
    _, loss_false = expected_loss(p_false)
    expected_after = q_true * loss_true + (1.0 - q_true) * loss_false
    evsi = current_loss - expected_after - QUERY_COST
    return {
        "evsi": round(evsi, 4),
        "current_loss": round(current_loss, 4),
        "current_best_action": current_best,
        "q_true": round(q_true, 3),
        "posterior_if_true": round(p_true, 3),
        "posterior_if_false": round(p_false, 3),
        "answer_can_change_action": expected_loss(p_true)[0] != current_best or expected_loss(p_false)[0] != current_best,
    }


def candidate_topics(check: Any) -> list[dict[str, Any]]:
    """Unasked topics with an unknown signal, ranked by EVSI (stable tie-break)."""
    asked = set(getattr(check, "asked", []) or [])
    signals = getattr(check, "signals", {}) or {}
    out: list[dict[str, Any]] = []
    for item in TOPICS:
        topic, signal = item["topic"], item["signal"]
        if topic in asked or signals.get(signal) is not None:
            continue
        stats = _evsi_for(check, signal)
        if stats is None:
            continue
        out.append({"topic": topic, "signal": signal, "label": item["label"], **stats})
    out.sort(key=lambda c: (-c["evsi"], TOPIC_ORDER.get(c["topic"], 99)))
    return out


def choose_topic(check: Any) -> dict[str, Any]:
    """Choose the next topic or recommend stopping.  Returns a planner object."""
    candidates = candidate_topics(check)
    p = _clip(float(getattr(check, "posterior", 0.5)))
    conf = decision_confidence(p)
    if not candidates:
        return {
            "topic": "confirm",
            "signal": None,
            "why": "All high-value questions have been asked; ask the user to confirm their certainty.",
            "expected_information_gain": 0.0,
            "decision_confidence": conf,
            "candidates": [],
            "stop_reason": "low_value_of_information",
        }

    best = candidates[0]
    # A small bonus for the opening question keeps the first turn consistent for demos.
    if getattr(check, "answers", 0) == 0 and best["topic"] != "on_call":
        on_call = next((c for c in candidates if c["topic"] == "on_call"), None)
        if on_call:
            best = on_call

    why = _why(best, p)
    # Stop when no question is expected to be worth more than its cost (EVSI <= 0).
    # A positive-EVSI question is still asked even if all remaining ones are weak.
    stop_reason = None
    if getattr(check, "answers", 0) >= 2 and best["evsi"] <= 0.0:
        stop_reason = "low_value_of_information"
    return {
        "topic": best["topic"],
        "signal": best["signal"],
        "why": why,
        "expected_information_gain": best["evsi"],
        "decision_confidence": conf,
        "candidates": [
            {
                "topic": c["topic"],
                "signal": c["signal"],
                "evsi": c["evsi"],
                "asked": False,
                "posterior_if_true": c["posterior_if_true"],
                "posterior_if_false": c["posterior_if_false"],
            }
            for c in candidates
        ],
        "stop_reason": stop_reason,
    }


def _why(best: dict[str, Any], p: float) -> str:
    if best["evsi"] <= 0:
        return "No remaining question is expected to change the decision; closer confirmation is optional."
    direction = "toward release" if p >= settings.release_below else "toward a higher-risk action"
    if best["posterior_if_true"] != best["posterior_if_false"]:
        return (
            "Highest expected value of information: the answer could move the posterior "
            f"from {round(p * 100)}% to {round(best['posterior_if_true'] * 100)}% (yes) or "
            f"{round(best['posterior_if_false'] * 100)}% (no), {direction}."
        )
    return "Highest expected value of information among the unasked questions."


def best_evsi(check: Any) -> float:
    c = candidate_topics(check)
    return c[0]["evsi"] if c else 0.0


def stop_reason(check: Any) -> str | None:
    """Deterministic stop rule shared with the agent.  None means keep asking."""
    answers = int(getattr(check, "answers", 0) or 0)
    posterior = float(getattr(check, "posterior", 0.0) or 0.0)
    if answers >= settings.max_turns:
        return "max_turns"
    if answers >= 2 and posterior >= 0.95:
        return "high_certainty"
    if answers >= 1 and posterior <= 0.15:
        return "low_certainty"
    if answers >= 2:
        candidates = candidate_topics(check)
        if not candidates or candidates[0]["evsi"] <= 0.0:
            return "low_value_of_information"
    return None


def initial_plan(check: Any) -> dict[str, Any]:
    """Planner metadata for the first question (on_call)."""
    candidates = candidate_topics(check)
    on_call = next((c for c in candidates if c["topic"] == "on_call"), None)
    conf = decision_confidence(float(getattr(check, "posterior", 0.5)))
    return {
        "topic": "on_call",
        "signal": "on_call_instructed",
        "why": "Opening question: establish whether a live caller is directing this payment before weighing other evidence.",
        "expected_information_gain": round((on_call or {}).get("evsi", 0.0), 4),
        "decision_confidence": conf,
        "candidates": [
            {"topic": c["topic"], "signal": c["signal"], "evsi": c["evsi"], "asked": False,
             "posterior_if_true": c["posterior_if_true"], "posterior_if_false": c["posterior_if_false"]}
            for c in candidates
        ],
        "stop_reason": None,
    }
