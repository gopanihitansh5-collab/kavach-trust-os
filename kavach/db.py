"""One connection function for SQLite (default) and PostgreSQL / Neon.

The stores are written once, in SQLite's dialect.  ``connect()`` returns either a real sqlite3
connection or a small wrapper that translates the few places the dialects differ.  PostgreSQL is
used when KAVACH_DATABASE_URL is a postgres URL; tables live in their own schema (KAVACH_DB_SCHEMA,
default ``kavach``) so the database can be shared with another application.
"""
from __future__ import annotations

import re
import sqlite3
import threading
from functools import lru_cache
from pathlib import Path
from typing import Any

from .config import settings

_TABLES = re.compile(r"\b(events|cases|checks|controls|idempotency)\b(?!')")
_WRITE_LOCK = 0x4B415641  # advisory lock id: serialises writers, like SQLite's BEGIN IMMEDIATE
_pool: Any = None
_pool_lock = threading.Lock()


def is_postgres() -> bool:
    return settings.database_url.startswith(("postgres://", "postgresql://"))


def _schema() -> str:
    if not re.fullmatch(r"[a-z_][a-z0-9_]{0,50}", settings.db_schema):
        raise RuntimeError("KAVACH_DB_SCHEMA must be a plain lower-case identifier")
    return settings.db_schema


@lru_cache(maxsize=256)
def translate(sql: str) -> str:
    """SQLite statement -> PostgreSQL statement."""
    head = " ".join(sql.split())
    if head == "BEGIN IMMEDIATE":
        return f"SELECT pg_advisory_xact_lock({_WRITE_LOCK})"
    if head.startswith("DELETE FROM sqlite_sequence"):
        return f"SELECT setval(pg_get_serial_sequence('{_schema()}.events', 'seq'), 1, false)"
    out = _TABLES.sub(lambda m: _schema() + "." + m.group(1), sql)
    if head.startswith("CREATE TABLE"):
        out = (out.replace("INTEGER PRIMARY KEY AUTOINCREMENT", "BIGSERIAL PRIMARY KEY")
                  .replace(" REAL", " DOUBLE PRECISION").replace(" BLOB", " BYTEA"))
        if ".cases (" in out:  # SQLite's implicit rowid breaks ties between equal timestamps
            out = out.replace(".cases (", ".cases (\n rowid BIGSERIAL,", 1)
    return out.replace("?", "%s")


class _PgConnection:
    """The subset of sqlite3.Connection the stores use.  close() returns it to the pool."""

    def __init__(self, pool: Any) -> None:
        self._pool, self._con = pool, pool.getconn()

    def execute(self, sql: str, args: tuple = ()) -> Any:
        return self._con.execute(translate(sql), args or None)

    def executescript(self, script: str) -> None:
        for statement in script.split(";"):
            if statement.strip():
                self.execute(statement)

    def commit(self) -> None:
        self._con.commit()

    def close(self) -> None:
        if self._con is not None:
            con, self._con = self._con, None
            self._pool.putconn(con)  # rolls back anything uncommitted


def _open_pool() -> Any:
    global _pool
    with _pool_lock:
        if _pool is None:
            try:
                from psycopg.rows import dict_row
                from psycopg_pool import ConnectionPool
            except ImportError as exc:
                raise RuntimeError("PostgreSQL needs: pip install 'psycopg[binary,pool]'") from exc
            # No server-side prepared statements: Neon's pooled endpoint runs in transaction mode.
            pool = ConnectionPool(settings.database_url, min_size=0, max_size=5, timeout=15, max_idle=120, open=True,
                                  check=ConnectionPool.check_connection,
                                  kwargs={"row_factory": dict_row, "prepare_threshold": None, "connect_timeout": 10})
            with pool.connection() as con:
                con.execute(f"SELECT pg_advisory_xact_lock({_WRITE_LOCK})")
                con.execute(f"CREATE SCHEMA IF NOT EXISTS {_schema()}")
            _pool = pool
        return _pool


def connect(path: str | Path | None) -> Any:
    """``path`` None means the configured PostgreSQL database."""
    if path is None:
        return _PgConnection(_open_pool())
    con = sqlite3.connect(str(path), timeout=10)
    con.row_factory = sqlite3.Row
    return con


def close() -> None:
    global _pool
    with _pool_lock:
        if _pool is not None:
            _pool.close()
            _pool = None
