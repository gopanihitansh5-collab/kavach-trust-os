"""Durable runtime state: conversations in progress, the kill switch, and idempotency records.

Lives beside the cases in SQLite so a restart in the middle of a safety check does not lose it.
"""
from __future__ import annotations

import json
import threading
import time
from pathlib import Path
from typing import Any

from .config import settings
from .db import connect, is_postgres

IDEMPOTENCY_TTL_S = 24 * 3600
CLAIM_TTL_S = 120  # a claim whose worker died may be taken over after this


class StateStore:
    def __init__(self, path: str | Path | None = None) -> None:
        self.path = Path(path or settings.cases_db)
        self._db = None if path is None and is_postgres() else self.path  # None: PostgreSQL
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.RLock()
        with self._lock:
            con = self._connect()
            try:
                con.executescript(
                    """
                    CREATE TABLE IF NOT EXISTS checks (
                        check_id TEXT PRIMARY KEY, state_json TEXT NOT NULL, updated_at REAL NOT NULL);
                    CREATE TABLE IF NOT EXISTS controls (
                        name TEXT PRIMARY KEY, value_json TEXT NOT NULL);
                    CREATE TABLE IF NOT EXISTS idempotency (
                        key TEXT PRIMARY KEY, fingerprint TEXT NOT NULL, status INTEGER,
                        body BLOB, created_at REAL NOT NULL);
                    """
                )
                con.commit()
            finally:
                con.close()

    def _connect(self) -> Any:
        return connect(self._db)

    def _run(self, sql: str, args: tuple = (), fetch: bool = False) -> list[Any]:
        with self._lock:
            con = self._connect()
            try:
                cur = con.execute(sql, args)
                rows = cur.fetchall() if fetch else []
                con.commit()
                return rows
            finally:
                con.close()

    # ---------------------------------------------------------------- checks
    def save_check(self, check_id: str, state: dict[str, Any]) -> None:
        self._run("INSERT INTO checks (check_id, state_json, updated_at) VALUES (?,?,?) ON CONFLICT (check_id)"
                  " DO UPDATE SET state_json = excluded.state_json, updated_at = excluded.updated_at",
                  (check_id, json.dumps(state, ensure_ascii=False), time.time()))

    def load_check(self, check_id: str) -> dict[str, Any] | None:
        rows = self._run("SELECT state_json FROM checks WHERE check_id = ?", (check_id,), fetch=True)
        return json.loads(rows[0]["state_json"]) if rows else None

    # -------------------------------------------------------------- controls
    def get_control(self, name: str) -> dict[str, Any] | None:
        rows = self._run("SELECT value_json FROM controls WHERE name = ?", (name,), fetch=True)
        return json.loads(rows[0]["value_json"]) if rows else None

    def set_control(self, name: str, value: dict[str, Any]) -> None:
        self._run("INSERT INTO controls (name, value_json) VALUES (?,?) ON CONFLICT (name)"
                  " DO UPDATE SET value_json = excluded.value_json", (name, json.dumps(value, ensure_ascii=False)))

    # ----------------------------------------------------------- idempotency
    def claim(self, key: str, fingerprint: str) -> tuple[str, Any]:
        """Return ("new"|"replay"|"busy"|"mismatch", stored row)."""
        now = time.time()
        with self._lock:
            con = self._connect()
            try:
                con.execute("BEGIN IMMEDIATE")
                con.execute("DELETE FROM idempotency WHERE created_at < ? OR (status IS NULL AND created_at < ?)",
                            (now - IDEMPOTENCY_TTL_S, now - CLAIM_TTL_S))
                row = con.execute("SELECT * FROM idempotency WHERE key = ?", (key,)).fetchone()
                if row is None:
                    con.execute("INSERT INTO idempotency (key, fingerprint, created_at) VALUES (?,?,?)", (key, fingerprint, now))
                con.commit()
            finally:
                con.close()
        if row is None:
            return "new", None
        if row["fingerprint"] != fingerprint:
            return "mismatch", None
        return ("busy", None) if row["status"] is None else ("replay", row)

    def complete(self, key: str, fingerprint: str, status: int, body: bytes) -> None:
        self._run("INSERT INTO idempotency (key, fingerprint, status, body, created_at) VALUES (?,?,?,?,?) ON CONFLICT (key)"
                  " DO UPDATE SET status = excluded.status, body = excluded.body, created_at = excluded.created_at", (key, fingerprint, status, body, time.time()))

    def release(self, key: str) -> None:
        self._run("DELETE FROM idempotency WHERE key = ?", (key,))

    def clear(self) -> None:
        """Demo reset: drop conversations and replies.  Controls survive on purpose, so resetting
        the demo can never silently switch safety checks back on (or off)."""
        self._run("DELETE FROM checks")
        self._run("DELETE FROM idempotency")


state_store = StateStore()
