"""Decision receipts: a small file that proves what Kavach decided, checkable without Kavach.

A receipt holds the audit events of one case exactly as they were hashed.  Anyone can recompute each
hash from the receipt alone:

    python -m kavach.receipt receipt.json

That proves the events were not edited after the receipt's hashes were published.  To prove the
hashes themselves are the bank's, compare ``head`` with an independently stored audit anchor.
"""
from __future__ import annotations

import hashlib
import json
import sys
from typing import Any

FIELDS = ("seq", "ts", "type", "payment_id", "check_id", "summary", "data", "prev_hash")


def event_hash(event: dict[str, Any]) -> str:
    body = {k: event.get(k) for k in FIELDS}
    return hashlib.sha256(json.dumps(body, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode("utf-8")).hexdigest()


def build(case: dict[str, Any], events: list[dict[str, Any]], head: dict[str, Any]) -> dict[str, Any]:
    decision = case.get("decision") or {}
    return {
        "kind": "kavach.decision-receipt.v1",
        "case_id": case.get("case_id"), "payment_id": case.get("payment_id"), "status": case.get("status"),
        "decision": {k: decision.get(k) for k in ("action", "headline", "prior", "posterior", "explanation")} if decision else None,
        "decided_by": "deterministic policy",
        "events": events, "head": head,
        "how_to_verify": "python -m kavach.receipt <file>",
    }


def verify(receipt: dict[str, Any]) -> list[str]:
    """Problems found; an empty list means every event matches its hash."""
    events = receipt.get("events") or []
    problems = [] if events else ["the receipt contains no events"]
    by_seq = {}
    for e in events:
        if event_hash(e) != e.get("hash"):
            problems.append(f"event {e.get('seq')} was changed")
        by_seq[e.get("seq")] = e
    for seq, e in by_seq.items():
        before = by_seq.get((seq or 0) - 1)
        if before is not None and before.get("hash") != e.get("prev_hash"):
            problems.append(f"event {seq} does not follow event {seq - 1}")
    recorded = [e for e in events if e.get("type") == "decision"]
    claimed = (receipt.get("decision") or {}).get("action")
    if claimed and recorded and claimed not in {(e.get("data") or {}).get("action") for e in recorded}:
        problems.append("the stated decision is not the one in the audit trail")
    return problems


def main() -> int:
    with open(sys.argv[1], encoding="utf-8") as f:
        receipt = json.load(f)
    problems = verify(receipt)
    print("\n".join(problems) if problems else f"VALID: {len(receipt['events'])} events match their hashes for {receipt['case_id']}")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
