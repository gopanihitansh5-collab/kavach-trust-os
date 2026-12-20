"""Voice sessions: one short spoken safety check, with conversation memory.

Each session wraps the same CheckAgent the HTTP demo uses, so the voice path and the text path
share the risk model, the signal weights, the guardrail, the decision policy and the audit chain.
What the voice layer adds is speech in and speech out, plus a full transcript for the panel.
"""
from __future__ import annotations

import time
import uuid
from dataclasses import dataclass, field
from typing import Any

from kavach.agent import CheckAgent
from . import voxgate
from kavach.config import settings
from kavach.privacy import redact_credentials
from kavach.risk import payee_profile, risk_model

SCENARIOS: dict[str, dict[str, Any]] = {
    "digital_arrest": {
        "payee_vpa": "rbi.safe.acct9@okaxis", "payee_name": "Safe Custody Account",
        "amount": 48000, "note": "verification",
        "context": {"on_call": True, "screen_share": False, "call_duration_s": 2400},
    },
    "kyc_refund": {
        "payee_vpa": "msedcl.kyc.refund@ybl", "payee_name": "MSEDCL KYC Desk",
        "amount": 9999, "note": "kyc update",
        "context": {"on_call": True, "screen_share": True, "call_duration_s": 600},
    },
    "son_new_account": {
        "payee_vpa": "rohit.k.new@okhdfc", "payee_name": "Rohit Kumar",
        "amount": 15000, "note": "for Rohit",
        "context": {"on_call": False, "screen_share": False, "call_duration_s": 0},
    },
    "genuine_grocery": {
        "payee_vpa": "sharmakirana@ptys", "payee_name": "Sharma Kirana Store",
        "amount": 480, "note": "groceries",
        "context": {"on_call": False, "screen_share": False, "call_duration_s": 0},
    },
}

USER = {
    "id": "u_kamla", "name": "Kamla Devi", "name_hi": "कमला देवी",
    "age": 67, "city": "Nashik", "lang": "hi",
    "trusted_contact": {"name": "Rohit (son)", "phone": "+91-98xxxx1234"},
}


@dataclass
class VoiceSession:
    session_id: str
    lang: str
    scenario: str
    check_id: str
    payment: dict[str, Any]
    transcript: list[dict[str, Any]] = field(default_factory=list)
    started_at: float = field(default_factory=time.time)
    done: bool = False
    decision: dict[str, Any] | None = None

    def snapshot(self, agent: CheckAgent) -> dict[str, Any]:
        check = agent.checks.get(self.check_id)
        return {
            "session_id": self.session_id,
            "lang": self.lang,
            "scenario": self.scenario,
            "state": "done" if self.done else "active",
            "turn": check.turn if check else 0,
            "max_turns": 4,
            "posterior": check.posterior if check else self.payment["risk_score"],
            "prior": self.payment["risk_score"],
            "signals": {k: v for k, v in (check.signals.items() if check else []) if v is not None},
            "payment_purpose": (check.purpose if check else None),
            "transcript": self.transcript,
            "decision": self.decision,
            "elapsed_s": round(time.time() - self.started_at, 1),
        }


class VoiceRegistry:
    """In-memory sessions, one process. Idle sessions are dropped after 30 minutes."""

    def __init__(self, ttl_s: int = 1800) -> None:
        # VoxGate: approved questions stay verbatim on the voice path.
        self.agent = CheckAgent(verbatim_questions=True)
        self.sessions: dict[str, VoiceSession] = {}
        self.ttl_s = ttl_s

    def _purge(self) -> None:
        now = time.time()
        for sid in [s for s, v in self.sessions.items() if now - v.started_at > self.ttl_s]:
            self.sessions.pop(sid, None)

    async def create(self, lang: str, scenario: str) -> tuple[VoiceSession, dict[str, Any]]:
        self._purge()
        if scenario not in SCENARIOS:
            raise KeyError("unknown scenario")
        spec = SCENARIOS[scenario]
        profile = payee_profile(spec["payee_vpa"], spec["payee_name"])
        scored = risk_model.score(spec["amount"], profile, spec["context"], note=spec["note"], lang=lang)
        payment = {
            "payment_id": "pay_voice_" + uuid.uuid4().hex[:10],
            "payee_vpa": spec["payee_vpa"], "payee_name": spec["payee_name"],
            "amount": spec["amount"], "note": spec["note"], "context": spec["context"],
            "risk_score": scored["risk_score"], "band": scored["band"],
            "action": "voice_check" if scored["risk_score"] >= settings.voice_check_threshold else "release",
            "reasons": scored["reasons"],
        }
        start = await self.agent.start(payment, lang, USER)
        session = VoiceSession(
            session_id="vs_" + uuid.uuid4().hex[:12],
            lang=lang, scenario=scenario, check_id=start["check_id"], payment=payment,
        )
        self.sessions[session.session_id] = session
        session.transcript.append({"role": "agent", "text": start["utterance"], "ts": time.time()})
        return session, start

    def get(self, session_id: str) -> VoiceSession:
        session = self.sessions.get(session_id)
        if session is None:
            raise KeyError("unknown session")
        return session

    async def turn(self, session_id: str, user_text: str) -> dict[str, Any]:
        session = self.get(session_id)
        if session.done:
            raise ValueError("session already finished")
        if not user_text.strip():
            raise ValueError("empty transcript")
        user_text, hidden = redact_credentials(user_text.strip())  # the transcript never holds an OTP or PIN
        session.transcript.append({"role": "user", "text": user_text, "ts": time.time()})
        result = await self.agent.answer(session.check_id, user_text)
        session.transcript.append({"role": "agent", "text": result["utterance"], "ts": time.time()})
        check = self.agent.checks.get(session.check_id)
        result["transcript"] = user_text
        result["voxgate"] = voxgate.envelope(
            posterior=result["posterior"], prior=session.payment["risk_score"],
            signals=dict(check.signals) if check else {}, action=(result.get("decision") or {}).get("action"),
            sensitive_flags=list(hidden) if isinstance(hidden, (list, tuple, set)) else (["credential"] if hidden else []))
        if result.get("done"):
            session.done = True
            session.decision = result["decision"]
        return result
