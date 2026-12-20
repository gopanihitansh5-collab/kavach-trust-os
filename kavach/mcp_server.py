"""Kavach for AI agents: a Model Context Protocol server over stdio.

An agent that can pay on somebody's behalf should ask before the money moves.  This exposes that
question, and nothing that could answer it: there is no tool to release a hold, pause checks or
clear a case, so an agent that has been talked into something cannot talk its way past Kavach.

    python -m kavach.mcp_server          (KAVACH_API_URL, KAVACH_API_KEY optional)

It is a thin client of the HTTP API, so the same policy, roles and audit trail apply.
"""
from __future__ import annotations

import json
import os
import sys
import uuid
from typing import Any
from urllib.parse import quote

import httpx

from .receipt import verify

API = os.getenv("KAVACH_API_URL", "http://127.0.0.1:8000").rstrip("/")
PROTOCOL = "2025-06-18"

_TEXT = {"type": "string"}
TOOLS: list[dict[str, Any]] = [
    {"name": "check_payment", "annotations": {"readOnlyHint": False, "destructiveHint": False},
     "description": "Ask Kavach before paying. Returns allowed=true only when the payment may go ahead now. If allowed is false, "
                    "do not pay: the account holder must finish a short safety check in person.",
     "inputSchema": {"type": "object", "required": ["payee_vpa", "payee_name", "amount"], "additionalProperties": False, "properties": {
         "payee_vpa": {**_TEXT, "description": "UPI ID of the payee"}, "payee_name": _TEXT,
         "amount": {"type": "number", "exclusiveMinimum": 0, "description": "Rupees"}, "note": _TEXT,
         "on_call": {"type": "boolean", "description": "Is the account holder on a phone call right now?"},
         "screen_share": {"type": "boolean"}}}},
    {"name": "get_case", "annotations": {"readOnlyHint": True},
     "description": "Status and decision of a payment Kavach has checked.",
     "inputSchema": {"type": "object", "required": ["case_id"], "additionalProperties": False, "properties": {"case_id": _TEXT}}},
    {"name": "get_receipt", "annotations": {"readOnlyHint": True},
     "description": "The decision receipt for a case, with its hashes already re-verified.",
     "inputSchema": {"type": "object", "required": ["case_id"], "additionalProperties": False, "properties": {"case_id": _TEXT}}},
]


def _http(method: str, path: str, body: dict[str, Any] | None = None) -> dict[str, Any]:
    headers = {"Idempotency-Key": "mcp-" + uuid.uuid4().hex} if method == "POST" else {}
    if os.getenv("KAVACH_API_KEY"):
        headers["X-Kavach-Key"] = os.environ["KAVACH_API_KEY"]
    r = httpx.request(method, API + path, json=body, headers=headers, timeout=20)
    if r.status_code >= 400:
        raise RuntimeError(f"Kavach answered {r.status_code}. Do not pay until the check succeeds.")
    return r.json()


def call_tool(name: str, args: dict[str, Any]) -> dict[str, Any]:
    if name == "check_payment":
        out = _http("POST", "/api/payments/assess", {
            "payee_vpa": args["payee_vpa"], "payee_name": args["payee_name"], "amount": args["amount"], "note": args.get("note", ""),
            "context": {"on_call": bool(args.get("on_call")), "screen_share": bool(args.get("screen_share"))}})
        allowed = out["action"] == "release"
        return {"allowed": allowed, "case_id": out.get("case_id"), "risk_score": out["risk_score"],
                "reasons": [r["label"] for r in out.get("reasons", []) if r.get("contribution", 0) > 0][:4],
                "next_step": "Payment may go ahead." if allowed else "Do not pay. Ask the account holder to complete the Kavach safety check themselves."}
    if name == "get_case":
        case = _http("GET", "/api/cases/" + quote(str(args["case_id"]), safe=""))["case"]
        return {k: case.get(k) for k in ("case_id", "status", "action", "amount", "headline")}
    if name == "get_receipt":
        receipt = _http("GET", "/api/cases/" + quote(str(args["case_id"]), safe="") + "/receipt")
        return {"verified": not verify(receipt), "problems": verify(receipt), "receipt": receipt}
    raise KeyError(name)


def handle(msg: dict[str, Any]) -> dict[str, Any] | None:
    """One JSON-RPC message in, one reply out (None for notifications)."""
    if "id" not in msg:
        return None
    method, params = msg.get("method"), msg.get("params") or {}

    def reply(**kw: Any) -> dict[str, Any]:
        return {"jsonrpc": "2.0", "id": msg["id"], **kw}

    if method == "initialize":
        return reply(result={"protocolVersion": PROTOCOL, "capabilities": {"tools": {}}, "serverInfo": {"name": "kavach", "version": "2.0.0"},
                             "instructions": "Call check_payment before any payment. Never pay when allowed is false."})
    if method == "ping":
        return reply(result={})
    if method == "tools/list":
        return reply(result={"tools": TOOLS})
    if method == "tools/call":
        tool = next((t for t in TOOLS if t["name"] == params.get("name")), None)
        if tool is None:
            return reply(error={"code": -32602, "message": "unknown tool"})
        args = params.get("arguments") or {}
        missing = [k for k in tool["inputSchema"]["required"] if k not in args]
        if missing:
            return reply(result={"isError": True, "content": [{"type": "text", "text": "Missing: " + ", ".join(missing)}]})
        try:
            out = call_tool(tool["name"], args)
        except Exception as exc:  # an unreachable check must read as "do not pay", never as silence
            text = str(exc) if isinstance(exc, RuntimeError) else "Kavach could not be reached. Do not pay until the check succeeds."
            return reply(result={"isError": True, "content": [{"type": "text", "text": text}]})
        return reply(result={"content": [{"type": "text", "text": json.dumps(out, ensure_ascii=False)}], "structuredContent": out})
    return reply(error={"code": -32601, "message": "method not found"})


def main() -> None:
    sys.stdin.reconfigure(encoding="utf-8")  # type: ignore[union-attr]
    sys.stdout.reconfigure(encoding="utf-8")  # type: ignore[union-attr]
    for line in sys.stdin:
        if not line.strip():
            continue
        try:
            msg = json.loads(line)
            out = handle(msg) if isinstance(msg, dict) else {"jsonrpc": "2.0", "id": None, "error": {"code": -32600, "message": "invalid request"}}
        except json.JSONDecodeError:
            out = {"jsonrpc": "2.0", "id": None, "error": {"code": -32700, "message": "parse error"}}
        if out is not None:
            print(json.dumps(out, ensure_ascii=False), flush=True)


if __name__ == "__main__":
    main()
