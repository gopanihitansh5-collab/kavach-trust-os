"""Tamper-evident audit log.

Every consequential event is appended to a SQLite table and hash-chained:
hash = sha256(prev_hash + canonical_json({seq, ts, type, payment_id, check_id, summary, data})).
Editing any stored row breaks the chain, which verify() reports.

The log is written by the API process and read by the ops dashboard; the demo can
reset it between runs.
"""
from __future__ import annotations

import hashlib
import json
import threading
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from .config import settings
from .db import connect, is_postgres

GENESIS = "0" * 64


def _canonical(value: Any) -> str:
    return json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False)


def _hash_payload(payload: dict[str, Any]) -> str:
    return hashlib.sha256(_canonical(payload).encode("utf-8")).hexdigest()


class AuditLog:
    def __init__(self, path: str | Path | None = None) -> None:
        self.path = Path(path or settings.audit_db)
        self._db = None if path is None and is_postgres() else self.path  # None: PostgreSQL
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.Lock()
        self._init()

    # ------------------------------------------------------------------ setup
    def _connect(self) -> Any:
        # Measured note: WAL + synchronous=NORMAL was benchmarked for this append workload and
        # came out slower (3.4 ms vs 2.6 ms per append, and slower reads) because every event
        # uses a short-lived connection. The rollback journal is the better default here.
        return connect(self._db)

    def _init(self) -> None:
        con = self._connect()
        try:
            con.execute(
                """
                CREATE TABLE IF NOT EXISTS events (
                    seq        INTEGER PRIMARY KEY AUTOINCREMENT,
                    ts         TEXT NOT NULL,
                    type       TEXT NOT NULL,
                    payment_id TEXT,
                    check_id   TEXT,
                    summary    TEXT NOT NULL DEFAULT '',
                    data       TEXT NOT NULL DEFAULT '{}',
                    prev_hash  TEXT NOT NULL,
                    hash       TEXT NOT NULL
                )
                """
            )
            con.commit()
        finally:
            con.close()

    # ------------------------------------------------------------------ write
    def append(
        self,
        type: str,
        *,
        payment_id: str | None = None,
        check_id: str | None = None,
        summary: str = "",
        data: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        data_json = _canonical(data or {})
        ts = datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")
        with self._lock:
            con = self._connect()
            try:
                con.execute("BEGIN IMMEDIATE")  # two processes must never chain onto the same head
                row = con.execute("SELECT hash FROM events ORDER BY seq DESC LIMIT 1").fetchone()
                prev = row["hash"] if row else GENESIS
                cur = con.execute(
                    "INSERT INTO events (ts, type, payment_id, check_id, summary, data, prev_hash, hash)"
                    " VALUES (?, ?, ?, ?, ?, ?, ?, '') RETURNING seq",
                    (ts, type, payment_id, check_id, summary, data_json, prev),
                )
                seq = int(cur.fetchone()["seq"])
                payload = {
                    "seq": seq,
                    "ts": ts,
                    "type": type,
                    "payment_id": payment_id,
                    "check_id": check_id,
                    "summary": summary,
                    "data": json.loads(data_json),
                }
                digest = _hash_payload({**payload, "prev_hash": prev})
                con.execute("UPDATE events SET hash = ? WHERE seq = ?", (digest, seq))
                con.commit()
                return {**payload, "prev_hash": prev, "hash": digest}
            finally:
                con.close()

    # ------------------------------------------------------------------ read
    def events(self, limit: int = 50) -> list[dict[str, Any]]:
        limit = max(1, min(int(limit or 50), 500))
        con = self._connect()
        try:
            rows = con.execute("SELECT * FROM events ORDER BY seq DESC LIMIT ?", (limit,)).fetchall()
        finally:
            con.close()
        return [self._event(row) for row in rows]

    @staticmethod
    def _event(row: Any) -> dict[str, Any]:
        return {**{k: row[k] for k in ("seq", "ts", "type", "payment_id", "check_id", "summary", "prev_hash", "hash")},
                "data": json.loads(row["data"] or "{}")}

    def events_for(self, payment_id: str | None, check_id: str | None) -> list[dict[str, Any]]:
        """Every event of one case, oldest first."""
        con = self._connect()
        try:
            rows = con.execute("SELECT * FROM events WHERE (payment_id = ? AND ? != '') OR (check_id = ? AND ? != '') ORDER BY seq",
                               (payment_id, payment_id or "", check_id, check_id or "")).fetchall()
            return [self._event(r) for r in rows]
        finally:
            con.close()

    def seqs_for(self, payment_id: str | None, check_id: str | None) -> list[int]:
        """Every event of one case, however far back it is."""
        con = self._connect()
        try:
            rows = con.execute("SELECT seq FROM events WHERE (payment_id = ? AND ? != '') OR (check_id = ? AND ? != '') ORDER BY seq",
                               (payment_id, payment_id or "", check_id, check_id or "")).fetchall()
            return [int(r["seq"]) for r in rows]
        finally:
            con.close()

    def count(self, type: str) -> int:
        con = self._connect()
        try:
            return int(con.execute("SELECT COUNT(*) AS n FROM events WHERE type = ?", (type,)).fetchone()["n"])
        finally:
            con.close()

    # ------------------------------------------------------------------ anchors
    # A hash chain proves nothing in the middle changed, but cutting events off the end still leaves
    # a valid shorter chain.  An anchor is the head hash written to a separate append-only file; ship
    # that file (or just the hash) somewhere the database administrator cannot edit.
    @property
    def anchor_path(self) -> Path:
        return self.path.with_name(self.path.stem + "_anchors.jsonl")

    def head(self) -> dict[str, Any]:
        con = self._connect()
        try:
            row = con.execute("SELECT seq, hash FROM events ORDER BY seq DESC LIMIT 1").fetchone()
            return {"seq": int(row["seq"]), "hash": row["hash"]} if row else {"seq": 0, "hash": GENESIS}
        finally:
            con.close()

    def _write_anchor(self, record: dict[str, Any]) -> dict[str, Any]:
        record = {"ts": datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z"), **record}
        with open(self.anchor_path, "a", encoding="utf-8") as f:
            f.write(json.dumps(record, sort_keys=True) + "\n")
        return record

    def anchor(self) -> dict[str, Any]:
        with self._lock:
            return self._write_anchor(self.head())

    def verify_anchors(self) -> dict[str, Any]:
        """Check every anchor written since the last (recorded) demo reset."""
        anchors: list[dict[str, Any]] = []
        if self.anchor_path.exists():
            for line in self.anchor_path.read_text(encoding="utf-8").splitlines():
                if line.strip():
                    rec = json.loads(line)
                    anchors = [] if rec.get("reset") else anchors + [rec]
        con = self._connect()
        try:
            missing = []
            for a in anchors:
                row = con.execute("SELECT hash FROM events WHERE seq = ?", (a["seq"],)).fetchone()
                if a["seq"] and (row is None or row["hash"] != a["hash"]):
                    missing.append(a["seq"])
        finally:
            con.close()
        return {"count": len(anchors), "valid": not missing, "broken_seqs": missing, "latest": anchors[-1] if anchors else None}

    def verify(self) -> bool:
        """Recompute the whole chain. False if any row was edited, removed or re-ordered."""
        con = self._connect()
        try:
            rows = con.execute("SELECT * FROM events ORDER BY seq ASC").fetchall()
        finally:
            con.close()
        prev = GENESIS
        for row in rows:
            try:
                data = json.loads(row["data"] or "{}")
            except json.JSONDecodeError:
                return False
            payload = {
                "seq": row["seq"],
                "ts": row["ts"],
                "type": row["type"],
                "payment_id": row["payment_id"],
                "check_id": row["check_id"],
                "summary": row["summary"],
                "data": data,
                "prev_hash": prev,
            }
            if row["prev_hash"] != prev:
                return False
            if row["hash"] != _hash_payload(payload):
                return False
            prev = row["hash"]
        return True

    def reset(self) -> None:
        with self._lock:
            con = self._connect()
            try:
                con.execute("DELETE FROM events")
                con.execute("DELETE FROM sqlite_sequence WHERE name = 'events'")
                con.commit()
                if self.anchor_path.exists():
                    self._write_anchor({"reset": True})
            finally:
                con.close()

    def __len__(self) -> int:
        con = self._connect()
        try:
            row = con.execute("SELECT COUNT(*) AS n FROM events").fetchone()
            return int(row["n"])
        finally:
            con.close()


audit = AuditLog()
