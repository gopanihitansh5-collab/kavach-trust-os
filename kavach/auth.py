"""Operator identity and roles.

Three roles, each including the one before it: viewer < analyst < admin.

* Nothing configured      open demo mode: operator routes work without a key.
* KAVACH_OPERATOR_KEY     one shared admin key (the original v2 behaviour).
* KAVACH_OPERATOR_KEYS    named keys: ``asha:analyst:<key>,ravi:admin:<key>``.  The name is what
                          reaches the audit trail, so actions are attributable to a person.
* KAVACH_AUTH_REQUIRED=1  strict mode: operator *reads* need a key too, and a deployment that
                          forgot to configure keys fails closed instead of running open.

SSO: call ``set_identity_provider(fn)`` with a function that validates the bank's own session on the
request and returns a Principal (or None).  Kavach never trusts identity headers by itself.
"""
from __future__ import annotations

import hmac
import os
from dataclasses import dataclass
from typing import Callable

from fastapi import Header, HTTPException, Request

from .config import settings

ROLES = {"viewer": 1, "analyst": 2, "admin": 3}


@dataclass(frozen=True)
class Principal:
    name: str
    role: str
    via: str = "key"

    def can(self, role: str) -> bool:
        return ROLES[self.role] >= ROLES[role]


ANONYMOUS = Principal("demo", "admin", "open-demo")
_provider: Callable[[Request], Principal | None] | None = None


def set_identity_provider(fn: Callable[[Request], Principal | None] | None) -> None:
    global _provider
    _provider = fn


def parse_keys(raw: str, legacy: str = "") -> list[tuple[str, Principal]]:
    """Parse the key table.  A malformed entry stops the process: silently ignoring one is how
    a deployment ends up open."""
    out: list[tuple[str, Principal]] = []
    for item in (x.strip() for x in (raw or "").split(",") if x.strip()):
        parts = item.split(":", 2)
        if len(parts) != 3 or parts[1] not in ROLES or not parts[0] or len(parts[2]) < 8:
            raise RuntimeError("KAVACH_OPERATOR_KEYS entries must be name:role:key with role viewer, analyst or admin and a key of 8+ characters")
        out.append((parts[2], Principal(parts[0], parts[1])))
    if legacy:
        out.append((legacy, Principal("operator", "admin")))
    return out


_KEYS = parse_keys(os.getenv("KAVACH_OPERATOR_KEYS", ""), settings.operator_key)


def configured() -> bool:
    return bool(_KEYS) or _provider is not None


def identify(request: Request, key: str | None) -> Principal | None:
    if _provider is not None:
        found = _provider(request)
        if found is not None:
            return found
    match = None
    for known, principal in _KEYS:  # compare against every key so timing does not reveal a match
        if hmac.compare_digest(str(key or "").encode(), known.encode()):
            match = principal
    return match


def _authorise(request: Request, key: str | None, role: str) -> Principal:
    principal = identify(request, key)
    if principal is None:
        raise HTTPException(status_code=401, detail="operator key required")
    if not principal.can(role):
        raise HTTPException(status_code=403, detail="this action needs the " + role + " role")
    return principal


def require(role: str, *, always: bool = False) -> Callable[..., Principal]:
    """Dependency for operator actions.  ``always`` refuses even in open demo mode."""

    def dependency(request: Request, x_kavach_key: str | None = Header(default=None, alias="X-Kavach-Key")) -> Principal:
        if not configured():
            if settings.auth_required:
                raise HTTPException(status_code=503, detail="operator access is required but no keys are configured")
            if always:
                raise HTTPException(status_code=403, detail="set an operator key on the server to use this control")
            return ANONYMOUS
        return _authorise(request, x_kavach_key, role)

    return dependency


def operator_read(request: Request, x_kavach_key: str | None = Header(default=None, alias="X-Kavach-Key")) -> Principal:
    """Portfolio reads: open in the demo, viewer role in strict mode."""
    if not settings.auth_required:
        return ANONYMOUS
    if not configured():
        raise HTTPException(status_code=503, detail="operator access is required but no keys are configured")
    return _authorise(request, x_kavach_key, "viewer")
