"""Trust Graph API + engine tests.

Contract: docs/TRUST_GRAPH.md. Everything is offline and deterministic.
"""
from __future__ import annotations

from kavach import graph
from test_v2_support import DIGITAL_ARREST, GROCERY, assess, run_check, ANSWER_SCRIPT

NODE_TYPES = {"customer", "payee", "device", "cohort"}
EDGE_TYPES = {"payment", "shared_device"}


def test_full_graph_shape_and_determinism(client):
    a = client.get("/api/graph")
    assert a.status_code == 200
    body = a.json()
    for key in ("version", "synthetic", "generated_at", "layout_seed", "stats", "nodes", "edges", "rings", "insights"):
        assert key in body, key
    assert body["synthetic"] is True
    stats = body["stats"]
    assert stats["nodes"] == len(body["nodes"])
    assert stats["edges"] == len(body["edges"])
    assert stats["rings"] == 3
    assert stats["payees"] == len([n for n in body["nodes"] if n["type"] == "payee"])
    assert stats["devices"] == 6
    assert stats["reported_payees"] >= 5
    # Every node and edge id is unique
    ids = [n["id"] for n in body["nodes"]]
    assert len(ids) == len(set(ids))
    eids = [e["id"] for e in body["edges"]]
    assert len(eids) == len(set(eids))
    # Every edge points at a node in the payload
    for e in body["edges"]:
        assert e["source"] in ids and e["target"] in ids, e
        assert e["type"] in EDGE_TYPES
    for n in body["nodes"]:
        assert n["type"] in NODE_TYPES
    # Deterministic content across calls (stable ordering and values; timestamp may move)
    b = client.get("/api/graph").json()
    assert [(n["id"], n["type"]) for n in a.json()["nodes"]] == [(n["id"], n["type"]) for n in b["nodes"]]
    assert [e["id"] for e in a.json()["edges"]] == [e["id"] for e in b["edges"]]
    assert a.json()["stats"] == b["stats"]


def test_rings_are_derived_from_the_shared_device_network(client):
    body = client.get("/api/graph").json()
    rings = {r["id"]: r for r in body["rings"]}
    assert set(rings) == {"ring-1", "ring-2", "ring-3"}
    for r in rings.values():
        assert r["accounts"] == len(r["member_vpas"])
        assert r["member_ids"] == ["payee:" + v for v in r["member_vpas"]]
        assert r["anchor_id"] in r["member_ids"]
        assert r["risk"] >= 0.5, "validated rings carry a risk floor"
        assert 0.5 <= r["risk"] <= 0.99
        assert r["value_at_risk"] > 0
        assert r["evidence"]
    assert rings["ring-1"]["risk_label"] in ("Critical", "High")
    # The unreported shell belongs to ring 3 and is flagged by the graph, not by reports
    army = next(n for n in body["nodes"] if n["id"] == "payee:army.buyer.id@okhdfc")
    assert army["fraud_reports"] == 0 and army["ring_id"] == "ring-3"
    assert body["stats"]["unreported_in_rings"] >= 1
    # Every ring is inside one shared-device connected component (engine self-check)
    for r in rings.values():
        members = set(r["member_vpas"])
        assert any(members <= set(c["members"]) for c in graph.COMPONENTS)


def test_ring_payers_exclude_the_cashout_pointer(client):
    rings = {r["id"]: r for r in client.get("/api/graph").json()["rings"]}
    # ring-1: 31 + 57 + 22 + 19 = 129 (cash-out point's 210 payers are not counted as victims)
    assert rings["ring-1"]["payers_24h"] == 129
    assert rings["ring-2"]["payers_24h"] == 249  # 140 + 48 + 61
    assert rings["ring-3"]["payers_24h"] == 21   # 12 + 9


def test_graph_insights_are_present_and_grounded(client):
    insights = client.get("/api/graph").json()["insights"]
    assert len(insights) >= 3
    titles = " ".join(i["title"] for i in insights)
    assert "Largest ring" in titles
    assert "Shared handsets" in titles
    for i in insights:
        assert i["text"] and i["tone"] in ("risk", "warn", "info", "ok")


def test_neighbourhood_for_a_ring_hub(client):
    r = client.get("/api/graph/neighbourhood", params={"vpa": "rbi.safe.acct9@okaxis"})
    assert r.status_code == 200
    body = r.json()
    assert body["focus_id"] == "payee:rbi.safe.acct9@okaxis"
    assert body["ring"]["id"] == "ring-1"
    ids = {n["id"] for n in body["nodes"]}
    # ring members, devices, victim customers and the aggregated cohort are in the view
    for expected in ("payee:kyc.update.help@ybl", "payee:safe.custody.collect@okhdfc",
                     "payee:verify.refund.desk@ybl", "payee:cashout.kiranashop@okaxis",
                     "device:dev-d8841", "customer:u_kamla", "cohort:cohort-ring-1"):
        assert expected in ids, expected
    # money leaving the ring pulls the next payee into the view (cross-ring cash-out)
    assert "payee:quick.cash.point@ybl" in ids
    assert body["evidence"] and any("fraud report" in e for e in body["evidence"])
    assert "Digital-arrest" in body["narrative"]
    # edges only reference nodes that are present
    for e in body["edges"]:
        assert e["source"] in ids and e["target"] in ids


def test_neighbourhood_evidence_path_finds_the_unreported_shell(client):
    r = client.get("/api/graph/neighbourhood", params={"vpa": "army.buyer.id@okhdfc"})
    assert r.status_code == 200
    body = r.json()
    assert body["ring"]["id"] == "ring-3"
    assert body["paths"], "a hop to a reported account must be found"
    p = body["paths"][0]
    assert p["to"] == "olx.buyer.army@paytm"
    assert p["hops"] == 1
    assert p["nodes"] == ["payee:army.buyer.id@okhdfc", "device:dev-d6630", "payee:olx.buyer.army@paytm"]
    assert "path_node_ids" in body and "payee:olx.buyer.army@paytm" in body["path_node_ids"]
    assert "path_edge_ids" in body


def test_neighbourhood_for_legit_payee_has_no_ring_and_no_path(client):
    r = client.get("/api/graph/neighbourhood", params={"vpa": "sharmakirana@ptys"})
    assert r.status_code == 200
    body = r.json()
    assert body["ring"] is None
    assert body["paths"] == []
    assert "no shared-handset link" in body["narrative"]


def test_neighbourhood_unknown_payee_is_404(client):
    r = client.get("/api/graph/neighbourhood", params={"vpa": "nobody.here@nowhere"})
    assert r.status_code == 404


def test_case_graph_404_for_unknown_case(client):
    assert client.get("/api/graph/case/case_does_not_exist").status_code == 404


def test_case_graph_for_a_real_case(client):
    p = assess(client, DIGITAL_ARREST)
    assert "case_id" in p
    case_id = p["case_id"]
    r = client.get("/api/graph/case/" + case_id)
    assert r.status_code == 200
    body = r.json()
    assert body["case_id"] == case_id
    assert body["focus_vpa"] == "rbi.safe.acct9@okaxis"
    assert body["ring"]["id"] == "ring-1"
    assert body["case"]["case_id"] == case_id
    assert body["nodes"] and body["edges"]


def test_case_graph_for_legit_payment_returns_safe_view(client):
    p = assess(client, GROCERY)
    r = client.get("/api/graph/case/" + p["case_id"])
    assert r.status_code == 200
    body = r.json()
    assert body["ring"] is None
    assert body["focus_vpa"] == "sharmakirana@ptys"


def test_case_graph_for_unknown_vpa_never_breaks(client):
    from kavach import graph as g

    body = g.case_neighbourhood({"case_id": "case_x", "payee_vpa": "brand.new@vpa", "payee_name": "Brand New",
                                 "amount": 100, "status": "in_review", "risk": {"score": 0.5}})
    assert body["focus_vpa"] == "brand.new@vpa"
    assert body["ring"] is None
    assert body["nodes"] == [] and body["edges"] == []


def test_trust_enrichment_carries_network_block(client):
    p = assess(client, DIGITAL_ARREST)
    trust = p["trust"]
    net = trust["graph"]["network"]
    assert net["ring_id"] == "ring-1"
    assert net["ring_name"].startswith("Digital-arrest")
    assert net["shared_devices"] == ["dev-d8841"]
    assert "safe.custody.collect@okhdfc" in net["linked_accounts"]
    assert net["evidence"]
    # the original fields are untouched for backward compatibility
    assert "mule_score" in trust["graph"] and isinstance(trust["graph"]["signals"], list)


def test_trust_enrichment_for_legit_payee_is_safe(client):
    p = assess(client, GROCERY)
    net = p["trust"]["graph"]["network"]
    assert net["ring_id"] is None
    assert net["shared_devices"] == []
    assert net["hops_to_reported"] is None


def test_graph_payees_are_scored_by_the_real_pipeline(client):
    """A shell account surfaced only in the graph can be pasted into the customer check."""
    payload = {
        "user_id": "u_kamla", "payee_vpa": "safe.custody.collect@okhdfc", "payee_name": "Custody Collection A/C",
        "amount": 25000, "note": "verification", "lang": "en",
        "context": {"on_call": True, "screen_share": False, "call_duration_s": 1200},
    }
    r = client.post("/api/payments/assess", json=payload)
    assert r.status_code == 200
    body = r.json()
    assert body["risk_score"] >= 0.35, "a ring shell must not score as low risk"
    assert body["trust"]["graph"]["network"]["ring_id"] == "ring-1"


def test_health_advertises_trust_graph(client):
    assert client.get("/api/health").json()["features"]["trust_graph"] is True


def test_money_at_risk_counts_each_rupee_once():
    """A transfer between two rings is victim money already counted when it first came in."""
    members = {"payee:" + v for r in graph.RINGS for v in r["members"]}
    paid_in = sum(float(d.get("amount", 0)) for u, v, d in graph.GRAPH.in_edges(data=True)
                  if d.get("kind") == "payment" and v in members and u not in members)
    total = sum(graph._ring_meta(r)["value_at_risk"] for r in graph.RINGS)
    assert total <= paid_in + 0.01


def test_ring_evidence_quotes_the_real_report_count():
    import re
    for r in graph.RINGS:
        m = graph._ring_meta(r)
        for line in m["evidence"]:
            for n in re.findall(r"(\d+) fraud reports", line):
                assert int(n) == m["fraud_reports"], r["id"]
