"""Persistent case store and lifecycle for Kavach Trust Operations.

A case is the unit of work for a fraud-ops analyst: one assessed payment plus its
investigation, conversation, decision, alerts and resolution.  Cases survive a
process restart in SQLite; the hash-chained audit log remains the tamper-evident
ledger and every transition here is also written to it by the API layer.
"""
from __future__ import annotations

import json
import threading
import time
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

from .config import settings
from .db import connect, is_postgres

OPEN_STATUSES = ("in_review", "held", "blocked", "released")
CLOSED_STATUSES = ("cancelled_hold", "released_after_hold", "reported")
ALL_STATUSES = OPEN_STATUSES + CLOSED_STATUSES

RESOLUTION_MAP = {
    "held": {"cancel_hold": "cancelled_hold", "release_hold": "released_after_hold", "report": "reported"},
    "blocked": {"report": "reported"},
    "released": {"report": "reported"},
    "released_after_hold": {"report": "reported"},
}

MESSAGES = {
    "cancelled_hold": "Hold cancelled. The money stays in the account; no payment is released.",
    "released_after_hold": "Hold released by the user after review. The payment is marked released.",
    "reported": "Case reported and attached to the evidence pack. Trusted contact and fraud ops are notified.",
}


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def _dumps(value: Any) -> str:
    return json.dumps(value if value is not None else {}, ensure_ascii=False, separators=(",", ":"))


class CaseStore:
    def __init__(self, path: str | Path | None = None) -> None:
        self.path = Path(path or settings.cases_db)
        self._db = None if path is None and is_postgres() else self.path  # None: PostgreSQL
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.RLock()
        self._init()

    def _connect(self) -> Any:
        return connect(self._db)

    def _init(self) -> None:
        con = self._connect()
        try:
            con.execute(
                """
                CREATE TABLE IF NOT EXISTS cases (
                    case_id TEXT PRIMARY KEY,
                    payment_id TEXT,
                    check_id TEXT,
                    user_id TEXT,
                    user_json TEXT,
                    payee_vpa TEXT,
                    payee_name TEXT,
                    amount REAL,
                    note TEXT,
                    context_json TEXT,
                    risk_json TEXT,
                    trust_json TEXT,
                    playbook_json TEXT,
                    signals_json TEXT,
                    decision_json TEXT,
                    investigation_json TEXT,
                    alerts_json TEXT,
                    timeline_json TEXT,
                    brief_json TEXT,
                    status TEXT NOT NULL,
                    action TEXT,
                    typology TEXT,
                    headline TEXT,
                    resolution_json TEXT,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    hold_expires_at TEXT
                )
                """
            )
            con.execute("CREATE INDEX IF NOT EXISTS idx_cases_created ON cases(created_at DESC)")
            con.execute("CREATE INDEX IF NOT EXISTS idx_cases_status ON cases(status)")
            con.commit()
        finally:
            con.close()

    # ------------------------------------------------------------------ helpers
    def _row(self, row: Any) -> dict[str, Any]:
        out: dict[str, Any] = {}
        json_fields = {
            "user_json": "user", "context_json": "context", "risk_json": "risk", "trust_json": "trust",
            "playbook_json": "playbook", "signals_json": "signals", "decision_json": "decision",
            "investigation_json": "investigation", "alerts_json": "alerts", "timeline_json": "timeline",
            "brief_json": "brief", "resolution_json": "resolution",
        }
        for key in row.keys():
            if key == "rowid":
                continue
            if key in json_fields:
                try:
                    out[json_fields[key]] = json.loads(row[key] or "{}")
                except json.JSONDecodeError:
                    out[json_fields[key]] = {}
            else:
                out[key] = row[key]
        return out

    def _get_row(self, case_id: str, con: Any | None = None) -> dict[str, Any] | None:
        own = con is None
        con = con or self._connect()
        try:
            row = con.execute("SELECT * FROM cases WHERE case_id = ?", (case_id,)).fetchone()
            return self._row(row) if row else None
        finally:
            if own:
                con.close()

    def _update(self, case_id: str, fields: dict[str, Any], expect: str | None = None) -> dict[str, Any]:
        con = self._connect()
        try:
            con.execute("BEGIN IMMEDIATE")  # read-modify-write must not interleave with another process
            row = con.execute("SELECT * FROM cases WHERE case_id = ?", (case_id,)).fetchone()
            if not row:
                raise KeyError("unknown case_id")
            current = self._row(row)
            if expect is not None and current["status"] != expect:
                raise ValueError("this case was just changed by someone else; reload it")
            timeline = list(current.get("timeline") or [])
            updates: dict[str, Any] = {}
            json_cols = {
                "user": "user_json", "context": "context_json", "risk": "risk_json", "trust": "trust_json",
                "playbook": "playbook_json", "signals": "signals_json", "decision": "decision_json",
                "investigation": "investigation_json", "alerts": "alerts_json", "timeline": "timeline_json",
                "brief": "brief_json", "resolution": "resolution_json",
            }
            for key, value in fields.items():
                if key == "timeline_event":
                    timeline.append(value)
                    updates["timeline_json"] = _dumps(timeline)
                elif key in json_cols:
                    updates[json_cols[key]] = _dumps(value)
                elif key in ("case_id", "created_at"):
                    continue
                else:
                    updates[key] = value
            updates["updated_at"] = now_iso()
            cols = ", ".join(k + " = ?" for k in updates)
            con.execute(f"UPDATE cases SET {cols} WHERE case_id = ?", (*updates.values(), case_id))
            con.commit()
            return self._row(con.execute("SELECT * FROM cases WHERE case_id = ?", (case_id,)).fetchone())
        finally:
            con.close()

    # ------------------------------------------------------------------ lifecycle
    def create(
        self,
        *,
        payment_id: str,
        user: dict[str, Any],
        payee_vpa: str,
        payee_name: str,
        amount: float,
        note: str,
        context: dict[str, Any],
        risk: dict[str, Any],
        trust: dict[str, Any] | None = None,
        playbook: dict[str, Any] | None = None,
        investigation: dict[str, Any] | None = None,
        action: str = "voice_check",
        status: str | None = None,
        typology: str = "unknown",
        headline: str = "",
        signals: dict[str, Any] | None = None,
        case_id: str | None = None,
    ) -> dict[str, Any]:
        case_id = case_id or "case_" + uuid.uuid4().hex[:12]
        ts = now_iso()
        if status is None:
            status = "released" if action == "release" else "in_review"
        timeline = [
            {"ts": ts, "event": "case_created", "detail": "Payment assessed: risk "
             + str(round(float(risk.get("score", risk.get("risk_score", 0))) * 100)) + "% (" + action + ")"}
        ]
        with self._lock:
            con = self._connect()
            try:
                con.execute(
                    """INSERT INTO cases (case_id, payment_id, check_id, user_id, user_json, payee_vpa, payee_name,
                       amount, note, context_json, risk_json, trust_json, playbook_json, signals_json, decision_json,
                       investigation_json, alerts_json, timeline_json, brief_json, status, action, typology, headline,
                       resolution_json, created_at, updated_at, hold_expires_at)
                       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                    (
                        case_id, payment_id, None, str(user.get("id") or "u_kamla"), _dumps(user),
                        payee_vpa, payee_name or payee_vpa, float(amount), note, _dumps(context),
                        _dumps(risk), _dumps(trust or {}), _dumps(playbook or {}), _dumps(signals or {}),
                        _dumps({}), _dumps(investigation or {}), _dumps([]), _dumps(timeline), _dumps({}),
                        status, action, typology, headline or "", _dumps({}), ts, ts, None,
                    ),
                )
                con.commit()
                return self._get_row(case_id, con) or {}
            finally:
                con.close()

    def attach_check(self, case_id: str, check_id: str, investigation: dict[str, Any] | None = None) -> dict[str, Any]:
        with self._lock:
            fields: dict[str, Any] = {
                "check_id": check_id, "status": "in_review",
                "timeline_event": {"ts": now_iso(), "event": "check_started", "detail": "Adaptive conversation started (check " + check_id + ")."},
            }
            if investigation is not None:
                fields["investigation"] = investigation
            return self._update(case_id, fields)

    def apply_decision(
        self,
        case_id: str,
        *,
        decision: dict[str, Any],
        signals: dict[str, Any] | None = None,
        investigation: dict[str, Any] | None = None,
        playbook: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        action = str(decision.get("action") or "hold")
        status = "released" if action == "release" else "held" if action == "hold" else "blocked"
        ts = now_iso()
        hold_expires = None
        if status == "held":
            hold_expires = (datetime.now(timezone.utc) + timedelta(minutes=int(decision.get("hold_minutes") or settings.hold_minutes))).isoformat(timespec="milliseconds").replace("+00:00", "Z")
        fields: dict[str, Any] = {
            "decision": decision, "status": status, "action": action,
            "typology": decision.get("typology") or "unknown",
            "headline": decision.get("headline") or "",
            "hold_expires_at": hold_expires,
            "timeline_event": {"ts": ts, "event": "decision", "detail": (decision.get("headline") or action) + " (posterior " + str(round(float(decision.get("posterior") or 0) * 100)) + "%)."},
        }
        if signals is not None:
            fields["signals"] = signals
        if investigation is not None:
            fields["investigation"] = investigation
        if playbook is not None:
            fields["playbook"] = playbook
        with self._lock:
            return self._update(case_id, fields)

    def resolve(self, case_id: str, action: str, *, note: str = "", actor: str = "user") -> tuple[dict[str, Any], str]:
        with self._lock:
            case = self.get(case_id)
            if case is None:
                raise KeyError("unknown case_id")
            allowed = RESOLUTION_MAP.get(case["status"], {})
            if action not in allowed:
                raise ValueError(f"action '{action}' is not valid for a case in status '{case['status']}'")
            new_status = allowed[action]
            ts = now_iso()
            resolution = {"action": action, "actor": actor or "user", "note": note or "", "resolved_at": ts}
            update: dict[str, Any] = {
                "status": new_status, "resolution": resolution, "hold_expires_at": None,
                "timeline_event": {"ts": ts, "event": "case_resolved", "detail": action + " by " + (actor or "user") + (": " + note if note else "") + " -> " + new_status},
            }
            updated = self._update(case_id, update, expect=case["status"])
            return updated, MESSAGES.get(new_status, "Case updated.")

    def add_alert(self, case_id: str, *, channel: str = "trusted_contact", to: str = "", message: str = "") -> tuple[dict[str, Any], dict[str, Any]]:
        with self._lock:
            case = self.get(case_id)
            if case is None:
                raise KeyError("unknown case_id")
            alerts = list(case.get("alerts") or [])
            ts = now_iso()
            channel = channel or "trusted_contact"
            to = to or ((case.get("user") or {}).get("trusted_contact") or {}).get("name") or "trusted contact"
            message = message or _default_alert_message(case)
            # Resend idempotency: the same channel + message within 5 seconds returns the
            # existing alert instead of spamming the trusted contact or duplicating evidence.
            for existing in reversed(alerts):
                if existing.get("channel") == channel and existing.get("message") == message:
                    try:
                        old = datetime.fromisoformat(str(existing.get("created_at")).replace("Z", "+00:00"))
                        if (datetime.now(timezone.utc) - old).total_seconds() <= 5.0:
                            return case, existing
                    except (TypeError, ValueError):
                        pass
            alert = {
                "id": "alrt_" + uuid.uuid4().hex[:10],
                "channel": channel,
                "to": to,
                "status": "simulated",
                "message": message,
                "created_at": ts,
            }
            alerts.append(alert)
            updated = self._update(case_id, {
                "alerts": alerts,
                "timeline_event": {"ts": ts, "event": "trusted_contact_alerted", "detail": "Simulated " + alert["channel"] + " alert to " + str(alert["to"]) + "."},
            })
            return updated, alert

    def set_brief(self, case_id: str, brief: dict[str, Any]) -> dict[str, Any]:
        with self._lock:
            if self.get(case_id) is None:
                raise KeyError("unknown case_id")
            return self._update(case_id, {
                "brief": brief,
                "timeline_event": {"ts": now_iso(), "event": "case_brief_generated", "detail": "AI case brief generated (" + str(brief.get("source") or "deterministic") + ")."},
            })

    def add_timeline(self, case_id: str, event: str, detail: str) -> dict[str, Any]:
        with self._lock:
            return self._update(case_id, {"timeline_event": {"ts": now_iso(), "event": event, "detail": detail}})

    def update_progress(self, case_id: str, *, signals: dict[str, Any] | None = None,
                        investigation: dict[str, Any] | None = None) -> dict[str, Any]:
        fields: dict[str, Any] = {}
        if signals is not None:
            fields["signals"] = signals
        if investigation is not None:
            fields["investigation"] = investigation
        if not fields:
            return self.get(case_id) or {}
        with self._lock:
            return self._update(case_id, fields)

    # ------------------------------------------------------------------ reads
    def get(self, case_id: str) -> dict[str, Any] | None:
        with self._lock:
            return self._get_row(case_id)

    def get_by_payment(self, payment_id: str) -> dict[str, Any] | None:
        with self._lock:
            con = self._connect()
            try:
                row = con.execute("SELECT * FROM cases WHERE payment_id = ? ORDER BY created_at DESC LIMIT 1", (payment_id,)).fetchone()
                return self._row(row) if row else None
            finally:
                con.close()

    def list(self, limit: int = 50, status: str = "all") -> list[dict[str, Any]]:
        limit = max(1, min(int(limit or 50), 500))
        with self._lock:
            con = self._connect()
            try:
                if status and status != "all":
                    rows = con.execute("SELECT * FROM cases WHERE status = ? ORDER BY created_at DESC, rowid DESC LIMIT ?", (status, limit)).fetchall()
                else:
                    rows = con.execute("SELECT * FROM cases ORDER BY created_at DESC, rowid DESC LIMIT ?", (limit,)).fetchall()
                return [self._row(r) for r in rows]
            finally:
                con.close()

    def counts(self) -> dict[str, int]:
        out = {s: 0 for s in ALL_STATUSES}
        with self._lock:
            con = self._connect()
            try:
                for row in con.execute("SELECT status, COUNT(*) AS n FROM cases GROUP BY status").fetchall():
                    if row["status"] in out:
                        out[row["status"]] = int(row["n"])
            finally:
                con.close()
        out["total"] = sum(out.values())
        return out

    def clear(self) -> None:
        with self._lock:
            con = self._connect()
            try:
                con.execute("DELETE FROM cases")
                con.commit()
            finally:
                con.close()

    def __len__(self) -> int:
        with self._lock:
            con = self._connect()
            try:
                return int(con.execute("SELECT COUNT(*) AS n FROM cases").fetchone()["n"])
            finally:
                con.close()


def _default_alert_message(case: dict[str, Any]) -> str:
    user = case.get("user") or {}
    name = user.get("name") or "your family member"
    payee = case.get("payee_name") or case.get("payee_vpa") or "an unknown payee"
    amount = int(round(float(case.get("amount") or 0)))
    headline = case.get("headline") or "Kavach flagged a risky payment."
    return (
        f"Kavach alert for {name}: a payment of Rs {amount:,} to {payee} was flagged. "
        f"{headline} Please call {name} now and confirm they are not being pressured by a caller. "
        "This is a simulated alert in the demo; no SMS was sent."
    )


case_store = CaseStore()
