"""Adaptive conversation planner: metadata, candidates, EVSI and stop reasons.

Contract: docs/API_V2.md "Planner object (on start / answer)" and the new
`known_beneficiary` / `investment_or_job_offer` signals.

Two layers are covered:
* API-level: the planner object on real start/answer responses, the question
  sequence of the live offline agent, and the stop reason of every reachable
  stop rule (high_certainty, low_certainty, max_turns).
* Module-level: the deterministic EVSI / decision-confidence / stop-rule logic in
  kavach.planner, including low_value_of_information, which is hard to reach from
  the scripted UI flows.
"""
from __future__ import annotations

import math
import types

import pytest

from test_v2_support import (
    ANSWER_SCRIPT,
    BENEFICIARY_ANSWER,
    DIGITAL_ARREST,
    GROCERY,
    HOLD_ANSWERS,
    INVESTMENT_ANSWER,
    NEUTRAL,
    REASSURE_ANSWERS,
    ROHIT_NEW_ACCOUNT,
    ROHIT_ON_CALL,
    VALID_STOP_REASONS,
    answer,
    assess,
    hold_flow,
    run_check,
    start_check,
)

from kavach import planner
from kavach.config import settings
from kavach.signals import SIGNAL_ORDER, SIGNALS

PLANNER_KEYS = {
    "topic",
    "signal",
    "why",
    "expected_information_gain",
    "decision_confidence",
    "candidates",
    "stop_reason",
}
CANDIDATE_KEYS = {"topic", "signal", "evsi", "asked"}
NEW_SIGNALS = {"known_beneficiary", "investment_or_job_offer"}
ALL_TOPIC_SIGNALS = {item["signal"] for item in planner.TOPICS}


# --------------------------------------------------------------------------- module-level: EVSI + rules
def fake_check(posterior: float, *, signals: dict | None = None, asked: list[str] | None = None,
               answers: int = 0, prior: float | None = None, neg_used: float = 0.0):
    return types.SimpleNamespace(
        posterior=posterior,
        prior=posterior if prior is None else prior,
        signals=dict(signals or {}),
        asked=list(asked or []),
        answers=answers,
        neg_used=neg_used,
    )


def test_decision_confidence_is_zero_at_max_uncertainty_and_rises_toward_certainty():
    assert planner.decision_confidence(0.5) == 0.0
    assert planner.decision_confidence(0.95) == pytest.approx(0.9)
    assert planner.decision_confidence(0.05) == pytest.approx(0.9)
    assert planner.decision_confidence(0.8) > planner.decision_confidence(0.6) > planner.decision_confidence(0.5)
    assert 0.0 <= planner.decision_confidence(0.93) <= 1.0


def test_expected_loss_picks_the_policy_action_for_each_band():
    """The planner's expected-loss model agrees with the 0.30 / 0.75 policy thresholds."""
    assert planner.expected_loss(0.10)[0] == "release"
    assert planner.expected_loss(0.29)[0] == "release"
    assert planner.expected_loss(0.50)[0] == "hold"
    assert planner.expected_loss(0.74)[0] == "hold"
    assert planner.expected_loss(0.90)[0] == "block_and_alert"
    # Expected loss is finite and non-negative for every band.
    for p in (0.0, 0.1, 0.35, 0.5, 0.75, 1.0):
        action, loss = planner.expected_loss(p)
        assert action in {"release", "hold", "block_and_alert"}
        assert isinstance(loss, float) and math.isfinite(loss) and loss >= 0.0


def test_stop_reason_rules_are_deterministic():
    # 0 answers: never stopped, however extreme the prior.
    assert planner.stop_reason(fake_check(0.01, answers=0)) is None
    assert planner.stop_reason(fake_check(0.99, answers=0)) is None
    # max_turns wins once the answer cap is reached.
    assert planner.stop_reason(fake_check(0.50, answers=settings.max_turns)) == "max_turns"
    assert planner.stop_reason(fake_check(0.999, answers=settings.max_turns)) == "max_turns"
    # high_certainty needs at least two answers and posterior >= 0.95.
    assert planner.stop_reason(fake_check(0.955, answers=2)) == "high_certainty"
    assert planner.stop_reason(fake_check(0.955, answers=1)) is None
    # low_certainty needs at least one answer and posterior <= 0.15.
    assert planner.stop_reason(fake_check(0.15, answers=1)) == "low_certainty"
    assert planner.stop_reason(fake_check(0.15, answers=0)) is None
    # low_value_of_information: at least two answers and no question worth asking.
    all_known = {signal: True for signal in SIGNAL_ORDER}
    assert planner.stop_reason(fake_check(0.60, signals=all_known, answers=2)) == "low_value_of_information"
    assert planner.stop_reason(fake_check(0.60, signals=all_known, answers=1)) is None
    # Every reason returned is in the documented set.
    for check in (
        fake_check(0.50, answers=settings.max_turns),
        fake_check(0.99, answers=2),
        fake_check(0.01, answers=1),
        fake_check(0.60, signals=all_known, answers=2),
        fake_check(0.50, answers=0),
    ):
        assert planner.stop_reason(check) in VALID_STOP_REASONS | {None}


def test_candidate_topics_are_ranked_and_skip_asked_or_known_signals():
    check = fake_check(0.62, asked=["on_call"], signals={"authority_claim": True})
    candidates = planner.candidate_topics(check)
    assert candidates, "there must be unasked questions left at this belief"
    topics = [c["topic"] for c in candidates]
    assert "on_call" not in topics, "an asked topic must never be offered again"
    assert "authority" not in topics, "a known signal must not be asked again"
    assert [c["evsi"] for c in candidates] == sorted((c["evsi"] for c in candidates), reverse=True)
    for candidate in candidates:
        assert {"topic", "signal", "evsi"} <= set(candidate)
        assert candidate["signal"] in ALL_TOPIC_SIGNALS
        assert math.isfinite(candidate["evsi"])


def test_planner_covers_both_new_signals_as_candidate_topics():
    """known_beneficiary and investment_or_job_offer are first-class planner topics."""
    signals = {c["signal"] for c in planner.candidate_topics(fake_check(0.93))}
    assert NEW_SIGNALS <= signals, signals
    assert NEW_SIGNALS <= ALL_TOPIC_SIGNALS
    assert NEW_SIGNALS <= set(SIGNALS)
    # Both new signals carry an explainable weight and a label.
    for name in NEW_SIGNALS:
        assert SIGNALS[name]["weights"], name
        for value in (True, False):
            if value in SIGNALS[name]["weights"]:
                assert SIGNALS[name]["labels"].get(value, {}).get("en")


def test_low_value_of_information_plan_offers_no_question_and_a_reason():
    all_known = {signal: True for signal in SIGNAL_ORDER}
    plan = planner.choose_topic(fake_check(0.60, signals=all_known, answers=2))
    assert plan["stop_reason"] == "low_value_of_information"
    assert plan["candidates"] == []
    assert plan["expected_information_gain"] == 0.0
    assert isinstance(plan["why"], str) and plan["why"].strip()


# --------------------------------------------------------------------------- API-level: start shape
def test_start_returns_planner_metadata(client):
    payment = assess(client, DIGITAL_ARREST)
    start = start_check(client, payment["payment_id"], "hi")
    plan = start.get("planner")
    assert isinstance(plan, dict), "POST /api/checks/start must include planner"
    assert PLANNER_KEYS <= set(plan), sorted(PLANNER_KEYS - set(plan))
    assert plan["topic"] == "on_call", "the offline check opens by asking whether a caller is directing the payment"
    assert plan["signal"] == "on_call_instructed"
    assert plan["stop_reason"] is None
    assert isinstance(plan["why"], str) and plan["why"].strip()
    assert isinstance(plan["expected_information_gain"], (int, float))
    assert -1.0 <= plan["expected_information_gain"] <= 1.0
    assert isinstance(plan["decision_confidence"], (int, float))
    assert 0.0 <= plan["decision_confidence"] <= 1.0


def test_planner_candidates_are_ranked_and_annotated(client):
    payment = assess(client, DIGITAL_ARREST)
    start = start_check(client, payment["payment_id"], "en")
    plan = start["planner"]
    candidates = plan["candidates"]
    assert isinstance(candidates, list) and candidates, "the planner must expose its candidate questions"
    for candidate in candidates:
        assert CANDIDATE_KEYS <= set(candidate), sorted(CANDIDATE_KEYS - set(candidate))
        assert isinstance(candidate["asked"], bool)
        assert isinstance(candidate["evsi"], (int, float)) and math.isfinite(candidate["evsi"])
        assert candidate["signal"] in ALL_TOPIC_SIGNALS
    evsis = [candidate["evsi"] for candidate in candidates]
    assert evsis == sorted(evsis, reverse=True), "candidates must be ranked by EVSI"
    assert all(candidate["asked"] is False for candidate in candidates)
    assert plan["topic"] in {candidate["topic"] for candidate in candidates}, "the chosen question comes from the ranked list"


def test_start_candidates_expose_the_two_new_signal_topics(client):
    """Across a high-risk and a moderate-risk opening, both new topics appear in the candidate list."""
    arrest = assess(client, DIGITAL_ARREST)
    arrest_start = start_check(client, arrest["payment_id"], "en")
    rohit = assess(client, ROHIT_NEW_ACCOUNT)
    rohit_start = start_check(client, rohit["payment_id"], "en")
    offered = {c["signal"] for c in arrest_start["planner"]["candidates"]}
    offered |= {c["signal"] for c in rohit_start["planner"]["candidates"]}
    assert NEW_SIGNALS <= offered, sorted(offered)
    assert offered <= ALL_TOPIC_SIGNALS


# --------------------------------------------------------------------------- API-level: answer flow
def test_answer_updates_planner_and_never_reasks_a_topic(client):
    payment = assess(client, DIGITAL_ARREST)
    start = start_check(client, payment["payment_id"], "hi")
    asked: list[str] = []
    if start["planner"].get("topic"):
        asked.append(start["planner"]["topic"])

    reply = start
    seen_planners: list[dict] = []
    for text in ANSWER_SCRIPT:
        if reply.get("done"):
            break
        reply = answer(client, start["check_id"], text)
        plan = reply.get("planner")
        assert isinstance(plan, dict), "every answer response must carry planner metadata"
        assert PLANNER_KEYS <= set(plan), sorted(PLANNER_KEYS - set(plan))
        assert isinstance(plan["decision_confidence"], (int, float))
        assert 0.0 <= plan["decision_confidence"] <= 1.0
        seen_planners.append(plan)
        for candidate in plan["candidates"]:
            # A candidate offered as unasked must not already have been asked.
            if candidate.get("asked") is False:
                assert candidate["topic"] not in asked, (
                    "planner re-offered topic %r that was already asked (%r)" % (candidate["topic"], asked)
                )
        topic = plan.get("topic")
        if topic:
            assert topic not in asked, "planner asked topic %r twice (%r)" % (topic, asked)
            asked.append(topic)
        else:
            # A finished check may have no next question; it must then carry a stop reason.
            assert plan.get("stop_reason") in VALID_STOP_REASONS
    assert reply.get("done") is True
    assert asked, "the conversation must ask at least one question"
    assert len(asked) <= settings.max_turns + 1


def test_finished_check_planner_reports_a_documented_stop_reason(client):
    payment = assess(client, DIGITAL_ARREST)
    start = start_check(client, payment["payment_id"], "hi")
    reply = start
    for text in ANSWER_SCRIPT:
        if reply.get("done"):
            break
        reply = answer(client, start["check_id"], text)
    assert reply.get("done") is True
    plan = reply["planner"]
    assert plan["stop_reason"] in VALID_STOP_REASONS
    # Stop reason and measured state agree with the planner's own rules.
    answers_given = int(reply["turn"]) - 1
    posterior = float(reply["posterior"])
    if plan["stop_reason"] == "max_turns":
        assert answers_given >= settings.max_turns
    elif plan["stop_reason"] == "high_certainty":
        assert answers_given >= 2 and posterior >= 0.95
    elif plan["stop_reason"] == "low_certainty":
        assert answers_given >= 1 and posterior <= 0.15
    elif plan["stop_reason"] == "low_value_of_information":
        assert answers_given >= 2


def test_digital_arrest_stops_on_high_certainty_and_blocks(client):
    flow = run_check(client, DIGITAL_ARREST, ANSWER_SCRIPT)
    final = flow["final"]
    assert final["done"] is True
    assert final["planner"]["stop_reason"] == "high_certainty"
    assert final["posterior"] >= 0.95
    assert final["decision"]["action"] == "block_and_alert"
    assert int(final["turn"]) - 1 == 2, "two strong answers are enough for high certainty"


def test_reassuring_answers_stop_on_low_certainty_and_release(client):
    flow = run_check(client, ROHIT_NEW_ACCOUNT, REASSURE_ANSWERS)
    final = flow["final"]
    assert final["done"] is True
    assert final["planner"]["stop_reason"] == "low_certainty"
    assert final["posterior"] <= 0.15
    assert final["decision"]["action"] == "release"
    assert int(final["turn"]) - 1 == 1


def test_neutral_answers_during_a_live_call_hold(client):
    """Reassurance on a live call is discounted, so more questions soon stop being worth asking."""
    final = hold_flow(client)["final"]
    assert final["done"] is True
    assert final["planner"]["stop_reason"] == "low_value_of_information"
    assert final["decision"]["action"] == "hold"
    assert 0.30 <= final["posterior"] < 0.75


def test_mixed_answers_run_to_max_turns(client):
    flow = run_check(client, ROHIT_ON_CALL, ["wo mere bete ka dost hai", NEUTRAL, NEUTRAL, NEUTRAL])
    final = flow["final"]
    assert final["planner"]["stop_reason"] == "max_turns"
    assert int(final["turn"]) - 1 == settings.max_turns
    assert final["decision"]["action"] == "hold"


def test_neutral_answers_on_a_moderate_payment_stop_on_low_value_of_information(client):
    """When every remaining question has non-positive EVSI the planner stops before max_turns."""
    flow = run_check(client, ROHIT_NEW_ACCOUNT, HOLD_ANSWERS)
    final = flow["final"]
    assert final["done"] is True
    assert final["planner"]["stop_reason"] == "low_value_of_information"
    assert int(final["turn"]) - 1 < settings.max_turns, "low value of information must stop before the turn cap"
    assert final["decision"]["action"] == "hold"
    # Every remaining candidate is worth less than the cost of asking (best EVSI <= 0).
    remaining = final["planner"]["candidates"]
    assert remaining, "the planner still reports its candidate audit trail"
    assert max(c["evsi"] for c in remaining) <= 1e-9


def test_decision_confidence_is_exposed_on_the_final_decision(client):
    flow = hold_flow(client)
    final = flow["final"]
    decision = final["decision"]
    assert "confidence" in decision, "API_V2: decision.confidence on the finished answer"
    expected = 1.0 - 2.0 * min(final["posterior"], 1.0 - final["posterior"])
    assert decision["confidence"] == pytest.approx(expected, abs=0.01)
    assert final["planner"]["decision_confidence"] == pytest.approx(expected, abs=0.01)


def test_planner_is_deterministic_offline(client):
    """Two identical runs produce the same question sequence, EVSI and stop reason."""
    def trace():
        payment = assess(client, ROHIT_ON_CALL)
        start = start_check(client, payment["payment_id"], "hi")
        plans = [start["planner"]]
        reply = start
        for text in HOLD_ANSWERS:
            if reply.get("done"):
                break
            reply = answer(client, start["check_id"], text)
            plans.append(reply["planner"])
        return reply, plans

    first_reply, first_plans = trace()
    second_reply, second_plans = trace()
    assert first_reply["done"] is True and second_reply["done"] is True
    assert first_reply["decision"]["action"] == second_reply["decision"]["action"] == "hold"
    assert first_reply["planner"]["stop_reason"] == second_reply["planner"]["stop_reason"] == "low_value_of_information"
    assert first_reply["posterior"] == second_reply["posterior"]
    assert len(first_plans) == len(second_plans)
    for a, b in zip(first_plans, second_plans):
        assert a["topic"] == b["topic"]
        assert a["signal"] == b["signal"]
        assert a["stop_reason"] == b["stop_reason"]
        assert a["expected_information_gain"] == b["expected_information_gain"]
        assert [(c["topic"], c["evsi"]) for c in a["candidates"]] == [
            (c["topic"], c["evsi"]) for c in b["candidates"]
        ]


# --------------------------------------------------------------------------- new signals, end to end
def test_investment_or_job_offer_is_extracted_and_raises_the_posterior(client):
    payment = assess(client, ROHIT_NEW_ACCOUNT)
    start = start_check(client, payment["payment_id"], "hi")
    first = answer(client, start["check_id"], INVESTMENT_ANSWER)
    assert first["done"] is False
    assert first["signals"]["investment_or_job_offer"] is True
    update = next((u for u in first["signal_updates"] if u["signal"] == "investment_or_job_offer"), None)
    assert update is not None, first["signal_updates"]
    assert update["value"] is True
    assert update["log_odds"] == pytest.approx(1.1)
    assert isinstance(update["label"], str) and update["label"].strip()
    assert first["posterior"] > start["posterior"], (start["posterior"], first["posterior"])

    final = walk_remaining(client, start["check_id"], first, [NEUTRAL, NEUTRAL, NEUTRAL])
    assert final["done"] is True
    assert final["signals"]["investment_or_job_offer"] is True
    assert final["decision"]["action"] == "hold"


def test_known_beneficiary_is_extracted_and_lowers_the_posterior(client):
    payment = assess(client, ROHIT_NEW_ACCOUNT)
    start = start_check(client, payment["payment_id"], "hi")
    reply = answer(client, start["check_id"], BENEFICIARY_ANSWER)
    assert reply["signals"]["known_beneficiary"] is True
    update = next((u for u in reply["signal_updates"] if u["signal"] == "known_beneficiary"), None)
    assert update is not None, reply["signal_updates"]
    assert update["value"] is True
    assert update["log_odds"] < 0, "repeat-beneficiary evidence must lower risk"
    assert isinstance(update["label"], str) and update["label"].strip()
    assert reply["posterior"] < start["posterior"], (start["posterior"], reply["posterior"])
    # "new account" is the opposite evidence and must not be read as a known beneficiary.
    final = walk_remaining(client, start["check_id"], reply, [NEUTRAL, NEUTRAL, NEUTRAL])
    assert final["done"] is True
    assert final["signals"]["known_beneficiary"] is True


def test_every_answer_carries_both_new_signal_keys(client):
    payment = assess(client, ROHIT_NEW_ACCOUNT)
    start = start_check(client, payment["payment_id"], "hi")
    reply = answer(client, start["check_id"], NEUTRAL)
    for name in NEW_SIGNALS:
        assert name in reply["signals"], name
    # Signals that were never learned stay null rather than being invented.
    assert reply["signals"]["known_beneficiary"] is None
    assert reply["signals"]["investment_or_job_offer"] is None
    # The whole v1 signal set is still present.
    for name in SIGNAL_ORDER:
        assert name in reply["signals"], name


def test_new_account_wording_reads_as_unknown_beneficiary(client):
    payment = assess(client, ROHIT_NEW_ACCOUNT)
    start = start_check(client, payment["payment_id"], "hi")
    reply = answer(client, start["check_id"], "This is a new account, first time I am sending")
    assert reply["signals"]["known_beneficiary"] is False
    update = next((u for u in reply["signal_updates"] if u["signal"] == "known_beneficiary"), None)
    assert update is not None and update["value"] is False and update["log_odds"] > 0


# --------------------------------------------------------------------------- small local helper
def walk_remaining(client, check_id, reply, answers):
    for text in answers:
        if reply.get("done"):
            break
        reply = answer(client, check_id, text)
    return reply
