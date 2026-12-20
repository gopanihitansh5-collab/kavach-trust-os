"""Async / batch additions: POST /api/payments/assess/batch and GET /api/ops/dashboard.

Both routes run in-process under the offline test configuration pinned by
tests/conftest.py: no network, no live providers.  The batch route is pure
what-if scoring (no cases, audit events, payments or metrics); the dashboard
is a side-effect-free parallel aggregate.
"""
from __future__ import annotations

import pytest

from kavach import graph, patterns
from kavach.api import METRICS, PAYMENTS
from kavach.audit import audit
from kavach.cases import case_store
from kavach.config import settings

GROCERY = {
    "user_id": "u_kamla",
    "payee_vpa": "sharmakirana@ptys",
    "payee_name": "Sharma Kirana Store",
    "amount": 480,
    "note": "groceries",
    "context": {"on_call": False, "screen_share": False, "call_duration_s": 0},
}

DIGITAL_ARREST = {
    "user_id": "u_kamla",
    "payee_vpa": "rbi.safe.acct9@okaxis",
    "payee_name": "Safe Custody Account",
    "amount": 48000,
    "note": "verification",
    "context": {"on_call": True, "screen_share": False, "call_duration_s": 2400},
}

UNKNOWN = {
    "user_id": "u_kamla",
    "payee_vpa": "someone.new@okaxis",
    "payee_name": "Unknown Person",
    "amount": 2500,
    "note": "",
    "context": {"on_call": False, "screen_share": False, "call_duration_s": 0},
}

RESULT_KEYS = {
    "payee_vpa", "payee_name", "amount", "risk_score", "band", "action",
    "reasons", "model", "latency_ms",
}

DASHBOARD_KEYS = {
    "generated_at", "summary", "cases", "graph", "playbooks", "health", "audit",
}

AUDIT_KEYS = {"seq", "ts", "type", "summary", "data", "hash", "prev_hash"}


# --------------------------------------------------------------------------- batch
def test_batch_scores_three_payments_and_flags_digital(client):
    assert len(audit) == 0 and case_store.counts()["total"] == 0

    response = client.post(
        "/api/payments/assess/batch",
        json={"payments": [GROCERY, DIGITAL_ARREST, UNKNOWN], "lang": "en"},
    )
    assert response.status_code == 200, response.text
    body = response.json()

    assert set(body) == {"count", "results", "total_amount", "flagged", "elapsed_ms"}
    assert body["count"] == 3
    assert len(body["results"]) == 3

    # Order follows the request order even though scoring ran concurrently.
    assert [r["payee_vpa"] for r in body["results"]] == [
        GROCERY["payee_vpa"], DIGITAL_ARREST["payee_vpa"], UNKNOWN["payee_vpa"],
    ]
    for result in body["results"]:
        assert RESULT_KEYS <= set(result)
        assert "payment_id" not in result and "case_id" not in result
        assert result["action"] in {"release", "voice_check"}
        assert result["model"] == "kavach-risk-lr-v1"
        assert 0.0 <= float(result["risk_score"]) <= 1.0
        assert isinstance(result["reasons"], list)
        assert isinstance(result["latency_ms"], (int, float)) and result["latency_ms"] >= 0

    grocery, digital, unknown = body["results"]
    assert grocery["action"] == "release"
    assert grocery["risk_score"] < settings.voice_check_threshold
    assert grocery["payee_name"] == "Sharma Kirana Store"

    assert digital["action"] == "voice_check", "digital-arrest batch item must be flagged"
    assert digital["risk_score"] >= settings.voice_check_threshold
    assert digital["band"] in {"high", "critical"}
    assert digital["reasons"], "flagged items must carry explainable reasons"

    assert unknown["payee_name"] == "Unknown Person"
    assert unknown["action"] in {"release", "voice_check"}

    assert body["flagged"] == sum(1 for r in body["results"] if r["action"] != "release")
    assert body["flagged"] >= 1
    assert body["total_amount"] == pytest.approx(480 + 48000 + 2500)
    assert isinstance(body["elapsed_ms"], (int, float)) and body["elapsed_ms"] >= 0

    # Pure what-if: no case, audit event, stored payment or metric is created.
    assert len(audit) == 0, "batch must not append audit events"
    assert audit.events(50) == []
    assert case_store.counts()["total"] == 0, "batch must not create cases"
    assert PAYMENTS == {}
    assert METRICS["payments"] == 0 and METRICS["released"] == 0 and METRICS["voice_checks"] == 0

    dashboard = client.get("/api/ops/dashboard")
    assert dashboard.status_code == 200, dashboard.text
    dash = dashboard.json()
    assert dash["summary"]["kpis"]["payments_screened"] == 0
    assert dash["audit"]["events"] == []


def test_batch_accepts_twenty_and_rejects_twenty_one(client):
    twenty = [
        dict(GROCERY, payee_vpa="payee%02d@okaxis" % i, payee_name="Payee %d" % i, amount=100 + i)
        for i in range(20)
    ]
    ok = client.post("/api/payments/assess/batch", json={"payments": twenty})
    assert ok.status_code == 200, ok.text
    body = ok.json()
    assert body["count"] == 20
    assert len(body["results"]) == 20
    assert [r["payee_vpa"] for r in body["results"]] == [p["payee_vpa"] for p in twenty]
    assert body["total_amount"] == pytest.approx(sum(100 + i for i in range(20)))

    too_many = client.post(
        "/api/payments/assess/batch",
        json={"payments": twenty + [dict(GROCERY, payee_vpa="payee20@okaxis", amount=120)]},
    )
    assert too_many.status_code == 422, too_many.text
    assert len(audit) == 0 and case_store.counts()["total"] == 0


def test_batch_rejects_empty_and_invalid_bodies(client):
    cases = [
        {"payments": []},
        {},
        {"payments": None},
        {"payments": "not-a-list"},
        {"payments": [{"payee_vpa": "x", "amount": 10}]},                 # payee_vpa shorter than 3 chars -> invalid
        {"payments": [{"payee_vpa": "someone@okaxis", "amount": 0}]},     # amount must be > 0
        {"payments": [{"payee_vpa": "someone@okaxis", "amount": 10, "context": {"on_call": "maybe"}}]},
    ]
    for payload in cases:
        response = client.post("/api/payments/assess/batch", json=payload)
        assert response.status_code == 422, (payload, response.status_code, response.text)

    # Invalid batches must not leak side effects either.
    assert len(audit) == 0
    assert case_store.counts()["total"] == 0
    assert PAYMENTS == {}


def test_batch_lang_override_is_accepted(client):
    response = client.post(
        "/api/payments/assess/batch",
        json={"payments": [dict(GROCERY, lang="en")], "lang": "hi"},
    )
    assert response.status_code == 200, response.text
    assert response.json()["count"] == 1


# --------------------------------------------------------------------------- dashboard
def test_ops_dashboard_returns_aggregated_payload(client):
    # Four single assessments -> four cases and eight audit events (2 per assess).
    for payload in (GROCERY, GROCERY, DIGITAL_ARREST, DIGITAL_ARREST):
        assessed = client.post("/api/payments/assess", json=payload)
        assert assessed.status_code == 200, assessed.text
    assert len(audit) == 8
    assert case_store.counts()["total"] == 4

    response = client.get("/api/ops/dashboard")
    assert response.status_code == 200, response.text
    body = response.json()

    assert DASHBOARD_KEYS <= set(body)
    assert body["generated_at"].endswith("Z")
    assert body["chain_valid"] is True
    assert body["audit"]["chain_valid"] is True

    # Audit: newest six events, newest first, same rows as /api/audit (limit=6).
    audit_events = body["audit"]["events"]
    assert len(audit_events) == 6 and body["audit"]["count"] == 6
    assert [e["seq"] for e in audit_events] == [e["seq"] for e in audit.events(6)]
    assert [e["seq"] for e in audit_events] == sorted((e["seq"] for e in audit_events), reverse=True)
    for event in audit_events:
        assert AUDIT_KEYS <= set(event)
    assert len(audit) == 8, "dashboard read must not append audit events"

    # Summary: same shape as /api/ops/summary.
    summary = body["summary"]
    assert {"generated_at", "kpis", "funnel", "typologies", "outcomes", "provider", "policy"} <= set(summary)
    kpis = summary["kpis"]
    assert kpis["payments_screened"] == 4
    assert kpis["value_screened"] == pytest.approx(480 + 480 + 48000 + 48000)
    # Newly assessed cases are voice_check / in_review, so no hold/block threat yet;
    # the outcomes and funnel must still account for all four cases.
    assert sum(int(row["count"]) for row in summary["outcomes"]) == 4
    assert summary["funnel"][0] == {"stage": "Screened", "count": 4}

    # Cases: at most 8 summaries, newest first, modest fields.
    dash_cases = body["cases"]
    assert isinstance(dash_cases, list) and len(dash_cases) == 4
    assert len(dash_cases) <= 8
    for case in dash_cases:
        assert {"case_id", "payment_id", "payee_vpa", "payee_name", "amount",
                "risk_score", "band", "action", "status", "typology"} <= set(case)

    # Graph: counts derived from kavach.graph, plus the top three rings by risk.
    full = graph.full_graph()
    stats = full["stats"]
    g = body["graph"]
    assert g["nodes"] == stats["nodes"]
    assert g["edges"] == stats["edges"]
    assert g["rings"] == stats["rings"]
    assert g["nodes"] > 0 and g["edges"] > 0
    assert g["rings"] >= 1
    assert 1 <= len(g["top_rings"]) == min(3, g["rings"])
    risks = [float(r["risk"]) for r in g["top_rings"]]
    assert risks == sorted(risks, reverse=True)
    for ring in g["top_rings"]:
        assert {"id", "name", "typology", "typology_label", "risk", "risk_label",
                "accounts", "reported_accounts", "value_at_risk"} <= set(ring)

    # Playbooks: safe public view.
    assert body["playbooks"]["version"] == "1.0"
    playbook_list = body["playbooks"]["playbooks"]
    assert isinstance(playbook_list, list) and len(playbook_list) == len(patterns.public_playbooks())
    assert len(playbook_list) >= 1
    for playbook in playbook_list:
        assert {"id", "name", "severity", "description", "advice"} <= set(playbook)

    # Health: offline status plus provider info.
    health = body["health"]
    assert health["status"] == "ok"
    assert health["offline"] is True
    assert health["llm"]["mode"] == "offline"
    assert "providers" in health and "mode" in health["providers"]
    assert "features" in health and health["case_store"]["cases"] == 4


def test_ops_dashboard_works_on_empty_state(client):
    response = client.get("/api/ops/dashboard")
    assert response.status_code == 200, response.text
    body = response.json()

    assert DASHBOARD_KEYS <= set(body)
    assert body["chain_valid"] is True
    assert body["audit"]["events"] == []
    assert body["audit"]["count"] == 0
    assert body["cases"] == []
    assert body["summary"]["kpis"]["payments_screened"] == 0
    assert body["summary"]["kpis"]["value_screened"] == 0
    assert body["graph"]["rings"] >= 1
    assert len(body["graph"]["top_rings"]) >= 1
    assert len(body["playbooks"]["playbooks"]) >= 1
    assert body["health"]["status"] == "ok"
