"""V2 Trust Operations: health, metrics, ops analytics, playbooks, seed/reset,
case briefs, copilot and audit export/redaction.

Contract: docs/API_V2.md. Everything is offline (KAVACH_OFFLINE=1, pinned in
tests/conftest.py): briefs and copilot MUST use their deterministic templates and
report source="deterministic". No network, no provider key, temp audit/case DBs.
"""
from __future__ import annotations

import json
import os
from datetime import datetime

import pytest

from test_v2_support import (
    ANSWER_SCRIPT,
    DIGITAL_ARREST,
    GROCERY,
    HOLD_ANSWERS,
    REASSURE_ANSWERS,
    ROHIT_NEW_ACCOUNT,
    ROHIT_ON_CALL,
    audit_events,
    audit_export,
    assess,
    blocked_case,
    brief,
    copilot,
    get_case,
    held_case,
    list_cases,
    ops_summary,
    playbooks,
    resolve,
    run_check,
    seed,
    send_alert,
)

from kavach.config import settings

KPI_KEYS = {
    "payments_screened", "value_screened", "value_protected", "threats_detected", "blocked", "held",
    "released", "hold_cancel_rate", "false_positive_proxy", "avg_decision_ms", "guardrail_blocks",
    "llm_calls", "fallbacks", "active_holds", "active_alerts", "open_cases",
}
FUNNEL_STAGES = ["Screened", "Checked", "Held", "Blocked"]
PROTECTED_STATUSES = ("blocked", "cancelled_hold", "reported")
ROSTER = {"digital_arrest", "kyc_remote_access", "task_reward", "investment", "impersonation", "biller_spoof"}


def plain_rupees(value: float) -> str:
    """The deterministic templates format money as '₹' + Western thousands separators."""
    return "₹" + format(int(round(float(value))), ",d")


def scripted_portfolio(client) -> dict:
    """Build a known six-case portfolio through the real HTTP pipeline.

    released(480) + released-after-check(15,000) + held(15,000) + cancelled_hold(15,000)
    + blocked(48,000) + reported-from-blocked(48,000)
    """
    grocery = assess(client, GROCERY)
    released_through_check = run_check(client, ROHIT_NEW_ACCOUNT, REASSURE_ANSWERS)
    held = run_check(client, ROHIT_ON_CALL, HOLD_ANSWERS)
    cancelled = run_check(client, ROHIT_ON_CALL, HOLD_ANSWERS)
    assert resolve(client, cancelled["case_id"], "cancel_hold", note="verified with son").status_code == 200
    blocked = run_check(client, DIGITAL_ARREST, ANSWER_SCRIPT)
    reported = run_check(client, DIGITAL_ARREST, ANSWER_SCRIPT)
    assert resolve(client, reported["case_id"], "report", note="complaint filed").status_code == 200
    return {
        "grocery": grocery,
        "released_through_check": released_through_check,
        "held": held,
        "cancelled": cancelled,
        "blocked": blocked,
        "reported": reported,
    }


# --------------------------------------------------------------------------- health
def test_health_exposes_v2_fields_and_the_case_store(client):
    health = client.get("/api/health").json()
    assert health["status"] == "ok"
    assert health["version"] == "2.0.0"
    assert health["offline"] is True
    assert health["llm"]["mode"] == "offline"
    # v2 additions
    assert isinstance(health["providers"], dict)
    assert health["providers"]["mode"] == "offline"
    assert isinstance(health["providers"]["chain"], list)
    features = health["features"]
    for flag in ("adaptive_planner", "trust_council", "persistent_cases", "case_lifecycle",
                 "ai_brief", "copilot", "playbooks", "redaction_export"):
        assert features[flag] is True, flag
    assert features["operator_key"] is False, "operator key is blank in the test environment"
    assert features["rate_limit_per_min"] == 0, "rate limiting is disabled in the test environment"
    store = health["case_store"]
    assert store["path"].endswith("cases.db")
    assert store["cases"] == 0 and store["counts"]["total"] == 0

    assess(client, DIGITAL_ARREST)
    health = client.get("/api/health").json()
    assert health["case_store"]["cases"] == 1
    assert health["case_store"]["counts"]["in_review"] == 1
    # The health payload never leaks the full filesystem path.
    assert "kavach-tests-" not in json.dumps(health["case_store"])


# --------------------------------------------------------------------------- playbooks
def test_playbooks_library_is_public_complete_and_versioned(client):
    body = playbooks(client)
    assert body["version"] == "1.0"
    items = body["playbooks"]
    assert isinstance(items, list) and len(items) == 6
    ids = [item["id"] for item in items]
    assert len(ids) == len(set(ids))
    assert set(ids) == ROSTER
    for item in items:
        for key in ("id", "name", "severity", "red_flags", "advice", "signals", "signal_count"):
            assert key in item, (item.get("id"), key)
        assert item["severity"] in {"low", "medium", "high", "critical"}
        assert isinstance(item["red_flags"], list) and item["red_flags"]
        assert all(isinstance(flag, str) and flag.strip() for flag in item["red_flags"])
        assert isinstance(item["advice"], str) and item["advice"].strip()
        assert isinstance(item["signals"], list) and item["signals"]
        assert item["signal_count"] == len(item["signals"])
        assert "keywords" not in item, "regex internals must not be part of the public playbook view"
    by_id = {item["id"]: item for item in items}
    assert "authority_claim" in by_id["digital_arrest"]["signals"]
    assert "investment_or_job_offer" in by_id["investment"]["signals"]
    assert "third_party_claims_family" in by_id["impersonation"]["signals"]
    assert by_id["digital_arrest"]["severity"] == "critical"


# --------------------------------------------------------------------------- ops summary
def test_empty_portfolio_ops_summary_is_zeroed(client):
    summary = ops_summary(client)
    assert datetime.fromisoformat(summary["generated_at"].replace("Z", "+00:00"))
    k = summary["kpis"]
    assert KPI_KEYS <= set(k), sorted(KPI_KEYS - set(k))
    for key in ("payments_screened", "value_screened", "value_protected", "threats_detected", "blocked",
                "held", "released", "active_holds", "active_alerts", "open_cases", "guardrail_blocks",
                "llm_calls", "fallbacks"):
        assert k[key] == 0, (key, k[key])
    assert k["hold_cancel_rate"] == 0.0
    assert k["false_positive_proxy"] == 0.0, "no releases yet -> demo proxy is explicitly 0"
    assert k["avg_decision_ms"] == 0.0
    assert [row["stage"] for row in summary["funnel"]] == FUNNEL_STAGES
    assert all(row["count"] == 0 for row in summary["funnel"])
    assert summary["typologies"] == []
    assert summary["outcomes"] == []
    # Policy + model metadata mirror the running configuration.
    assert summary["policy"] == {
        "voice_threshold": 0.35, "release_below": 0.30, "block_above": 0.75,
        "hold_minutes": 60, "max_turns": 4,
    }
    assert summary["policy"]["voice_threshold"] == settings.voice_check_threshold
    assert summary["policy"]["release_below"] == settings.release_below
    assert summary["policy"]["block_above"] == settings.block_above
    assert summary["policy"]["hold_minutes"] == settings.hold_minutes
    assert summary["policy"]["max_turns"] == settings.max_turns
    assert summary["risk_model"] == {"name": "kavach-risk-lr-v1", "features": 12, "synthetic": True}
    assert summary["provider"]["mode"] == "offline"
    assert isinstance(summary["provider"]["chain"], list)


def test_ops_summary_math_on_a_known_six_case_portfolio(client):
    flows = scripted_portfolio(client)
    summary = ops_summary(client)
    listed = list_cases(client)
    cases = listed["cases"]
    counts = listed["counts"]
    k = summary["kpis"]

    # Portfolio shape: 2 released, 1 held, 1 cancelled_hold, 1 blocked, 1 reported.
    assert listed["total"] == 6
    assert counts["released"] == 2 and counts["held"] == 1 and counts["cancelled_hold"] == 1
    assert counts["blocked"] == 1 and counts["reported"] == 1
    assert counts["in_review"] == 0 and counts["released_after_hold"] == 0
    assert {c["case_id"] for c in cases} == {
        flows["grocery"]["case_id"], flows["released_through_check"]["case_id"], flows["held"]["case_id"],
        flows["cancelled"]["case_id"], flows["blocked"]["case_id"], flows["reported"]["case_id"],
    }

    # --- value accounting -------------------------------------------------------
    expected_screened = 480 + 15000 + 15000 + 15000 + 48000 + 48000
    expected_protected = 48000 + 15000 + 48000  # blocked + cancelled_hold + reported
    assert k["payments_screened"] == 6
    assert k["value_screened"] == expected_screened == sum(c["amount"] for c in cases)
    assert k["value_protected"] == expected_protected
    assert k["value_protected"] == sum(
        c["amount"] for c in cases if c["status"] in PROTECTED_STATUSES
    ), "value_protected is defined as blocked + cancelled_hold + reported"
    # The released-after-check and plain-released money is NOT counted as protected.
    assert k["value_protected"] < k["value_screened"]

    # --- counts ------------------------------------------------------------------
    assert k["blocked"] == counts["blocked"] == 1
    assert k["held"] == counts["held"] == 1
    assert k["released"] == counts["released"] == 2
    assert k["cancelled_hold"] == counts["cancelled_hold"] == 1
    assert k["reported"] == counts["reported"] == 1
    assert k["in_review"] == counts["in_review"] == 0
    assert k["active_holds"] == counts["held"] == 1
    assert k["open_cases"] == counts["in_review"] + counts["held"] + counts["blocked"] == 2
    assert k["threats_detected"] == sum(1 for c in cases if c["action"] in ("hold", "block_and_alert")) == 4
    assert k["active_alerts"] == sum(
        c["alerts_count"] for c in cases if c["status"] in ("blocked", "held", "reported", "in_review")
    ) == 2
    assert k["hold_cancel_rate"] == 1.0, "one cancelled hold, zero released-after-hold"
    assert k["false_positive_proxy"] == 0.0, "no reported-after-release cases"
    assert k["reported_after_release"] == 0
    assert k["guardrail_blocks"] == 0
    assert k["llm_calls"] == 0 and k["fallbacks"] == 0
    assert k["avg_decision_ms"] >= 0.0

    # --- funnel ----------------------------------------------------------------
    funnel = {row["stage"]: row["count"] for row in summary["funnel"]}
    assert funnel["Screened"] == 6
    assert funnel["Checked"] == 5, "all but the released grocery passed through a check"
    assert funnel["Held"] == 2, "held + cancelled_hold + released_after_hold"
    assert funnel["Blocked"] == 2, "blocked + reported-from-blocked"

    # --- outcomes: every case exactly once, value = value_screened ---------------
    outcomes = {row["status"]: row for row in summary["outcomes"]}
    assert sum(row["count"] for row in outcomes.values()) == 6
    assert sum(row["value"] for row in outcomes.values()) == expected_screened
    assert outcomes["released"]["count"] == 2 and outcomes["released"]["value"] == 15480
    assert outcomes["held"]["count"] == 1 and outcomes["held"]["value"] == 15000
    assert outcomes["cancelled_hold"]["count"] == 1 and outcomes["cancelled_hold"]["value"] == 15000
    assert outcomes["blocked"]["count"] == 1 and outcomes["blocked"]["value"] == 48000
    assert outcomes["reported"]["count"] == 1 and outcomes["reported"]["value"] == 48000
    for row in summary["outcomes"]:
        assert {"status", "count", "value"} <= set(row)

    # --- typologies: excludes plain releases, matches the case list ---------------
    expected_typ: dict[str, list[float]] = {}
    for c in cases:
        if c["status"] == "released" or c["action"] == "release":
            continue
        row = expected_typ.setdefault(c["typology"] or "unknown", [0, 0.0])
        row[0] += 1
        row[1] += c["amount"]
    actual_typ = {row["typology"]: [row["count"], row["value"]] for row in summary["typologies"]}
    assert actual_typ == expected_typ
    total_typ = sum(row["count"] for row in summary["typologies"])
    assert total_typ == 4, "the two released cases are not part of the typology distribution"
    assert all(row["label"] for row in summary["typologies"])
    assert "digital_arrest" in actual_typ
    assert actual_typ["digital_arrest"][1] >= 96000  # blocked + reported digital-arrest cases
    assert all(row["typology"] != "unknown" or row["label"] == "Unclassified" for row in summary["typologies"])


def test_ops_summary_agrees_with_metrics_endpoint(client):
    scripted_portfolio(client)
    summary = ops_summary(client)
    metrics = client.get("/api/metrics").json()
    k = summary["kpis"]
    assert metrics["cases"] == k["payments_screened"] == 6
    assert metrics["value_screened"] == k["value_screened"]
    assert metrics["value_protected"] == k["value_protected"]
    assert metrics["active_holds"] == k["active_holds"] == 1
    assert metrics["open_cases"] == k["open_cases"] == 2
    assert metrics["active_alerts"] == k["active_alerts"]
    # v1 counters counted only the real HTTP traffic (6 assessments, 4 checks, 2 releases, 1 hold, 2 blocks, 1 cancel doesn't count).
    assert metrics["payments"] == 6
    assert metrics["voice_checks"] == 5, "every case except the released grocery started a check"
    assert metrics["released"] == 2, "grocery release + released-after-check"
    assert metrics["held"] == 2, "two checks ended in hold (one later cancelled, one still held)"
    assert metrics["blocked"] == 2, "blocked + reported-from-blocked"
    assert sum(metrics["typologies"].values()) == 4, "typologies exclude the two released cases"
    assert metrics["typologies"].get("digital_arrest", 0) >= 2


# --------------------------------------------------------------------------- seed
def test_seed_builds_the_deterministic_six_case_portfolio(client):
    result = seed(client)
    assert result["status"] == "seeded"
    assert result["created"] == 6
    assert len(result["case_ids"]) == 6
    assert len(set(result["case_ids"])) == 6

    listed = list_cases(client)
    assert listed["total"] == 6
    assert {c["case_id"] for c in listed["cases"]} == set(result["case_ids"])
    counts = listed["counts"]
    assert counts["total"] == 6
    assert counts["in_review"] == 0, "every seeded case must reach a decision"
    # Exact seeded mix (regression guard for the hold-resolution demo): 1 held, 3 blocked, 2 released.
    assert counts["held"] == 1, "the seeded portfolio must include exactly one held case"
    assert counts["blocked"] == 3
    assert counts["released"] == 2
    assert counts["cancelled_hold"] == 0 and counts["released_after_hold"] == 0 and counts["reported"] == 0
    assert sum(counts[s] for s in ("held", "blocked", "released", "cancelled_hold",
                                   "released_after_hold", "reported")) == 6

    cases = {c["payee_name"]: c for c in listed["cases"]}
    # Portfolio coverage required by API_V2.
    grocery = cases["Sharma Kirana Store"]
    assert grocery["status"] == "released" and grocery["action"] == "release"
    assert grocery["amount"] == 480 and grocery["check_id"] is None
    arrest = cases["Safe Custody Account"]
    assert arrest["status"] == "blocked" and arrest["action"] == "block_and_alert"
    assert arrest["typology"] == "digital_arrest"
    assert arrest["amount"] == 48000
    kyc = cases["MSEDCL KYC Desk"]
    assert kyc["status"] == "blocked" and kyc["typology"] == "kyc_remote_access"
    assert kyc["amount"] == 9999
    # task/reward and family impersonation are held or blocked; new-account transfer is released
    # (or released-after-hold); the contract allows either branch for these three.
    assert cases["Daily Task Rewards"]["status"] in {"held", "blocked"}
    rohit = [c for c in listed["cases"] if c["payee_name"] == "Rohit Kumar"]
    assert len(rohit) == 2, "seed must contain both Rohit scenarios (impersonation + new account)"
    assert all(c["status"] in {"held", "blocked", "released", "released_after_hold"} for c in rohit)
    assert any(c["status"] == "released" for c in listed["cases"])
    # The held case is the family-impersonation / new-account transfer: a real hold with an expiry.
    held_row = next(c for c in listed["cases"] if c["status"] == "held")
    assert held_row["payee_name"] == "Rohit Kumar" and held_row["amount"] == 15000
    assert held_row["typology"] == "impersonation"
    assert held_row["action"] == "hold"
    assert held_row["hold_expires_at"], "seeded held case must carry hold_expires_at"
    assert held_row["alerts_count"] == 0
    held_full = get_case(client, held_row["case_id"])
    assert held_full["decision"]["action"] == "hold"
    assert held_full["check_id"], "held case must have gone through a check"
    # The ops summary math agrees with the seeded mix.
    summary = ops_summary(client)
    k = summary["kpis"]
    assert k["payments_screened"] == 6
    assert k["held"] == 1 and k["active_holds"] == 1
    assert k["blocked"] == 3 and k["released"] == 2
    assert k["open_cases"] == 4, "open = in_review + held + blocked = 0 + 1 + 3"
    assert k["active_alerts"] == 3, "one simulated alert per blocked case"
    assert k["threats_detected"] == 4, "3 blocked + 1 held"
    assert k["value_screened"] == 91478
    assert k["value_protected"] == 60998, "48000 digital arrest + 9999 KYC + 2999 task/reward"
    assert k["hold_cancel_rate"] == 0.0 and k["false_positive_proxy"] == 0.0
    funnel = {row["stage"]: row["count"] for row in summary["funnel"]}
    assert funnel == {"Screened": 6, "Checked": 5, "Held": 1, "Blocked": 3}
    outcomes = {row["status"]: (row["count"], row["value"]) for row in summary["outcomes"]}
    assert outcomes["blocked"] == (3, 60998.0)
    assert outcomes["held"] == (1, 15000.0)
    assert outcomes["released"] == (2, 15480.0)
    typ = {row["typology"]: (row["count"], row["value"]) for row in summary["typologies"]}
    assert typ == {
        "digital_arrest": (1, 48000.0), "impersonation": (1, 15000.0),
        "kyc_remote_access": (1, 9999.0), "task_reward": (1, 2999.0),
    }
    # Every blocked seeded case recorded a simulated trusted-contact alert.
    for summary in listed["cases"]:
        if summary["status"] == "blocked":
            assert summary["alerts_count"] == 1, summary["payee_name"]
    # Every non-grocery case went through an adaptive check and has a decision; released
    # grocery has neither.
    for summary in listed["cases"]:
        if summary["payee_name"] == "Sharma Kirana Store":
            continue
        full = get_case(client, summary["case_id"])
        assert full["check_id"], summary["payee_name"]
        assert full["decision"]["action"] == summary["action"], summary["payee_name"]
        assert full["decision"]["posterior"] is not None
        assert full["investigation"]["status"] == "complete"
    # Audit chain records the seed and stays valid.
    types = [event["type"] for event in audit_events(client, 500)]
    assert "demo_seeded" in types
    assert client.get("/api/audit?limit=500").json()["chain_valid"] is True


def test_seed_is_deterministic_across_runs(client):
    first = seed(client)
    listed_first = list_cases(client)["cases"]
    second = seed(client)
    listed_second = list_cases(client)["cases"]
    assert first["created"] == second["created"] == 6
    assert len(listed_first) == len(listed_second) == 6
    key = lambda c: (c["payee_name"], c["amount"], c["status"], c["action"], c["typology"])  # noqa: E731
    assert sorted(map(key, listed_first)) == sorted(map(key, listed_second)), "seed must be deterministic"
    # And reseeding does not stack cases: still exactly six.
    assert list_cases(client)["total"] == 6


def test_seed_resets_prior_state_and_isolates_v1_metrics(client):
    # Dirty the state with real traffic: an in-review case, a held case, a brief and extra alerts.
    assess(client, GROCERY)
    held, _flow = held_case(client)
    brief(client, held["case_id"])
    send_alert(client, held["case_id"], message="Please call Kamla.")
    assert list_cases(client)["total"] == 2
    assert client.get("/api/metrics").json()["payments"] == 2

    seed(client)
    listed = list_cases(client)
    assert listed["total"] == 6, "seed resets the demo first, so old cases are gone"
    assert held["case_id"] not in {c["case_id"] for c in listed["cases"]}
    assert client.get("/api/cases/" + held["case_id"]).status_code == 404

    # API_V2: seeded cases are isolated from the legacy v1 metrics counters.
    metrics = client.get("/api/metrics").json()
    for legacy in ("payments", "released", "voice_checks", "held", "blocked"):
        assert metrics[legacy] == 0, "seeding must not bump the v1 counter %r" % legacy
    # ... while the case-derived fields do reflect the seeded portfolio.
    assert metrics["cases"] == 6
    assert metrics["value_screened"] == sum(c["amount"] for c in listed["cases"])
    assert metrics["value_protected"] == sum(
        c["amount"] for c in listed["cases"] if c["status"] in PROTECTED_STATUSES
    )
    assert metrics["active_holds"] == listed["counts"]["held"]
    # The audit log was reset and then populated only by the seeded run.
    assert "demo_seeded" in [event["type"] for event in audit_events(client, 500)]
    assert client.get("/api/audit?limit=500").json()["chain_valid"] is True


def test_demo_reset_clears_cases_briefs_audit_and_counters(client):
    assess(client, GROCERY)
    held, _flow = held_case(client)
    brief(client, held["case_id"])
    send_alert(client, held["case_id"])
    old_case = held["case_id"]
    old_check = held["check_id"]
    assert list_cases(client)["total"] >= 2

    response = client.post("/api/demo/reset")
    assert response.status_code == 200
    assert response.json() == {"status": "reset"}
    listed = list_cases(client)
    assert listed["total"] == 0 and listed["cases"] == []
    assert listed["counts"]["total"] == 0
    assert audit_events(client, 500) == []
    assert client.get("/api/audit?limit=500").json()["chain_valid"] is True
    metrics = client.get("/api/metrics").json()
    for key in ("payments", "released", "voice_checks", "held", "blocked", "cases",
                "value_screened", "value_protected", "active_holds", "active_alerts", "open_cases"):
        assert metrics[key] == 0, (key, metrics[key])
    assert metrics["typologies"] == {}
    # Old case and in-memory check are gone.
    assert client.get("/api/cases/" + old_case).status_code == 404
    assert client.post("/api/checks/" + old_check + "/answer", json={"text": "haan"}).status_code == 404
    assert ops_summary(client)["kpis"]["payments_screened"] == 0
    # The demo is usable again immediately.
    seed(client)
    assert list_cases(client)["total"] == 6


# --------------------------------------------------------------------------- brief
def test_brief_uses_the_deterministic_fallback_offline_and_never_changes_the_decision(client):
    case, _flow = blocked_case(client)
    before = json.loads(json.dumps({k: case[k] for k in ("status", "action", "decision", "signals",
                                                         "resolution", "typology", "hold_expires_at")}))
    outcome_before = case["decision"]["action"]
    response = brief(client, case["case_id"])
    assert response.status_code == 200, response.text
    body = response.json()
    assert {"brief", "case"} <= set(body)
    generated = body["brief"]
    assert generated["source"] == "deterministic", "offline mode must never claim an LLM brief"
    assert generated["model"] == "kavach-template-v2"
    assert generated["generated_at"]
    assert isinstance(generated["text"], str) and len(generated["text"]) > 80
    for heading in ("SITUATION", "WHY", "NEXT BEST ACTION"):
        assert heading in generated["text"], heading
    sections = generated["sections"]
    for key in ("situation", "why", "next_best_action"):
        assert key in sections, key
    assert isinstance(sections["why"], list) and sections["why"]
    assert all(isinstance(item, str) and item.strip() for item in sections["why"])
    assert "₹48,000" in generated["text"], "the brief must use the real case amount"
    assert "Safe Custody Account" in generated["text"]
    assert "blocked" in generated["text"].lower()

    # The generated brief is persisted on the case and linked in the timeline/audit.
    after = body["case"]
    assert after["brief"]["text"] == generated["text"]
    assert after["brief"]["source"] == "deterministic"
    assert "case_brief_generated" in [event["event"] for event in after["timeline"]]
    assert "case_brief_generated" in [event["type"] for event in audit_events(client, 500)]
    assert after["evidence"]["chain_valid"] is True
    # Never changes the decision.
    for key, value in before.items():
        assert after[key] == value, "brief generation changed case field %r" % key
    assert after["decision"]["action"] == outcome_before == "block_and_alert"
    assert after["status"] == "blocked"


def test_brief_can_be_refreshed_and_works_on_a_held_case(client):
    case, _flow = held_case(client)
    first = brief(client, case["case_id"])
    assert first.status_code == 200, first.text
    first_body = first.json()
    assert first_body["brief"]["source"] == "deterministic"
    assert "hold" in first_body["brief"]["text"].lower()
    second = brief(client, case["case_id"])
    assert second.status_code == 200, second.text
    second_body = second.json()
    assert second_body["brief"]["source"] == "deterministic"
    assert second_body["case"]["brief"]["text"] == second_body["brief"]["text"]
    assert second_body["case"]["status"] == "held"
    assert second_body["case"]["decision"] == first_body["case"]["decision"]
    briefs = [e for e in audit_events(client, 500) if e["type"] == "case_brief_generated"]
    assert len(briefs) == 2, "each generation appends an audit event"
    # Unknown case stays a 404.
    unknown = client.post("/api/cases/case_nope/brief", json={})
    assert unknown.status_code == 404
    assert unknown.json()["detail"] == "unknown case_id"


# --------------------------------------------------------------------------- copilot
def test_copilot_offline_exposure_answer_is_grounded_in_the_portfolio(client):
    seed(client)
    listed = list_cases(client)
    cases = listed["cases"]
    kpis = ops_summary(client)["kpis"]
    active = [c for c in cases if c["status"] in ("held", "in_review", "blocked")]
    held = [c for c in cases if c["status"] == "held"]
    exposure = sum(c["amount"] for c in active)
    held_value = sum(c["amount"] for c in held)

    response = copilot(client, "What is our biggest exposure right now?")
    assert response.status_code == 200, response.text
    body = response.json()
    for key in ("answer", "source", "model", "latency_ms", "evidence", "suggested_questions"):
        assert key in body, key
    assert body["source"] == "deterministic", "offline copilot must use the deterministic fallback"
    assert body["model"] == "kavach-copilot-template"
    assert isinstance(body["latency_ms"], (int, float)) and body["latency_ms"] >= 0
    assert isinstance(body["answer"], str) and body["answer"].strip()
    assert body["answer"].startswith("Open exposure is " + plain_rupees(exposure)), body["answer"]
    assert ("%d active case" % len(active)) in body["answer"]
    assert ("%d payment%s worth %s on hold" % (len(held), "" if len(held) == 1 else "s", plain_rupees(held_value))) in body["answer"]
    assert isinstance(body["evidence"], list) and body["evidence"]
    assert all(isinstance(item, str) and item.strip() for item in body["evidence"])
    assert plain_rupees(exposure) in body["evidence"][0]
    assert ("%d active cases" % len(active)) in body["evidence"][0]
    assert isinstance(body["suggested_questions"], list) and len(body["suggested_questions"]) >= 3
    assert all(isinstance(q, str) and q.strip() for q in body["suggested_questions"])


def test_copilot_hold_and_value_questions_match_the_ops_summary(client):
    seed(client)
    listed = list_cases(client)
    cases = listed["cases"]
    kpis = ops_summary(client)["kpis"]
    held = [c for c in cases if c["status"] == "held"]

    # "Which cases are on hold?"
    body = copilot(client, "Which cases are on hold?").json()
    assert body["source"] == "deterministic"
    if held:
        assert str(len(held)) in body["answer"]
        assert plain_rupees(sum(c["amount"] for c in held)) in body["answer"]
        assert any(c["case_id"] in body["answer"] for c in held)
    else:
        assert "no cases currently on hold" in body["answer"].lower()
    assert body["evidence"]

    # "How much value have we protected?" must use the same number as the ops KPI.
    body = copilot(client, "How much value have we protected?").json()
    assert body["source"] == "deterministic"
    assert plain_rupees(kpis["value_protected"]) in body["answer"]
    assert plain_rupees(kpis["value_screened"]) in body["answer"]
    assert str(kpis["payments_screened"]) in body["answer"]
    assert any(plain_rupees(kpis["value_protected"]) in item for item in body["evidence"])

    # "What typology is most common?" must name the leading typology from the summary.
    typologies = ops_summary(client)["typologies"]
    body = copilot(client, "What typology is most common?").json()
    assert body["source"] == "deterministic"
    if typologies:
        top = typologies[0]
        assert top["label"] in body["answer"] or top["typology"] in body["answer"]
        assert str(top["count"]) in body["answer"]
    else:
        assert "no typology" in body["answer"].lower()
    assert body["evidence"]


def test_copilot_uses_the_selected_case_context(client):
    case, _flow = blocked_case(client)
    body = copilot(client, "Why was this case blocked?", case_id=case["case_id"]).json()
    assert body["source"] == "deterministic"
    assert body["answer"].startswith(case["payee_name"]) and case["case_id"] in body["answer"], body["answer"]
    assert "blocked" in body["answer"]
    assert "₹48,000" in body["answer"]
    assert "Next action:" in body["answer"]
    assert body["evidence"]
    assert body["evidence"][0].startswith("Case " + case["case_id"]), body["evidence"]
    assert "blocked" in body["evidence"][0]
    assert any("Policy:" in item for item in body["evidence"])
    # Without case_id the same question is answered from the portfolio, not from a case.
    portfolio = copilot(client, "Why was this case blocked?").json()
    assert portfolio["source"] == "deterministic"
    assert case["case_id"] not in portfolio["answer"]
    # Naming the payee is enough to get that payee's case and the reasons.
    named = copilot(client, f"Why was {case['payee_name']} flagged?").json()
    assert case["case_id"] in named["answer"] and "Main reasons:" in named["answer"]


def test_copilot_validates_the_question_and_case_id(client):
    assert copilot(client, "").status_code == 422
    assert client.post("/api/copilot/ask", json={}).status_code == 422
    assert copilot(client, "x" * 601).status_code == 422
    unknown = copilot(client, "Why was this blocked?", case_id="case_does_not_exist")
    assert unknown.status_code == 404
    assert unknown.json()["detail"] == "unknown case_id"
    missing_case = client.post("/api/copilot/ask", json={"question": "Why?", "case_id": "case_does_not_exist"})
    assert missing_case.status_code == 404
    # A valid question with case_id omitted or null works.
    ok = client.post("/api/copilot/ask", json={"question": "How much value have we protected?", "case_id": None})
    assert ok.status_code == 200, ok.text
    assert ok.json()["source"] == "deterministic"


# --------------------------------------------------------------------------- audit export
def test_audit_export_shape_limit_and_chain(client):
    run_check(client, DIGITAL_ARREST, ANSWER_SCRIPT)
    export = audit_export(client)
    for key in ("exported_at", "chain_valid", "event_count", "events", "redacted"):
        assert key in export, key
    assert export["chain_valid"] is True
    assert export["redacted"] is False
    assert datetime.fromisoformat(export["exported_at"].replace("Z", "+00:00"))
    events = export["events"]
    assert events, "a check must produce audit events"
    assert export["event_count"] == len(events)
    seqs = [event["seq"] for event in events]
    assert seqs == sorted(seqs, reverse=True), "export is newest-first like /api/audit"
    for event in events:
        assert {"seq", "ts", "type", "summary", "data", "hash", "prev_hash"} <= set(event)
        assert len(event["hash"]) == 64
    types = {event["type"] for event in events}
    assert {"payment_assessed", "check_started", "decision", "trusted_contact_alerted", "case_updated"} <= types
    # limit is honoured and validated.
    limited = audit_export(client, limit=2)
    assert len(limited["events"]) == 2 and limited["event_count"] == 2
    assert limited["events"][0]["seq"] == events[0]["seq"]
    assert client.get("/api/audit/export", params={"limit": 0}).status_code == 422
    assert client.get("/api/audit/export", params={"limit": 501}).status_code == 422
    # Exporting is read-only: the stored chain stays valid.
    assert client.get("/api/audit?limit=500").json()["chain_valid"] is True


def test_audit_export_redaction_masks_vpas_and_keeps_the_chain_valid(client):
    run_check(client, DIGITAL_ARREST, ANSWER_SCRIPT)
    raw = audit_export(client)
    raw_text = json.dumps(raw, ensure_ascii=False)
    assert "rbi.safe.acct9@okaxis" in raw_text, "the unredacted export must contain the payee VPA"
    assert raw["chain_valid"] is True and raw["redacted"] is False

    redacted = audit_export(client, redact=True)
    assert redacted["redacted"] is True
    assert redacted["chain_valid"] is True, "chain_valid is computed on the intact pre-redaction chain"
    assert redacted["event_count"] == raw["event_count"]
    assert [e["seq"] for e in redacted["events"]] == [e["seq"] for e in raw["events"]]
    assert [e["type"] for e in redacted["events"]] == [e["type"] for e in raw["events"]]
    redacted_text = json.dumps(redacted, ensure_ascii=False)
    assert "rbi.safe.acct9@okaxis" not in redacted_text, "redaction must remove the raw VPA from every event field"
    assert "rbi***@okaxis" in redacted_text, "redaction is format-preserving: rbi***@okaxis"
    assert "48,000" in redacted_text, "non-sensitive amounts stay readable for evidence handling"
    # The underlying audit log is untouched by the redacted export.
    audit = client.get("/api/audit?limit=500").json()
    assert audit["chain_valid"] is True
    assert "rbi.safe.acct9@okaxis" in json.dumps(audit, ensure_ascii=False)
    # redact=0 explicitly returns raw events; bad values are rejected.
    plain = audit_export(client, redact=False)
    assert plain["redacted"] is False
    assert "rbi.safe.acct9@okaxis" in json.dumps(plain, ensure_ascii=False)
    assert client.get("/api/audit/export", params={"redact": 2}).status_code == 422


def test_privacy_helpers_mask_vpa_phone_card_and_pan():
    from kavach import privacy

    assert privacy.mask_vpa("rbi.safe.acct9@okaxis") == "rbi***@okaxis"
    assert privacy.mask_vpa("ab@okaxis") == "a***@okaxis"
    assert privacy.mask_vpa("verylonglocalpart@ybl") == "ver***@ybl"
    assert privacy.mask_vpa("no vpa here") == "no vpa here"
    masked_phone = privacy.mask_phone("Call +91-9876543210 or 9876543210 now")
    assert "9876543210" not in masked_phone
    assert masked_phone.count("3210") == 2
    text = privacy.redact_text("Pay rbi.safe.acct9@okaxis on 9876543210, card 4111 1111 1111 1111, PAN ABCDE1234F")
    assert "rbi.safe.acct9@okaxis" not in text
    assert "9876543210" not in text
    assert "4111 1111 1111 1111" not in text
    assert "ABCDE1234F" not in text
    assert "rbi***@okaxis" in text
    assert "1111" in text and "1234" in text, "last digits stay visible for operator matching"
    # Deep redaction walks nested lists/dicts and leaves numbers/booleans untouched.
    payload = {"a": [{"note": "call 9876543210", "amount": 48000, "ok": True}], "vpa": "x.y.z@okaxis"}
    out = privacy.redact_obj(payload)
    assert out["a"][0]["amount"] == 48000 and out["a"][0]["ok"] is True
    assert "9876543210" not in json.dumps(out)
    assert "x.y.z@okaxis" not in json.dumps(out)
    assert out["vpa"] == "x***@okaxis"
