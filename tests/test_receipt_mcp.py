"""Decision receipts and the agent-facing MCP server."""
from __future__ import annotations

import copy
import json

import pytest

from kavach import mcp_server, receipt

SCAM = {"payee_vpa": "rbi.safe.acct9@okaxis", "payee_name": "Safe Custody Account", "amount": 48000, "on_call": True}


@pytest.fixture
def agent(client, monkeypatch):
    def http(method, path, body=None):
        r = client.request(method, path, json=body)
        if r.status_code >= 400:
            raise RuntimeError(f"Kavach answered {r.status_code}. Do not pay until the check succeeds.")
        return r.json()
    monkeypatch.setattr(mcp_server, "_http", http)

    def call(name, args):
        return mcp_server.handle({"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": {"name": name, "arguments": args}})["result"]
    return call


def _decided(client):
    p = client.post("/api/payments/assess", json={**{k: SCAM[k] for k in ("payee_vpa", "payee_name", "amount")}, "context": {"on_call": True}}).json()
    chk = client.post("/api/checks/start", json={"payment_id": p["payment_id"]}).json()["check_id"]
    for text in ("police officer on the call, hurry", "he said do not tell anyone", "yes", "yes"):
        if client.post(f"/api/checks/{chk}/answer", json={"text": text}).json().get("done"):
            break
    return p["case_id"]


def test_receipt_verifies_and_detects_edits(client, tmp_path):
    case_id = _decided(client)
    r = client.get(f"/api/cases/{case_id}/receipt").json()
    assert r["decision"]["action"] == "block_and_alert" and receipt.verify(r) == []
    assert receipt.verify(json.loads(json.dumps(r, ensure_ascii=False))) == []
    edited = copy.deepcopy(r)
    edited["events"][0]["summary"] = "nothing happened"
    assert "was changed" in receipt.verify(edited)[0]
    lied = copy.deepcopy(r)
    lied["decision"]["action"] = "release"
    assert receipt.verify(lied) == ["the stated decision is not the one in the audit trail"]
    assert client.get("/api/cases/nope/receipt").status_code == 404


def test_agent_is_told_not_to_pay_a_scam(agent):
    out = agent("check_payment", SCAM)["structuredContent"]
    assert out["allowed"] is False and out["reasons"] and "Do not pay" in out["next_step"]
    assert agent("get_case", {"case_id": out["case_id"]})["structuredContent"]["status"] == "in_review"
    assert agent("get_receipt", {"case_id": out["case_id"]})["structuredContent"]["verified"] is True


def test_agent_may_pay_a_known_shop(agent):
    out = agent("check_payment", {"payee_vpa": "sharmakirana@ptys", "payee_name": "Sharma Kirana Store", "amount": 480})["structuredContent"]
    assert out["allowed"] is True


def test_an_unreachable_check_reads_as_do_not_pay(monkeypatch):
    monkeypatch.setattr(mcp_server, "API", "http://127.0.0.1:9")
    r = mcp_server.handle({"id": 1, "method": "tools/call", "params": {"name": "check_payment", "arguments": SCAM}})
    assert r["result"]["isError"] is True and "Do not pay" in r["result"]["content"][0]["text"]


def test_protocol_and_no_override_tools():
    assert mcp_server.handle({"id": 0, "method": "initialize"})["result"]["capabilities"] == {"tools": {}}
    assert mcp_server.handle({"method": "notifications/initialized"}) is None
    assert mcp_server.handle({"id": 1, "method": "nope"})["error"]["code"] == -32601
    assert {t["name"] for t in mcp_server.handle({"id": 2, "method": "tools/list"})["result"]["tools"]} == {"check_payment", "get_case", "get_receipt"}
