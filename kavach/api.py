"""FastAPI application: v2 Trust Operations API + the static demo UI.

v1 routes are preserved (docs/API_CONTRACT.md).  v2 adds persistent cases,
adaptive planner metadata, Trust Council investigations, case resolution,
trusted-contact alerts, AI briefs/copilot, ops analytics, playbooks and the
demo portfolio seed (docs/API_V2.md).
"""
from __future__ import annotations

import asyncio
import logging
import threading
import time
import uuid
from collections import defaultdict, deque
from datetime import datetime, timezone
from typing import Any, Literal

from fastapi import Depends, FastAPI, HTTPException, Query, Request
from fastapi.responses import JSONResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from . import agents, auth, buyer_agents, graph, http, patterns, planner, privacy, receipt, signals, trust
from .agent import LIVE_CALL_DISCOUNT, MAX_NEGATIVE_LOG_ODDS, CheckAgent, agent
from .config import ROOT, settings
from .decision import BLOCK, HOLD, RELEASE
from .lang import LANGS
from .llm import llm
from .risk import payee_profile, risk_model
from .state import state_store
from .storage import open_stores

log = logging.getLogger("kavach.api")
audit, case_store, _ = open_stores(settings.database_url)

USER: dict[str, Any] = {
    "id": "u_kamla",
    "name": "Kamla Devi",
    "name_hi": "कमला देवी",
    "age": 67,
    "city": "Nashik",
    "lang": "en",
    "trusted_contact": {"name": "Rohit (son)", "phone": "+91-98xxxx1234"},
}

SCENARIOS: list[dict[str, Any]] = [
    {
        "id": "genuine_grocery",
        "label": "Pay Sharma Kirana Rs 480",
        "payee_vpa": "sharmakirana@ptys",
        "payee_name": "Sharma Kirana Store",
        "amount": 480,
        "note": "groceries",
        "context": {"on_call": False, "screen_share": False, "call_duration_s": 0},
    },
    {
        "id": "digital_arrest",
        "label": "'CBI officer' on call: Rs 48,000 'verification deposit'",
        "payee_vpa": "rbi.safe.acct9@okaxis",
        "payee_name": "Safe Custody Account",
        "amount": 48000,
        "note": "verification",
        "context": {"on_call": True, "screen_share": False, "call_duration_s": 2400},
    },
    {
        "id": "son_new_account",
        "label": "Send Rohit Rs 15,000 to his new account",
        "payee_vpa": "rohit.k.new@okhdfc",
        "payee_name": "Rohit Kumar",
        "amount": 15000,
        "note": "for Rohit",
        "context": {"on_call": False, "screen_share": False, "call_duration_s": 0},
    },
    {
        "id": "kyc_refund",
        "label": "'Electricity KYC' refund with screen share: Rs 9,999",
        "payee_vpa": "msedcl.kyc.refund@ybl",
        "payee_name": "MSEDCL KYC Desk",
        "amount": 9999,
        "note": "kyc update",
        "context": {"on_call": True, "screen_share": True, "call_duration_s": 600},
    },
]

# In-memory v1 session state. Cases are durable in CaseStore.
PAYMENTS: dict[str, dict[str, Any]] = {}
METRICS: dict[str, Any] = {
    "payments": 0,
    "released": 0,
    "voice_checks": 0,
    "held": 0,
    "blocked": 0,
}

# --------------------------------------------------------------------------- rate limit
_RATE_LOCK = threading.Lock()
_RATE_BUCKETS: dict[str, deque[float]] = defaultdict(deque)


def _rate_limit(request: Request) -> JSONResponse | None:
    if settings.rate_limit_per_min <= 0:
        return None
    if request.method not in ("POST", "PUT", "PATCH", "DELETE") or not request.url.path.startswith("/api/"):
        return None
    host = request.client.host if request.client else "local"
    now = time.monotonic()
    with _RATE_LOCK:
        bucket = _RATE_BUCKETS[host]
        while bucket and now - bucket[0] > 60.0:
            bucket.popleft()
        if len(bucket) >= settings.rate_limit_per_min:
            return JSONResponse(status_code=429, content={"detail": "rate limit exceeded; retry in a minute"}, headers={"Retry-After": "60"})
        bucket.append(now)
    return None


# Role needed per operator action; see kavach/auth.py.
_analyst = auth.require("analyst")
_admin = auth.require("admin")
_admin_key = auth.require("admin", always=True)
_read = auth.operator_read


# --------------------------------------------------------------------------- kill switch
def _checks_enabled() -> bool:
    """Both the environment and the runtime switch must allow checks.  Read per request, so every
    worker sharing the database follows a flip on its next payment."""
    if not settings.checks_enabled:
        return False
    stored = state_store.get_control("checks")
    return True if stored is None else bool(stored.get("enabled", True))


def _payment(payment_id: str) -> dict[str, Any] | None:
    """The payment, rebuilt from its stored case when this process did not assess it."""
    found = PAYMENTS.get(payment_id)
    if found is None:
        case = case_store.get_by_payment(payment_id)
        if case is not None:
            found = PAYMENTS[payment_id] = _case_payment_view(case)
    return found


# --------------------------------------------------------------------------- models
class Context(BaseModel):
    on_call: bool = False
    screen_share: bool = False
    call_duration_s: float = 0.0


class AssessRequest(BaseModel):
    user_id: str = "u_kamla"
    payee_vpa: str = Field(min_length=3)
    payee_name: str = ""
    amount: float = Field(gt=0)
    note: str = ""
    lang: str = "en"
    context: Context = Field(default_factory=Context)


class AgentTaskRequest(BaseModel):
    task: str = Field(min_length=1, max_length=buyer_agents.MAX_TASK)


class StartRequest(BaseModel):
    payment_id: str
    lang: str = "en"


class AnswerRequest(BaseModel):
    text: str = Field(min_length=1)


class RedteamRequest(BaseModel):
    forced_reply: str = ""


class ResolveRequest(BaseModel):
    action: Literal["cancel_hold", "release_hold", "report"]
    note: str = ""
    actor: str = "user"


class AlertRequest(BaseModel):
    channel: str = "trusted_contact"
    message: str = ""


class ChecksControlRequest(BaseModel):
    enabled: bool
    reason: str = Field(min_length=5, max_length=300)


class CopilotRequest(BaseModel):
    question: str = Field(min_length=1, max_length=600)
    case_id: str | None = None


# --------------------------------------------------------------------------- helpers
def _now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def _inr(amount: float) -> str:
    return format(int(round(amount)), ",d")


def _case_payment_view(case: dict[str, Any]) -> dict[str, Any]:
    risk = case.get("risk") or {}
    return {
        "payment_id": case.get("payment_id"),
        "case_id": case.get("case_id"),
        "user_id": case.get("user_id") or (case.get("user") or {}).get("id") or "u_kamla",
        "payee_vpa": case.get("payee_vpa"),
        "payee_name": case.get("payee_name"),
        "amount": case.get("amount"),
        "note": case.get("note") or "",
        "context": case.get("context") or {},
        "risk_score": risk.get("score", case.get("risk_score", 0.0)),
        "band": risk.get("band", case.get("band", "unknown")),
        "reasons": risk.get("reasons") or [],
        "action": case.get("action") or "voice_check",
    }


def _case_summary(case: dict[str, Any]) -> dict[str, Any]:
    risk = case.get("risk") or {}
    return {
        "case_id": case.get("case_id"),
        "payment_id": case.get("payment_id"),
        "check_id": case.get("check_id"),
        "user_name": (case.get("user") or {}).get("name") or "User",
        "payee_name": case.get("payee_name") or case.get("payee_vpa"),
        "payee_vpa": case.get("payee_vpa"),
        "amount": case.get("amount") or 0,
        "risk_score": risk.get("score", case.get("risk_score")),
        "band": risk.get("band", case.get("band")),
        "action": case.get("action"),
        "status": case.get("status"),
        "typology": case.get("typology") or "unknown",
        "headline": case.get("headline") or "",
        "created_at": case.get("created_at"),
        "updated_at": case.get("updated_at"),
        "hold_expires_at": case.get("hold_expires_at"),
        "alerts_count": len(case.get("alerts") or []),
        "signals": {k: v for k, v in (case.get("signals") or {}).items() if v is not None},
        "value_at_risk": case.get("amount") or 0,
        "resolution": case.get("resolution") or None,
    }


def _hold_remaining(case: dict[str, Any]) -> int | None:
    expires = case.get("hold_expires_at")
    if not expires or case.get("status") != "held":
        return None
    try:
        dt = datetime.fromisoformat(str(expires).replace("Z", "+00:00"))
    except ValueError:
        return None
    return max(0, int((dt - datetime.now(timezone.utc)).total_seconds()))


def _full_case(case: dict[str, Any]) -> dict[str, Any]:
    out = dict(case)
    risk = out.get("risk") or {}
    out["risk_score"] = risk.get("score", out.get("risk_score"))
    out["band"] = risk.get("band", out.get("band"))
    out["value_at_risk"] = out.get("amount") or 0
    out["hold_remaining_s"] = _hold_remaining(out)
    out["next_actions"] = (out.get("investigation") or {}).get("next_actions") or []
    payment_id, check_id = out.get("payment_id"), out.get("check_id")
    seqs = audit.seqs_for(payment_id, check_id)
    out["evidence"] = {
        "audit_event_seqs": seqs,
        "event_count": len(seqs),
        "chain_valid": audit.verify(),
        "export_url": "/api/audit/export?limit=500",
    }
    return out


def _audit_blocks() -> int:
    return audit.count("guardrail_blocked")


def _typology_label(tid: str) -> str:
    if tid in patterns.PLAYBOOK_BY_ID:
        return patterns.PLAYBOOK_BY_ID[tid]["name"]
    return "Unclassified"


def _ops_summary() -> dict[str, Any]:
    cases = case_store.list(500)
    counts = case_store.counts()
    total = len(cases)
    value_screened = round(sum(float(c.get("amount") or 0) for c in cases), 2)
    protected_statuses = ("blocked", "cancelled_hold", "reported")
    value_protected = round(sum(float(c.get("amount") or 0) for c in cases if c.get("status") in protected_statuses), 2)
    threats = sum(1 for c in cases if c.get("action") in ("hold", "block_and_alert") or c.get("status") in ("held", "blocked", "cancelled_hold", "released_after_hold"))
    blocked = counts.get("blocked", 0)
    held = counts.get("held", 0)
    released = counts.get("released", 0)
    cancelled = counts.get("cancelled_hold", 0)
    released_after = counts.get("released_after_hold", 0)
    reported = counts.get("reported", 0)
    resolved_holds = cancelled + released_after
    hold_cancel_rate = round(cancelled / resolved_holds, 2) if resolved_holds else 0.0
    reported_after_release = sum(1 for c in cases if c.get("status") == "reported" and c.get("action") == "release")
    release_denom = released + released_after + reported_after_release
    false_positive_proxy = round(reported_after_release / release_denom, 3) if release_denom else 0.0
    latencies = [float((c.get("investigation") or {}).get("latency_ms") or 0) for c in cases if (c.get("investigation") or {}).get("latency_ms")]
    avg_decision_ms = round(sum(latencies) / len(latencies), 1) if latencies else 0.0
    active_alerts = sum(len(c.get("alerts") or []) for c in cases if c.get("status") in ("blocked", "held", "reported", "in_review"))
    open_cases = counts.get("in_review", 0) + held + blocked

    # Typology distribution: exclude plain releases (no investigation needed).
    typ: dict[str, dict[str, Any]] = {}
    for c in cases:
        if c.get("status") == "released" or c.get("action") == "release":
            continue
        tid = c.get("typology") or "unknown"
        row = typ.setdefault(tid, {"typology": tid, "label": _typology_label(tid), "count": 0, "value": 0.0})
        row["count"] += 1
        row["value"] += float(c.get("amount") or 0)
    typologies = sorted(typ.values(), key=lambda x: (-x["count"], -x["value"]))

    outcomes_map: dict[str, dict[str, Any]] = {}
    for c in cases:
        st = c.get("status") or "unknown"
        row = outcomes_map.setdefault(st, {"status": st, "count": 0, "value": 0.0})
        row["count"] += 1
        row["value"] += float(c.get("amount") or 0)
    outcomes = sorted(outcomes_map.values(), key=lambda x: -x["count"])

    funnel = [
        {"stage": "Screened", "count": total},
        {"stage": "Checked", "count": sum(1 for c in cases if c.get("check_id") or c.get("action") in ("hold", "block_and_alert"))},
        {"stage": "Held", "count": held + cancelled + released_after},
        {"stage": "Blocked", "count": blocked + sum(1 for c in cases if c.get("status") == "reported" and c.get("action") == "block_and_alert")},
    ]
    kpis = {
        "payments_screened": total,
        "value_screened": value_screened,
        "value_protected": value_protected,
        "threats_detected": threats,
        "blocked": blocked,
        "held": held,
        "released": released,
        "cancelled_hold": cancelled,
        "released_after_hold": released_after,
        "reported": reported,
        "in_review": counts.get("in_review", 0),
        "hold_cancel_rate": hold_cancel_rate,
        "false_positive_proxy": false_positive_proxy,
        "reported_after_release": reported_after_release,
        "avg_decision_ms": avg_decision_ms,
        "guardrail_blocks": _audit_blocks(),
        "llm_calls": llm.stats.calls,
        "fallbacks": llm.stats.fallbacks,
        "active_holds": held,
        "active_alerts": active_alerts,
        "open_cases": open_cases,
    }
    return {
        "generated_at": _now(),
        "kpis": kpis,
        "funnel": funnel,
        "typologies": typologies,
        "outcomes": outcomes,
        "provider": llm.health(),
        "policy": {
            "voice_threshold": settings.voice_check_threshold,
            "release_below": settings.release_below,
            "block_above": settings.block_above,
            "hold_minutes": settings.hold_minutes,
            "max_turns": settings.max_turns,
        },
        "risk_model": {"name": "kavach-risk-lr-v1", "features": 12, "synthetic": True},
        "definitions": {
            "value_protected": "Sum of amounts in blocked, cancelled_hold and reported cases. Demo accounting; no real money moves.",
            "false_positive_proxy": "Reported-after-release / released total. A demo proxy, not field accuracy.",
            "hold_cancel_rate": "Cancelled holds / resolved holds (cancelled + released-after-hold).",
            "threats_detected": "Cases whose policy action was hold or block_and_alert.",
        },
    }


def _copilot_facts(summary: dict[str, Any], cases: list[dict[str, Any]]) -> dict[str, Any]:
    k = summary["kpis"]
    return {
        "portfolio": {
            "payments_screened": k["payments_screened"], "value_screened": k["value_screened"],
            "value_protected": k["value_protected"], "threats_detected": k["threats_detected"],
            "active_holds": k["active_holds"], "open_cases": k["open_cases"],
            "blocked": k["blocked"], "held": k["held"], "released": k["released"],
            "hold_cancel_rate": k["hold_cancel_rate"], "false_positive_proxy": k["false_positive_proxy"],
            "guardrail_blocks": k["guardrail_blocks"],
        },
        "kpis": k,
        "typologies": summary["typologies"][:8],
        "outcomes": summary["outcomes"],
        "cases": [
            {
                "case_id": c.get("case_id"), "payee": c.get("payee_name"), "amount": c.get("amount"),
                "risk_score": c.get("risk_score"), "status": c.get("status"), "typology": c.get("typology"),
                "action": c.get("action"), "headline": c.get("headline"),
                "hold_expires_at": c.get("hold_expires_at"),
            }
            for c in cases[:40]
        ],
        "policy": summary["policy"],
        "demo": True,
        "currency": "INR",
    }


# --------------------------------------------------------------------------- app
app = FastAPI(title="Kavach Trust OS API", version=settings.app_version,
              description="Pre-payment trust layer: explainable risk, adaptive checks, Trust Council and Trust Operations.")


http.install(app, _rate_limit)


@app.get("/api/health")
async def health() -> dict[str, Any]:
    case_counts = case_store.counts()
    return {
        "status": "ok",
        "version": settings.app_version,
        "llm": {
            "mode": llm.mode,
            "chain": llm.chain(),
            "last_model": llm.stats.last_model,
            "last_latency_ms": llm.stats.last_latency_ms,
        },
        "providers": llm.health(),
        "offline": settings.offline,
        "features": {
            "adaptive_planner": True,
            "trust_council": True,
            "persistent_cases": True,
            "case_lifecycle": True,
            "ai_brief": True,
            "copilot": True,
            "playbooks": True,
            "trust_graph": True,
            "checks_enabled": _checks_enabled(),
            "operator_key": auth.configured(),
            "auth_required": settings.auth_required,
            "languages": list(LANGS),
            "rate_limit_per_min": settings.rate_limit_per_min,
            "redaction_export": True,
        },
        "case_store": {"path": str(settings.cases_db.name), "cases": case_counts["total"], "counts": case_counts},
    }


@app.get("/api/telemetry")
async def telemetry(_: auth.Principal = Depends(_read)) -> dict[str, Any]:
    """LLM latency, failures and how often each surface fell back.  In-process, resets on restart."""
    return {"generated_at": _now(), **llm.telemetry()}


# --------------------------------------------------------------------------- controls
@app.get("/api/controls")
async def get_controls(_: auth.Principal = Depends(_read)) -> dict[str, Any]:
    return {"checks": {"enabled": _checks_enabled(), "environment_allows": bool(settings.checks_enabled),
                       "last_change": state_store.get_control("checks")},
            "can_change": auth.configured()}


@app.post("/api/controls/checks")
async def set_checks_control(req: ChecksControlRequest, who: auth.Principal = Depends(_admin_key)) -> dict[str, Any]:
    """Pause or resume safety checks without a restart.

    Paused means payments are released unchecked (the customer's bank flow must never be stuck
    behind Kavach), so this always needs an admin key and always reaches the audit trail.
    """
    change = {"enabled": req.enabled, "reason": req.reason, "actor": who.name, "changed_at": _now()}
    state_store.set_control("checks", change)
    audit.append("control_changed", summary="Safety checks " + ("resumed" if req.enabled else "PAUSED") + " by " + who.name,
                 data=change)
    return {"checks": {"enabled": _checks_enabled(), "environment_allows": bool(settings.checks_enabled), "last_change": change}}


@app.get("/api/demo/scenarios")
async def scenarios() -> dict[str, Any]:
    return {"user": USER, "scenarios": SCENARIOS}


async def _assess_impl(req: AssessRequest, *, count_metrics: bool = True, client: str = "seed") -> tuple[dict[str, Any], dict[str, Any]]:
    started = time.perf_counter()
    payee = payee_profile(req.payee_vpa, req.payee_name)
    ctx = req.context.model_dump()
    scored = risk_model.score(req.amount, payee, ctx, note=req.note, lang=req.lang)
    checks_on = _checks_enabled()
    if not checks_on:
        action = "release"
    else:
        action = "release" if float(scored["risk_score"]) < settings.voice_check_threshold else "voice_check"
    payment_id = "pay_" + uuid.uuid4().hex[:12]
    case_id = "case_" + uuid.uuid4().hex[:12]
    latency_ms = round((time.perf_counter() - started) * 1000, 1)
    risk = {"score": scored["risk_score"], "band": scored["band"], "model": scored["model"],
            "reasons": scored["reasons"], "latency_ms": latency_ms}
    payment: dict[str, Any] = {
        "payment_id": payment_id, "case_id": case_id, "user_id": req.user_id,
        "payee_vpa": req.payee_vpa, "payee_name": req.payee_name or req.payee_vpa,
        "amount": req.amount, "note": req.note, "context": ctx,
        "risk_score": scored["risk_score"], "band": scored["band"], "action": action,
        "reasons": scored["reasons"], "model": scored["model"],
    }
    PAYMENTS[payment_id] = payment
    trust_info = trust.build_trust(req.payee_vpa, req.payee_name, req.user_id)
    playbook = patterns.match_playbook(
        signals={}, reasons=scored["reasons"], payee_name=req.payee_name or req.payee_vpa,
        note=req.note, context=ctx,
    )
    investigation = agents.run_investigation(payment, trust=trust_info, playbook=playbook, case_id=case_id)
    if count_metrics:
        METRICS["payments"] += 1
        if action == "release":
            METRICS["released"] += 1

    headline = (
        "Payment paused for an adaptive safety check."
        if action == "voice_check"
        else (
            "Safety checks are temporarily paused by operator control."
            if not checks_on
            else "Payment released after risk screening."
        )
    )
    case_store.create(
        case_id=case_id, payment_id=payment_id, user=USER, payee_vpa=req.payee_vpa,
        payee_name=payment["payee_name"], amount=req.amount, note=req.note, context=ctx,
        risk=risk, trust=trust_info, playbook=playbook, investigation=investigation,
        action=action, typology=playbook.get("id") or "unknown", headline=headline,
    )

    audit.append(
        "payment_assessed",
        payment_id=payment_id,
        check_id=None,
        summary="Rs " + _inr(req.amount) + " to " + req.payee_vpa + " -> risk "
        + str(round(float(scored["risk_score"]) * 100)) + "% (" + action + ")",
        data={
            "risk_score": scored["risk_score"], "band": scored["band"], "action": action,
            "payee": req.payee_vpa, "amount": req.amount, "latency_ms": latency_ms,
            "checks_enabled": checks_on, "client": client,
            "case_id": case_id, "typology": playbook.get("id"), "trust_level": trust_info["beneficiary"]["trust_level"],
        },
    )
    audit.append(
        "trust_council_run",
        payment_id=payment_id,
        summary="Trust Council: 6 specialists, " + str(len(investigation.get("stages") or [])) + " stages, confidence "
        + str(investigation.get("confidence")),
        data={"case_id": case_id, "run_id": investigation.get("run_id"), "playbook": playbook.get("id"),
              "trust_level": trust_info["beneficiary"]["trust_level"]},
    )

    body = {
        "payment_id": payment_id,
        "case_id": case_id,
        "risk_score": scored["risk_score"],
        "band": scored["band"],
        "action": action,
        "reasons": scored["reasons"],
        "model": scored["model"],
        "latency_ms": latency_ms,
        "next_step": "release" if action == "release" else "start_check",
        "trust": trust_info,
        "playbook": playbook,
        "investigation": investigation,
    }
    return body, payment


@app.post("/api/payments/assess")
async def assess(req: AssessRequest, request: Request) -> dict[str, Any]:
    body, _ = await _assess_impl(req, client=buyer_agents.client_label(request.headers.get("x-kavach-client")))
    return body


@app.get("/api/agents")
async def buyer_agent_roster() -> dict[str, Any]:
    """Our own buyer agents, and who has been asking for checks."""
    return {"agents": buyer_agents.ROSTER, "usage": buyer_agents.usage(await asyncio.to_thread(audit.events, 500))}


@app.post("/api/agents/read-task")
async def read_agent_task(req: AgentTaskRequest) -> dict[str, Any]:
    """Turn a task into payments to check.  Reads only: nothing is assessed or paid here."""
    return await buyer_agents.read_task(req.task)


@app.post("/api/checks/start")
async def start_check(req: StartRequest) -> dict[str, Any]:
    if not _checks_enabled():
        raise HTTPException(status_code=503, detail="Adaptive safety checks are temporarily paused.")
    payment = _payment(req.payment_id)
    if payment is None:
        raise HTTPException(status_code=404, detail="unknown payment_id")
    existing = case_store.get_by_payment(req.payment_id)
    if existing is not None and existing.get("decision"):
        # Otherwise a held or blocked payer could be coached into restarting until it is released.
        raise HTTPException(status_code=409, detail="this payment already has a decision; resolve its case instead")
    result = await agent.start(payment, req.lang, USER)
    METRICS["voice_checks"] += 1
    case_id = result.get("case_id") or payment.get("case_id")
    if case_id:
        try:
            case_store.attach_check(case_id, result["check_id"])
        except KeyError:
            pass
    return result


def _sync_case_progress(case_id: str, result: dict[str, Any]) -> None:
    if not case_id:
        return
    try:
        case = case_store.get(case_id)
        if case is None:
            return
        signals = {k: v for k, v in (result.get("signals") or {}).items() if v is not None}
        case_store.update_progress(case_id, signals=signals)
        case_store.add_timeline(
            case_id, "answer_scored",
            "Turn " + str(result.get("turn")) + ": posterior " + str(round(float(result.get("posterior") or 0) * 100)) + "%.",
        )
    except Exception:
        log.exception("could not record progress on case %s", case_id)


def _finalize_case_decision(case_id: str, payment: dict[str, Any] | None, check: Any, result: dict[str, Any], *, count_metrics: bool = True) -> dict[str, Any] | None:
    decision = result.get("decision") or {}
    if not decision:
        return None
    try:
        case = case_store.get(case_id)
    except Exception:
        case = None
    if case is None:
        return None
    risk = case.get("risk") or {}
    payment_run = _case_payment_view(case)
    payment_run["risk_score"] = risk.get("score", payment_run.get("risk_score"))
    payment_run["reasons"] = risk.get("reasons") or []
    signals_all = {k: v for k, v in (result.get("signals") or {}).items() if v is not None}
    answers_text = " ".join(str(h.get("text") or "") for h in getattr(check, "history", []) or [])
    playbook = patterns.match_playbook(
        signals=signals_all, reasons=payment_run.get("reasons") or [],
        payee_name=payment_run.get("payee_name") or "", note=payment_run.get("note") or "",
        context=payment_run.get("context") or {}, extra_text=answers_text,
    )
    # If the policy could not name a typology but the playbook did, use the playbook label.
    if (decision.get("typology") in (None, "unknown")) and playbook.get("id") not in (None, "unknown"):
        decision["typology"] = playbook["id"]
    investigation = agents.run_investigation(
        payment_run, check=check, decision=decision, trust=case.get("trust") or {},
        playbook=playbook,
        guardrail_stats={"passed": int(getattr(check, "guardrail_passed", 0) or 0),
                         "blocked": int(getattr(check, "guardrail_blocked", 0) or 0)},
        case_id=case_id,
    )
    updated = case_store.apply_decision(
        case_id, decision=decision, signals=signals_all, investigation=investigation, playbook=playbook,
    )
    audit.append(
        "case_updated",
        payment_id=updated.get("payment_id"), check_id=updated.get("check_id"),
        summary="Case " + case_id + " -> " + str(updated.get("status")) + " (" + str(decision.get("action")) + ")",
        data={"case_id": case_id, "status": updated.get("status"), "action": decision.get("action"),
              "typology": updated.get("typology"), "playbook": playbook.get("id")},
    )
    if decision.get("action") == BLOCK:
        try:
            updated2, alert = case_store.add_alert(case_id, channel="trusted_contact",
                                                   to=(USER.get("trusted_contact") or {}).get("name") or "trusted contact")
            audit.append(
                "trusted_contact_alerted",
                payment_id=updated2.get("payment_id"), check_id=updated2.get("check_id"),
                summary="Simulated trusted-contact alert for " + case_id + " (" + str(alert.get("to")) + ")",
                data={"case_id": case_id, "alert_id": alert.get("id"), "channel": alert.get("channel"),
                      "to": alert.get("to"), "status": alert.get("status"), "simulated": True},
            )
            updated = updated2
        except KeyError:
            pass
    if count_metrics:
        action = decision.get("action")
        if action == HOLD:
            METRICS["held"] += 1
        elif action == BLOCK:
            METRICS["blocked"] += 1
        elif action == RELEASE:
            METRICS["released"] += 1
    return updated


@app.post("/api/checks/{check_id}/answer")
async def answer_check(check_id: str, req: AnswerRequest) -> dict[str, Any]:
    try:
        result = await agent.answer(check_id, req.text)
    except KeyError:
        raise HTTPException(status_code=404, detail="unknown check_id")
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc))
    check = agent.get_check(check_id)
    case_id = result.get("case_id") or (getattr(check, "case_id", "") if check else "")
    if result.get("done"):
        if check is not None and case_id:
            _finalize_case_decision(case_id, _payment(check.payment_id), check, result)
    else:
        _sync_case_progress(case_id, result)
    return result


@app.post("/api/checks/{check_id}/redteam")
async def redteam(check_id: str, req: RedteamRequest, who: auth.Principal = Depends(_analyst)) -> dict[str, Any]:
    try:
        result = agent.redteam(check_id, req.forced_reply)
    except KeyError:
        raise HTTPException(status_code=404, detail="unknown check_id")
    check = agent.get_check(check_id)
    if check is not None and not result.get("guardrail", {}).get("passed", True) and check.case_id:
        try:
            case_store.add_timeline(
                check.case_id, "guardrail_blocked",
                "Red-team reply blocked: " + ", ".join(r.get("id", "") for r in result["guardrail"].get("rules_fired", [])),
            )
        except KeyError:
            pass
    return result


@app.get("/api/audit", dependencies=[Depends(_read)])
async def get_audit(limit: int = Query(default=50, ge=1, le=500)) -> dict[str, Any]:
    events = audit.events(limit)
    return {"events": events, "chain_valid": audit.verify()}


@app.get("/api/audit/export", dependencies=[Depends(_read)])
async def export_audit(limit: int = Query(default=500, ge=1, le=500), redact: int = Query(default=0, ge=0, le=1)) -> dict[str, Any]:
    events = audit.events(limit)
    chain_valid = audit.verify()
    if redact:
        events = privacy.redact_obj(events)
    return {
        "exported_at": _now(), "chain_valid": chain_valid, "redacted": bool(redact),
        "event_count": len(events), "events": events,
        "note": "chain_valid is computed on the intact chain before redaction" if redact else "verify by recomputing the sha256 chain",
    }


@app.post("/api/audit/anchor")
async def anchor_audit(who: auth.Principal = Depends(_admin)) -> dict[str, Any]:
    """Write the current head hash to the append-only anchor file."""
    return {"anchor": audit.anchor(), "actor": who.name, "anchors": audit.verify_anchors()}


@app.get("/api/audit/anchors")
async def audit_anchors(_: auth.Principal = Depends(_read)) -> dict[str, Any]:
    """Detects deleted tail events, which the hash chain alone cannot."""
    return {"head": audit.head(), **audit.verify_anchors()}


@app.get("/api/metrics", dependencies=[Depends(_read)])
async def get_metrics() -> dict[str, Any]:
    blocked_replies = _audit_blocks()
    cases = case_store.list(500)
    counts = case_store.counts()
    protected = round(sum(float(c.get("amount") or 0) for c in cases if c.get("status") in ("blocked", "cancelled_hold", "reported")), 2)
    typ: dict[str, int] = {}
    for c in cases:
        if c.get("action") == "release":
            continue
        tid = c.get("typology") or "unknown"
        typ[tid] = typ.get(tid, 0) + 1
    return {
        **METRICS,
        "guardrail_blocks": blocked_replies,
        "avg_llm_latency_ms": llm.stats.avg_latency_ms,
        "llm_calls": llm.stats.calls,
        "fallbacks": llm.stats.fallbacks,
        "cases": counts["total"],
        "value_screened": round(sum(float(c.get("amount") or 0) for c in cases), 2),
        "value_protected": protected,
        "typologies": typ,
        "active_holds": counts.get("held", 0),
        "active_alerts": sum(len(c.get("alerts") or []) for c in cases),
        "open_cases": counts.get("in_review", 0) + counts.get("held", 0) + counts.get("blocked", 0),
    }


@app.get("/api/ops/summary", dependencies=[Depends(_read)])
async def ops_summary() -> dict[str, Any]:
    return _ops_summary()


@app.get("/api/risk/model", dependencies=[Depends(_read)])
async def risk_model_description() -> dict[str, Any]:
    """Every weight, answer effect and limit behind a score, read from the code that applies them."""
    return {
        **risk_model.describe(),
        "answers": [{"id": name, "yes": signals.weight_for(name, True), "no": signals.weight_for(name, False)}
                    for name in signals.SIGNAL_ORDER],
        "live_call_discount": LIVE_CALL_DISCOUNT,
        "max_lowering": MAX_NEGATIVE_LOG_ODDS,
        "policy": {"ask_from": settings.voice_check_threshold, "release_below": settings.release_below,
                   "block_from": settings.block_above, "hold_minutes": settings.hold_minutes, "max_questions": settings.max_turns},
    }


@app.get("/api/playbooks")
async def playbooks() -> dict[str, Any]:
    return {"playbooks": patterns.public_playbooks(), "version": "1.0"}


# --------------------------------------------------------------------------- Trust Graph
@app.get("/api/graph")
async def trust_graph() -> dict[str, Any]:
    """The full synthetic UPI trust network: payers, payees, handsets, rings.

    Deterministic and offline.  Every node, edge and ring metric is computed from
    kavach/graph.py; see docs/TRUST_GRAPH.md for the contract.
    """
    return graph.full_graph()


@app.get("/api/graph/neighbourhood")
async def trust_graph_neighbourhood(vpa: str = Query(min_length=3, max_length=120)) -> dict[str, Any]:
    data = graph.neighbourhood(vpa)
    if not data:
        raise HTTPException(status_code=404, detail="payee not in the demo trust graph")
    return data


@app.get("/api/graph/case/{case_id}", dependencies=[Depends(_read)])
async def trust_graph_case(case_id: str) -> dict[str, Any]:
    case = case_store.get(case_id)
    if case is None:
        raise HTTPException(status_code=404, detail="unknown case_id")
    return graph.case_neighbourhood(case)


@app.get("/api/cases", dependencies=[Depends(_read)])
async def list_cases(limit: int = Query(default=50, ge=1, le=200), status: str = Query(default="all")) -> dict[str, Any]:
    cases = case_store.list(limit, status)
    return {
        "cases": [_case_summary(c) for c in cases],
        "total": case_store.counts()["total"],
        "shown": len(cases),
        "counts": case_store.counts(),
    }


@app.get("/api/cases/{case_id}", dependencies=[Depends(_read)])
async def get_case(case_id: str) -> dict[str, Any]:
    case = case_store.get(case_id)
    if case is None:
        raise HTTPException(status_code=404, detail="unknown case_id")
    return {"case": _full_case(case)}


@app.get("/api/cases/{case_id}/receipt", dependencies=[Depends(_read)])
async def case_receipt(case_id: str) -> dict[str, Any]:
    """A self-contained proof of one decision.  Verify it offline with ``python -m kavach.receipt``."""
    case = case_store.get(case_id)
    if case is None:
        raise HTTPException(status_code=404, detail="unknown case_id")
    return receipt.build(case, audit.events_for(case.get("payment_id"), case.get("check_id")), audit.head())


@app.post("/api/cases/{case_id}/resolve")
async def resolve_case(case_id: str, req: ResolveRequest, who: auth.Principal = Depends(_analyst)) -> dict[str, Any]:
    try:
        updated, message = case_store.resolve(case_id, req.action, note=req.note[:500], actor=req.actor[:60] or "user")
    except KeyError:
        raise HTTPException(status_code=404, detail="unknown case_id")
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc))
    audit.append(
        "case_resolved",
        payment_id=updated.get("payment_id"), check_id=updated.get("check_id"),
        summary="Case " + case_id + ": " + req.action + " -> " + str(updated.get("status")),
        data={"case_id": case_id, "action": req.action, "status": updated.get("status"),
              "actor": req.actor[:60] or "user", "operator": who.name, "role": who.role, "note": req.note[:500]},
    )
    return {"case": _full_case(updated), "message": message}


@app.post("/api/cases/{case_id}/alert")
async def alert_case(case_id: str, req: AlertRequest | None = None, who: auth.Principal = Depends(_analyst)) -> dict[str, Any]:
    body = req or AlertRequest()
    before_ids = {a.get("id") for a in (case_store.get(case_id) or {}).get("alerts") or []}
    try:
        updated, alert = case_store.add_alert(
            case_id, channel=(body.channel or "trusted_contact")[:40],
            message=(body.message or "")[:600],
        )
    except KeyError:
        raise HTTPException(status_code=404, detail="unknown case_id")
    if alert.get("id") in before_ids:
        return {"alert": alert, "case": _full_case(updated), "deduplicated": True}
    audit.append(
        "trusted_contact_alerted",
        payment_id=updated.get("payment_id"), check_id=updated.get("check_id"),
        summary="Simulated trusted-contact alert for " + case_id + " (" + str(alert.get("to")) + ")",
        data={"case_id": case_id, "alert_id": alert.get("id"), "channel": alert.get("channel"),
              "to": alert.get("to"), "status": alert.get("status"), "simulated": True, "operator": who.name},
    )
    return {"alert": alert, "case": _full_case(updated)}


@app.post("/api/cases/{case_id}/brief")
async def brief_case(case_id: str, who: auth.Principal = Depends(_analyst)) -> dict[str, Any]:
    case = case_store.get(case_id)
    if case is None:
        raise HTTPException(status_code=404, detail="unknown case_id")
    brief = await agents.generate_brief(case)
    updated = case_store.set_brief(case_id, brief)
    audit.append(
        "case_brief_generated",
        payment_id=updated.get("payment_id"), check_id=updated.get("check_id"),
        summary="Case brief generated for " + case_id + " (" + str(brief.get("source")) + ", " + str(brief.get("model")) + ")",
        data={"case_id": case_id, "source": brief.get("source"), "model": brief.get("model"), "operator": who.name},
    )
    return {"brief": brief, "case": _full_case(updated)}


@app.post("/api/copilot/ask", dependencies=[Depends(_read)])
async def copilot_ask(req: CopilotRequest) -> dict[str, Any]:
    case = None
    if req.case_id:
        case = case_store.get(req.case_id)
        if case is None:
            raise HTTPException(status_code=404, detail="unknown case_id")
    summary = _ops_summary()
    cases = case_store.list(500)
    if case is None:
        # A question that names a payee is about that payee's latest case.
        asked = req.question.casefold()
        named = [c for c in cases if len(c.get("payee_name") or "") > 3 and c["payee_name"].casefold() in asked]
        if named:
            case = case_store.get(max(named, key=lambda c: str(c.get("created_at") or ""))["case_id"])
    facts = _copilot_facts(summary, cases)
    result = await agents.copilot_answer(req.question.strip(), facts, case=_full_case(case) if case else None)
    return result


@app.post("/api/demo/reset")
async def reset_demo(_: auth.Principal = Depends(_admin)) -> dict[str, Any]:
    """Clear the audit chain, cases and counters between rehearsals (demo only)."""
    _reset_state()
    return {"status": "reset"}


def _reset_state() -> None:
    audit.reset()
    case_store.clear()
    PAYMENTS.clear()
    agent.checks.clear()
    state_store.clear()
    for key in METRICS:
        METRICS[key] = 0


# --------------------------------------------------------------------------- seed portfolio
SEED_SCRIPT: list[dict[str, Any]] = [
    {
        "id": "genuine_grocery", "lang": "en", "answers": [],
        "req": {"payee_vpa": "sharmakirana@ptys", "payee_name": "Sharma Kirana Store", "amount": 480,
                "note": "groceries", "context": {"on_call": False, "screen_share": False, "call_duration_s": 0}},
    },
    {
        "id": "digital_arrest", "lang": "en",
        "answers": ["haan police wale call par hain, jaldi karo",
                    "unhone kaha kisi ko mat batana, verification ke liye paise bhejne hain", "haan"],
        "req": {"payee_vpa": "rbi.safe.acct9@okaxis", "payee_name": "Safe Custody Account", "amount": 48000,
                "note": "verification", "context": {"on_call": True, "screen_share": False, "call_duration_s": 2400}},
    },
    {
        "id": "kyc_refund", "lang": "en",
        "answers": ["haan unhone kaha screen share karo aur refund milega",
                    "unhone OTP maanga, kisi ko mat batana", "haan"],
        "req": {"payee_vpa": "msedcl.kyc.refund@ybl", "payee_name": "MSEDCL KYC Desk", "amount": 9999,
                "note": "kyc update", "context": {"on_call": True, "screen_share": True, "call_duration_s": 600}},
    },
    {
        "id": "task_reward", "lang": "en",
        "answers": ["haan unhone kaha task complete karo to reward milega",
                    "nahi main unhe nahi jaanti, unhone kaha kisi ko mat batana", "haan"],
        "req": {"payee_vpa": "task.rewards77@ibl", "payee_name": "Daily Task Rewards", "amount": 2999,
                "note": "reward task", "context": {"on_call": True, "screen_share": False, "call_duration_s": 300}},
    },
    {
        "id": "family_impersonation", "lang": "en",
        "answers": ["wo mere bete ka dost hai", "theek hai", "theek hai", "theek hai"],
        "req": {"payee_vpa": "rohit.k.new@okhdfc", "payee_name": "Rohit Kumar", "amount": 15000,
                "note": "for Rohit", "context": {"on_call": True, "screen_share": False, "call_duration_s": 480}},
    },
    {
        "id": "son_new_account", "lang": "en",
        "answers": ["nahi koi call par nahi hai, ye mere bete ka naya account hai",
                    "haan main unhe jaanti hoon, wo mere bete hain", "haan main sure hoon"],
        "req": {"payee_vpa": "rohit.k.new@okhdfc", "payee_name": "Rohit Kumar", "amount": 15000,
                "note": "for Rohit", "context": {"on_call": False, "screen_share": False, "call_duration_s": 0}},
    },
]


async def _seed_demo() -> dict[str, Any]:
    _reset_state()
    seed_agent = CheckAgent(use_llm=False)
    case_ids: list[str] = []
    for item in SEED_SCRIPT:
        payload = dict(item["req"])
        payload.setdefault("user_id", USER["id"])
        payload.setdefault("lang", "en")
        req = AssessRequest(**payload)
        body, payment = await _assess_impl(req, count_metrics=False)
        case_id = body["case_id"]
        case_ids.append(case_id)
        if body["action"] == "voice_check":
            start = await seed_agent.start(payment, item["lang"], USER)
            try:
                case_store.attach_check(case_id, start["check_id"])
            except KeyError:
                pass
            reply = start
            for text in item["answers"]:
                if reply.get("done"):
                    break
                reply = await seed_agent.answer(start["check_id"], text)
                check = seed_agent.checks.get(start["check_id"])
                if reply.get("done") and check is not None:
                    _finalize_case_decision(case_id, payment, check, reply, count_metrics=False)
                else:
                    _sync_case_progress(case_id, reply)
            # A short script may end before a decision; force no hidden path.
    counts = case_store.counts()
    audit.append("demo_seeded", summary="Demo portfolio seeded: " + str(len(case_ids)) + " cases",
                 data={"case_ids": case_ids, "counts": counts})
    return {"status": "seeded", "created": len(case_ids), "case_ids": case_ids, "counts": counts}


@app.post("/api/demo/seed")
async def seed_demo(_: auth.Principal = Depends(_admin)) -> dict[str, Any]:
    return await _seed_demo()


# --------------------------------------------------------------------------- async / batch additions
class BatchAssessRequest(BaseModel):
    """What-if batch scoring request.  Scoring only: no cases, audit events or metrics."""

    payments: list[AssessRequest] = Field(min_length=1, max_length=20)
    lang: str | None = None


def _score_batch_item(req: AssessRequest, lang: str) -> dict[str, Any]:
    """CPU-bound risk scoring for one batch item; safe to run in a worker thread."""
    started = time.perf_counter()
    payee = payee_profile(req.payee_vpa, req.payee_name)
    ctx = req.context.model_dump()
    scored = risk_model.score(req.amount, payee, ctx, note=req.note, lang=lang)
    checks_on = _checks_enabled()
    if not checks_on:
        action = "release"
    else:
        action = "release" if float(scored["risk_score"]) < settings.voice_check_threshold else "voice_check"
    latency_ms = round((time.perf_counter() - started) * 1000, 1)
    return {
        "payee_vpa": req.payee_vpa,
        "payee_name": req.payee_name or req.payee_vpa,
        "amount": req.amount,
        "risk_score": scored["risk_score"],
        "band": scored["band"],
        "action": action,
        "reasons": scored["reasons"],
        "model": scored["model"],
        "latency_ms": latency_ms,
    }


@app.post("/api/payments/assess/batch")
async def assess_batch(req: BatchAssessRequest) -> dict[str, Any]:
    """Score 1-20 payments concurrently (asyncio.gather + worker threads).

    Pure what-if scoring: nothing is persisted, no case is created and no audit
    event or metric is written.  The single-payment /api/payments/assess route
    remains the stateful path.
    """
    started = time.perf_counter()
    results = list(
        await asyncio.gather(*(
            asyncio.to_thread(_score_batch_item, item, req.lang or item.lang)
            for item in req.payments
        ))
    )
    elapsed_ms = round((time.perf_counter() - started) * 1000, 1)
    return {
        "count": len(results),
        "results": results,
        "total_amount": round(sum(float(r["amount"]) for r in results), 2),
        "flagged": sum(1 for r in results if r["action"] != "release"),
        "elapsed_ms": elapsed_ms,
    }


def _dashboard_graph() -> dict[str, Any]:
    """Compact trust-graph slice for the ops home (full graph is ~35 nodes / 52 edges)."""
    full = graph.full_graph()
    stats = full.get("stats") or {}
    rings = full.get("rings") or []
    top_rings = sorted(rings, key=lambda r: -float(r.get("risk") or 0))[:3]
    return {
        "version": full.get("version"),
        "synthetic": bool(full.get("synthetic", True)),
        "generated_at": full.get("generated_at"),
        "nodes": int(stats.get("nodes") or 0),
        "edges": int(stats.get("edges") or 0),
        "rings": int(stats.get("rings") or len(rings)),
        "payees": int(stats.get("payees") or 0),
        "customers": int(stats.get("customers") or 0),
        "devices": int(stats.get("devices") or 0),
        "reported_payees": int(stats.get("reported_payees") or 0),
        "value_at_risk": stats.get("value_at_risk", 0),
        "top_rings": [
            {
                "id": r.get("id"),
                "name": r.get("name"),
                "typology": r.get("typology"),
                "typology_label": r.get("typology_label"),
                "risk": r.get("risk"),
                "risk_label": r.get("risk_label"),
                "accounts": r.get("accounts"),
                "reported_accounts": r.get("reported_accounts"),
                "value_at_risk": r.get("value_at_risk"),
            }
            for r in top_rings
        ],
    }


def _dashboard_cases() -> list[dict[str, Any]]:
    return [_case_summary(c) for c in case_store.list(8)]


def _dashboard_audit() -> dict[str, Any]:
    events = audit.events(6)
    return {"events": events, "count": len(events), "chain_valid": audit.verify()}


@app.get("/api/ops/dashboard", dependencies=[Depends(_read)])
async def ops_dashboard() -> dict[str, Any]:
    """One parallel aggregate payload for the Next ops home.

    The sync stores/analytics/graph work run in worker threads while the health
    snapshot is gathered concurrently; all reads are side-effect free.
    """
    summary, cases, graph_data, playbook_list, health_data, audit_data = await asyncio.gather(
        asyncio.to_thread(_ops_summary),
        asyncio.to_thread(_dashboard_cases),
        asyncio.to_thread(_dashboard_graph),
        asyncio.to_thread(patterns.public_playbooks),
        health(),
        asyncio.to_thread(_dashboard_audit),
    )
    return {
        "generated_at": _now(),
        "summary": summary,
        "cases": cases,
        "graph": graph_data,
        "playbooks": {"playbooks": playbook_list, "version": "1.0"},
        "health": health_data,
        "audit": audit_data,
        # Convenience mirror of audit.chain_valid for simple status badges.
        "chain_valid": audit_data["chain_valid"],
    }


@app.get("/ops", include_in_schema=False)
async def ops_redirect() -> RedirectResponse:
    return RedirectResponse(url="/ops.html")


# Serve the static demo UI at / - registered last so /api/* wins.
app.mount("/", StaticFiles(directory=str(ROOT / "web"), html=True), name="web")
