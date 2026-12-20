"""The same stores on PostgreSQL.  Opt in with KAVACH_TEST_DATABASE_URL (any Neon branch works).

Everything happens in a randomly named schema that is dropped afterwards.
"""
from __future__ import annotations

import os
import uuid
from concurrent.futures import ThreadPoolExecutor
from dataclasses import replace

import pytest

from kavach import db
from kavach.audit import AuditLog
from kavach.cases import CaseStore
from kavach.state import StateStore

URL = os.getenv("KAVACH_TEST_DATABASE_URL", "")


def test_dialect_translation():
    assert db.translate("SELECT * FROM cases WHERE case_id = ?") == "SELECT * FROM kavach.cases WHERE case_id = %s"
    assert "advisory" in db.translate("BEGIN IMMEDIATE")
    assert "BIGSERIAL" in db.translate("CREATE TABLE IF NOT EXISTS events (seq INTEGER PRIMARY KEY AUTOINCREMENT)")


@pytest.mark.skipif(not URL, reason="set KAVACH_TEST_DATABASE_URL to run against PostgreSQL")
def test_stores_on_postgres(monkeypatch, tmp_path):
    schema = "kavach_test_" + uuid.uuid4().hex[:8]
    db.translate.cache_clear()
    monkeypatch.setattr(db, "settings", replace(db.settings, database_url=URL, db_schema=schema))
    db.close()
    try:
        log, cases, state = AuditLog(), CaseStore(), StateStore()
        log.path = tmp_path / "audit.db"  # only the anchor file uses it here
        with ThreadPoolExecutor(5) as pool:  # concurrent writers must still form one chain
            list(pool.map(lambda i: AuditLog.append(log, "t", payment_id="p1", summary="₹" + str(i), data={"n": i}), range(10)))
        assert log.verify() and len(log) == 10 and log.count("t") == 10 and len(log.seqs_for("p1", None)) == 10
        log.anchor()
        assert log.verify_anchors()["valid"]
        made = [cases.create(payment_id=f"p{i}", user={"id": "u", "name": "Asha"}, payee_vpa="a@b", payee_name="X", amount=48000.5,
                             note="n", context={}, risk={"score": 0.9}) for i in range(3)]
        assert cases.get_by_payment("p1")["amount"] == 48000.5 and "rowid" not in made[0]
        assert [c["payment_id"] for c in cases.list()] == ["p2", "p1", "p0"]
        cases.apply_decision(made[0]["case_id"], decision={"action": "hold", "posterior": 0.5})
        cases.resolve(made[0]["case_id"], "cancel_hold")
        assert cases.counts()["cancelled_hold"] == 1
        state.save_check("c", {"a": 1})
        state.save_check("c", {"a": 2})
        assert state.load_check("c") == {"a": 2}
        state.set_control("checks", {"enabled": False})
        assert state.get_control("checks") == {"enabled": False}
        assert state.claim("k", "f")[0] == "new" and state.claim("k", "f")[0] == "busy"
        state.complete("k", "f", 200, b'{"ok":1}')
        kind, row = state.claim("k", "f")
        assert kind == "replay" and bytes(row["body"]) == b'{"ok":1}'
        cases.clear()
        state.clear()
        log.reset()
        assert log.append("t")["seq"] == 1
    finally:
        con = db.connect(None)
        con._con.execute(f"DROP SCHEMA IF EXISTS {schema} CASCADE")
        con.commit()
        con.close()
        db.close()
        db.translate.cache_clear()
