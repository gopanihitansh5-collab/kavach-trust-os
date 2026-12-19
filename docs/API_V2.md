# Kavach API v2 — Trust Operations contract

Base URL: same origin as the web UI (FastAPI serves `web/` at `/`). All bodies are JSON, amounts in INR.
Every v1 field stays backward-compatible; v2 only adds fields and routes.

**Product frame:** Kavach is now a **pre-payment trust layer** with four layers:
1. **Risk graph** — explainable payment risk model + beneficiary graph intelligence.
2. **Adaptive conversation** — information-value planner chooses the next question; signals update log-odds.
3. **Trust Council** — specialist agents (Risk, Graph, Pattern, Conversation, Guardian, Case) produce a
   traceable investigation file. They recommend; deterministic policy decides.
4. **Trust Operations** — persistent cases, hold resolution, trusted-contact alerts, AI case briefs,
   portfolio analytics and an analyst copilot.

> Decisions are never made by an LLM. LLM output is limited to signal extraction, question phrasing,
> case narrative and analyst Q&A; every customer-facing sentence passes the deterministic guardrail.

## Status / lifecycle

```
payment assessed
  ├─ risk < 0.35 ───────────────► status: released         action: release
  └─ risk >= 0.35 ──────────────► status: in_review        action: voice_check
       voice check ends
         ├─ release ────────────► status: released         action: release
         ├─ hold ───────────────► status: held             action: hold
         │    ├─ cancel_hold ──► status: cancelled_hold   action: hold  (money kept)
         │    ├─ release_hold ─► status: released_after_hold action: hold
         │    └─ report ───────► status: reported          action: hold
         └─ block_and_alert ────► status: blocked          action: block_and_alert
              └─ report ───────► status: reported          action: block_and_alert
```

A case is created for every assessed payment and persisted in SQLite (`KAVACH_CASES_DB`).
`release` may be flagged with `report` later through the case endpoint; `blocked` accepts `report`.

## Existing v1 routes (backward compatible additions marked +)

| Method | Path | v2 additions |
|---|---|---|
| GET | `/api/health` | + `version`, `providers`, `features`, `case_store` |
| GET | `/api/demo/scenarios` | unchanged (4 presets; scenario labels may be localized) |
| POST | `/api/payments/assess` | + `case_id`, `trust`, `playbook`, `next_step`, `investigation` summary |
| POST | `/api/checks/start` | + `case_id`, `planner` |
| POST | `/api/checks/{check_id}/answer` | + `planner`, `case_id`, `decision.confidence` |
| POST | `/api/checks/{check_id}/redteam` | unchanged |
| GET | `/api/audit?limit=50` | unchanged shape |
| GET | `/api/metrics` | + `cases`, `value_screened`, `value_protected`, `typologies`, `active_holds` |
| POST | `/api/demo/reset` | also clears cases, seed state, briefs |

### Planner object (on start / answer)
```json
{
  "topic": "authority",
  "signal": "authority_claim",
  "why": "Highest expected value of information: the answer can move the decision from hold to block.",
  "expected_information_gain": 0.087,
  "decision_confidence": 0.42,
  "candidates": [
    {"topic": "authority", "signal": "authority_claim", "evsi": 0.087, "asked": false},
    {"topic": "history", "signal": "known_beneficiary", "evsi": 0.052, "asked": false}
  ],
  "stop_reason": null
}
```
On a finished check, `planner.stop_reason` is one of `max_turns`, `high_certainty`,
`low_certainty`, `low_value_of_information`.

### Investigation summary (on assess)
```json
{
  "run_id": "run_ab12…", "status": "complete", "confidence": 0.81,
  "agents": [{"id": "risk", "name": "Risk Analyst", "role": "Explainable risk scoring", "status": "complete",
              "summary": "…", "findings": ["…"], "confidence": 0.86, "latency_ms": 0.3}],
  "stages": [{"step": 1, "actor": "Risk Analyst", "tool": "risk_model", "observation": "…", "evidence": "…"}],
  "next_actions": ["…"]
}
```

## New v2 routes

### GET /api/cases?limit=50&status=all
Returns newest-first case summaries plus counts by status.

```json
{
  "cases": [{
    "case_id": "case_ab12…", "payment_id": "pay_…", "check_id": "chk_…",
    "user_name": "Kamla Devi", "payee_name": "Safe Custody Account", "payee_vpa": "rbi.safe.acct9@okaxis",
    "amount": 48000, "risk_score": 0.93, "band": "critical", "action": "block_and_alert",
    "status": "blocked", "typology": "digital_arrest",
    "headline": "Payment stopped: matches a 'digital arrest' scam",
    "created_at": "2026-12-19T15:00:00.000Z", "updated_at": "…", "hold_expires_at": null,
    "alerts_count": 1, "signals": {"authority_claim": true},
    "value_at_risk": 48000, "resolution": null
  }],
  "total": 6,
  "counts": {"in_review": 0, "held": 1, "blocked": 2, "released": 2, "cancelled_hold": 1,
             "released_after_hold": 0, "reported": 0, "total": 6}
}
```
Statuses: `in_review`, `released`, `held`, `blocked`, `cancelled_hold`, `released_after_hold`,
`reported`, `failed` (provider/system failure; never used for a normal flow).

### GET /api/cases/{case_id}
Full case file. 404 if unknown.
```json
{
  "case": {
    "case_id": "case_…", "payment_id": "pay_…", "check_id": "chk_…", "user": {"id": "u_kamla", "name": "Kamla Devi"},
    "payee_vpa": "…", "payee_name": "…", "amount": 48000, "note": "verification",
    "context": {"on_call": true, "screen_share": false, "call_duration_s": 2400},
    "risk_score": 0.93, "band": "critical", "action": "block_and_alert", "status": "blocked",
    "typology": "digital_arrest", "headline": "…",
    "risk": {"score": 0.93, "band": "critical", "model": "kavach-risk-lr-v1",
             "reasons": [{"feature": "…", "label": "…", "contribution": 1.84}]},
    "trust": {"beneficiary": {"known": false, "paid_before": false, "trust_level": "unknown", "summary": "…"},
              "graph": {"mule_score": 0.87, "signals": ["…"]}},
    "playbook": {"id": "digital_arrest", "name": "Digital arrest / authority impersonation",
                 "match_score": 0.9, "red_flags": ["…"], "advice": "…"},
    "signals": {"authority_claim": true, "payment_purpose": "police verification"},
    "decision": {"action": "block_and_alert", "posterior": 0.98, "headline": "…", "explanation": ["…"],
                 "trusted_contact_alerted": true, "hold_minutes": null, "typology": "digital_arrest",
                 "confidence": 0.95},
    "investigation": {"run_id": "run_…", "status": "complete", "confidence": 0.93,
                      "agents": [{"id": "risk", "name": "Risk Analyst", "role": "…", "status": "complete",
                                  "summary": "…", "findings": ["…"], "confidence": 0.86, "latency_ms": 0.4}],
                      "stages": [{"step": 1, "actor": "Risk Analyst", "tool": "risk_model",
                                  "observation": "…", "evidence": "…"}],
                      "next_actions": ["…"]},
    "alerts": [{"id": "alrt_…", "channel": "trusted_contact", "to": "Rohit (son)",
                "status": "simulated", "message": "…", "created_at": "…"}],
    "timeline": [{"ts": "…", "event": "payment_assessed", "detail": "…"}],
    "brief": {"text": "…", "sections": {"situation": "…", "why": ["…"], "next_best_action": "…"},
              "model": "nvidia/…", "source": "llm", "generated_at": "…"},
    "resolution": {"action": "cancel_hold", "actor": "user", "note": "…", "resolved_at": "…"},
    "evidence": {"audit_event_seqs": [1, 2, 3], "chain_valid": true},
    "created_at": "…", "updated_at": "…", "hold_expires_at": null
  }
}
```

### POST /api/cases/{case_id}/resolve
Body: `{"action": "cancel_hold" | "release_hold" | "report", "note": "", "actor": "user"}`
- `held` → `cancel_hold` (`cancelled_hold`), `release_hold` (`released_after_hold`), or `report` (`reported`).
- `blocked` → `report` (`reported`); any other action is 409.
- Other statuses → 409 `{"detail": "case is not open for this action"}`.
Returns `{"case": <full case>, "message": "Hold cancelled. The money stays in the account."}`.
Audit event `case_resolved`.

### POST /api/cases/{case_id}/alert
Body optional `{"channel": "trusted_contact", "message": ""}`. Sends a **simulated** trusted-contact
alert (records it; never sends an SMS in this demo), appends audit `trusted_contact_alerted`.
Returns `{"alert": {...}, "case": <full case>}`. 409 if the case is already closed? No — resend allowed; idempotent within 5 seconds.

### POST /api/cases/{case_id}/brief
Generates (or refreshes) an AI case brief. Uses the configured LLM when reachable, otherwise a
deterministic template; the response always says which. Never changes the decision.
Returns `{"brief": {...}, "case": <full case>}`. Audit event `case_brief_generated`.

### POST /api/copilot/ask
Body `{"question": "What is our biggest exposure right now?", "case_id": null}`.
Answers ONLY from a compact facts snapshot (portfolio summary + optional case). LLM when available,
deterministic otherwise. Returns:
```json
{"answer": "…", "source": "llm | deterministic", "model": "…", "latency_ms": 120.0,
 "evidence": ["2 blocked cases, ₹1,06,000 stopped"], "suggested_questions": ["…"]}
```

### GET /api/ops/summary
```json
{
  "generated_at": "…",
  "kpis": {
    "payments_screened": 6, "value_screened": 93000, "value_protected": 58000,
    "threats_detected": 3, "blocked": 2, "held": 1, "released": 3,
    "hold_cancel_rate": 1.0, "false_positive_proxy": 0.0,
    "avg_decision_ms": 12.4, "guardrail_blocks": 0, "llm_calls": 0, "fallbacks": 0,
    "active_holds": 1, "active_alerts": 2, "open_cases": 1
  },
  "funnel": [{"stage": "Screened", "count": 6}, {"stage": "Checked", "count": 4},
             {"stage": "Held", "count": 1}, {"stage": "Blocked", "count": 2}],
  "typologies": [{"typology": "digital_arrest", "label": "Digital arrest / authority impersonation", "count": 2, "value": 48000}],
  "outcomes": [{"status": "blocked", "count": 2, "value": 58000}],
  "provider": {"mode": "direct", "chain": ["nvidia/…", "fallback/…"], "last_model": "…"},
  "policy": {"voice_threshold": 0.35, "release_below": 0.30, "block_above": 0.75, "hold_minutes": 60, "max_turns": 4},
  "risk_model": {"name": "kavach-risk-lr-v1", "features": 12, "synthetic": true}
}
```
**Definitions:** `value_protected` = sum of amounts for `blocked`, `cancelled_hold`, and
`reported` cases (money confirmed not released in this demo). `false_positive_proxy` = released
genuine / released total (0 when no releases yet; explicitly a demo proxy, not field accuracy).

### POST /api/demo/seed
Runs a deterministic scripted six-case portfolio (offline, fast, no LLM) through the real risk,
conversation, policy and case pipeline; resets the demo first. Returns `{"created": 6, "case_ids": [...], "status": "seeded"}`.
The seeded portfolio covers: genuine grocery (released), digital arrest (blocked), KYC/remote access
(blocked), task/reward (held or blocked), family impersonation with a new account (held/blocked), and a
genuine new-account transfer (held then released-after-hold? or released). The ops UI uses this for a
live-looking dashboard.

### GET /api/playbooks
Returns the scam playbook library (typology id, name, red flags, advice, typical signals, severity).
```json
{"playbooks": [{"id": "digital_arrest", "name": "Digital arrest / authority impersonation", "severity": "critical",
 "red_flags": ["…"], "advice": "…", "signals": ["authority_claim", "on_call_instructed"]}], "version": "1.0"}
```

### GET /api/audit/export?limit=500
Returns `{"exported_at": "…", "chain_valid": true, "event_count": 42, "events": [...]}` for evidence
handling and offline verification.

## Trust Graph routes (v2.1, additive)

Full contract and worked examples: [docs/TRUST_GRAPH.md](TRUST_GRAPH.md).

### GET /api/graph
The full synthetic UPI network: `nodes[]` (customer, payee, device, cohort), `edges[]`
(`payment` with `tone` legit/warn/risk/mule and optional `subtype` cashout/layering; `shared_device`),
`rings[]` (name, typology, risk + risk_label, member ids, accounts, reported_accounts, payers_24h,
value_at_risk, evidence), `stats` and `insights[]`. Deterministic; `layout_seed` drives the UI layout.

### GET /api/graph/neighbourhood?vpa=<vpa>
Focused subgraph around one payee: ring (or null), devices, victim customers, payer cohorts and the next
payee money is forwarded to; `paths[]` (shortest shared-handset path to a reported account, expanded as
`payee → handset → payee`), `path_node_ids` / `path_edge_ids` highlight sets, `evidence[]` bullets,
`narrative`, `components`. **404** for a VPA outside the demo graph.

### GET /api/graph/case/{case_id}
Same payload for the case's payee plus `case_id` and a compact `case` object
(`case_id`, `status`, `amount`, `payee_vpa`, `payee_name`, `risk_score`). **404** for unknown case_id;
an unknown payee returns a safe empty view.

### Trust payload addition
`trust.graph.network` on assess / case detail:
`{ring_id, ring_name, ring_risk, ring_accounts, shared_devices[], linked_accounts[], hops_to_reported, evidence_path, evidence[]}`.

`GET /api/health` → `features.trust_graph: true`.

## Error conventions
- 404 `{"detail": "unknown case_id"}` or `unknown payment_id` / `unknown check_id`.
- 409 `{"detail": "…"}` for invalid lifecycle transitions / finished checks.
- 422 for malformed bodies (empty answer, non-positive amount, invalid resolve action).

## Enterprise / compliance controls
- **Data minimisation:** audit and case records store only the minimum fields needed for the decision;
  `/api/audit/export` supports `?redact=1` to mask VPAs and phone numbers. No audio is stored.
- **Tamper evidence:** every case action appends a hash-chained audit event; case detail reports
  `evidence.chain_valid`.
- **Decision integrity:** LLM never sets the action or thresholds; planner and policy are deterministic.
- **Provider resilience:** ordered chain NVIDIA NIM → TokenRouter → deterministic templates; per-target cooldown.
- **Operator control:** optional `KAVACH_OPERATOR_KEY`; when set, mutating operator routes require
  `X-Kavach-Key`. Off by default for local demo.
- **Rate limiting:** optional in-process token bucket on mutating routes (`KAVACH_RATE_LIMIT_PER_MIN`, default 120).

## Environment additions
| Variable | Default | Meaning |
|---|---|---|
| `KAVACH_CASES_DB` | sibling of audit DB (`cases.db`) | SQLite case store |
| `KAVACH_OPERATOR_KEY` | empty | optional operator key for mutating routes |
| `KAVACH_RATE_LIMIT_PER_MIN` | 240 | mutating requests/min per client (0 = off) |
| `FALLBACK_MODELS` | `deepseek/deepseek-v4.1-flash-1214-free` | corrected TokenRouter model id |

## Backward-compatibility guarantees
All v1 endpoints, fields, status codes and decision thresholds behave as before. Existing tests must
stay green. New fields are additive. Seeded cases and the persistent case store are isolated from the
v1 metrics counters. The customer experience and API default request language are **English**;
Hindi remains available by passing `lang: "hi"`.
