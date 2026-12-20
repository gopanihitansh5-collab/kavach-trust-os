"""HTTP plumbing shared by every route: request ids, safe errors and idempotent retries.

Error bodies keep the v1 contract, ``{"detail": ...}``.  The machine-readable part travels in headers
so existing clients are unaffected: ``X-Error-Code`` (stable string) and ``X-Request-ID``.
"""
from __future__ import annotations

import hashlib
import logging
import re
import uuid

from fastapi import FastAPI, Request
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse, Response

from .state import state_store

log = logging.getLogger("kavach.http")

CODES = {400: "bad_request", 401: "operator_key_required", 403: "forbidden", 404: "not_found", 405: "method_not_allowed",
         409: "conflict", 422: "invalid_request", 429: "rate_limited", 500: "internal_error", 503: "unavailable"}
_SAFE_ID = re.compile(r"^[A-Za-z0-9._:-]{8,128}$")


def _is_api(request: Request) -> bool:
    return request.url.path.startswith("/api/")


def _error(status: int, detail: str, code: str) -> JSONResponse:
    return JSONResponse(status_code=status, content={"detail": detail}, headers={"X-Error-Code": code})


async def _idempotent(request: Request, call_next) -> Response:
    """Replay the first answer when a client retries a POST with the same Idempotency-Key."""
    key = request.headers.get("idempotency-key")
    if not key or request.method != "POST" or not _is_api(request):
        return await call_next(request)
    if not _SAFE_ID.match(key):
        return _error(422, "Idempotency-Key must be 8-128 letters, digits or . _ : -", "invalid_idempotency_key")
    # The caller's credential is part of the fingerprint, so a replay can never hand an operator's
    # response to somebody without that operator's key.
    digest = hashlib.sha256()
    for part in (request.url.path, request.url.query, request.headers.get("x-kavach-key", ""),
                 request.headers.get("authorization", ""), request.headers.get("cookie", "")):
        digest.update(part.encode() + b"\0")
    digest.update(await request.body())
    fingerprint = digest.hexdigest()
    state, row = state_store.claim(key, fingerprint)
    if state == "mismatch":
        return _error(422, "this Idempotency-Key was already used for a different request", "idempotency_mismatch")
    if state == "busy":
        return _error(409, "the first request with this Idempotency-Key is still running", "idempotency_in_progress")
    if state == "replay":
        return Response(bytes(row["body"]), status_code=row["status"], media_type="application/json",
                        headers={"Idempotency-Replayed": "true"})
    try:
        response = await call_next(request)
        body = b"".join([chunk async for chunk in response.body_iterator])
    except BaseException:
        state_store.release(key)
        raise
    if 200 <= response.status_code < 300:
        state_store.complete(key, fingerprint, response.status_code, body)
    else:
        state_store.release(key)  # a failed attempt may be corrected and retried
    headers = {k: v for k, v in response.headers.items() if k.lower() != "content-length"}
    return Response(body, status_code=response.status_code, headers=headers)


def install(app: FastAPI, rate_limit) -> None:
    @app.middleware("http")
    async def pipeline(request: Request, call_next):
        supplied = request.headers.get("x-request-id", "")
        rid = supplied if _SAFE_ID.match(supplied) else "req_" + uuid.uuid4().hex[:16]
        limited = rate_limit(request)
        try:
            response = limited if limited is not None else await _idempotent(request, call_next)
        except Exception:
            log.exception("unhandled error on %s %s (%s)", request.method, request.url.path, rid)
            response = _error(500, "Something went wrong on our side. Quote the request id if you report it.", "internal_error")
        response.headers["X-Request-ID"] = rid
        if _is_api(request) and response.status_code >= 400 and "x-error-code" not in response.headers:
            response.headers["X-Error-Code"] = CODES.get(response.status_code, "error")
        return response

    @app.exception_handler(RequestValidationError)
    async def invalid(_: Request, exc: RequestValidationError) -> JSONResponse:
        # Never echo the submitted value back: it may be a VPA, a name or a typed code.
        errors = [{k: v for k, v in e.items() if k in ("type", "loc", "msg")} for e in exc.errors()]
        return JSONResponse(status_code=422, content={"detail": jsonable_encoder(errors)})
