"""Shared pytest configuration for the Kavach backend suite.

The environment is fixed BEFORE any kavach module is imported:

* KAVACH_OFFLINE=1  -> keyword extraction + templates only, zero network calls.
* KAVACH_AUDIT_DB   -> a throw-away temp path, so the module-level audit log
                       never writes into the repository's data/ directory.

The suite must stay green with no network, no API keys and no live providers.
Set KAVACH_LIVE=1 to opt in to the (deselected by default) live-LLM tests.
"""
from __future__ import annotations

import os
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if ROOT not in sys.path:
    sys.path.insert(0, ROOT)

# --- must run before "import kavach.*" --------------------------------------
if os.environ.get("KAVACH_LIVE") == "1":
    os.environ["KAVACH_OFFLINE"] = "0"
else:
    os.environ["KAVACH_OFFLINE"] = "1"
_AUDIT_DIR = tempfile.mkdtemp(prefix="kavach-tests-")
os.environ["KAVACH_AUDIT_DB"] = os.path.join(_AUDIT_DIR, "audit.db")
# V2: the persistent case store gets its own throw-away temp path too, so the suite
# never touches the repository's data/ directory. Operator-key auth and rate limiting
# are exercised in dedicated subprocess tests with explicit env vars, never here.
os.environ["KAVACH_CASES_DB"] = os.path.join(_AUDIT_DIR, "cases.db")
# A developer's .env may point at a real database.  Tests must never write there.
os.environ["KAVACH_DATABASE_URL"] = ""
os.environ["KAVACH_DB_SCHEMA"] = "kavach"
os.environ["KAVACH_OPERATOR_KEY"] = ""
os.environ["KAVACH_RATE_LIMIT_PER_MIN"] = "0"
os.environ.setdefault("KAVACH_LLM_TIMEOUT_S", "2")

import pytest  # noqa: E402  (after the environment is pinned)

# Demo persona from docs/API_CONTRACT.md, used by the agent and API tests.
DEMO_USER = {
    "id": "u_kamla",
    "name": "Kamla Devi",
    "age": 67,
    "city": "Nashik",
    "lang": "hi",
    "trusted_contact": {"name": "Rohit (son)", "phone": "+91-98xxxx1234"},
}

# The posterior/signal keys every answer response must carry (AC-1, AC-2).
SIGNAL_KEYS = [
    "on_call_instructed",
    "authority_claim",
    "urgency_pressure",
    "secrecy_requested",
    "knows_payee_personally",
    "third_party_claims_family",
    "reward_or_refund_promise",
    "credential_or_app_request",
]


def make_payment(risk_score: float = 0.93, **overrides):
    """A payment dict shaped like POST /api/payments/assess -> response.

    prior is included alongside risk_score so the agent can pick either name
    for the prior it scores from.
    """
    payment = {
        "payment_id": "pay_test_0001",
        "user_id": DEMO_USER["id"],
        "payee_vpa": "rbi.safe.acct9@okaxis",
        "payee_name": "Safe Custody Account",
        "amount": 48000,
        "note": "verification",
        "context": {"on_call": True, "screen_share": False, "call_duration_s": 2400},
        "risk_score": risk_score,
        "prior": risk_score,
        "band": "critical" if risk_score >= 0.75 else "low",
        "reasons": [
            {"feature": "payee_age_days", "label": "Payee account is only 2 days old", "contribution": 1.84},
            {"feature": "live_call", "label": "You are paying during a 40-minute phone call", "contribution": 1.1},
        ],
    }
    payment.update(overrides)
    return payment


@pytest.fixture
def demo_user():
    return dict(DEMO_USER)


@pytest.fixture
def payment_factory():
    return make_payment


@pytest.fixture
def tmp_audit(tmp_path):
    """A private, empty audit log on a temporary path."""
    from kavach.audit import AuditLog

    return AuditLog(tmp_path / "audit.db")


@pytest.fixture
def client():
    """In-process TestClient with a clean demo state before and after every V2 test."""
    from fastapi.testclient import TestClient
    from kavach.api import app

    with TestClient(app) as test_client:
        reset = test_client.post("/api/demo/reset")
        assert reset.status_code == 200, reset.text
        yield test_client
        test_client.post("/api/demo/reset")


@pytest.fixture
def clean_audit():
    """Reset the module-level singleton so API assertions start from zero."""
    from kavach import audit as audit_module

    log = getattr(audit_module, "audit", None)
    if log is not None:
        log.reset()
    yield log
    if log is not None:
        log.reset()


def pytest_configure(config):
    config.addinivalue_line("markers", "live: needs a real LLM provider / network; deselected unless KAVACH_LIVE=1")
