# Kavach Enterprise Readiness

**What the enterprise layer is, what is actually built, and what is honestly missing.**

Version 1.0 · 19 December 2026 · Status: **prototype, synthetic data only, loopback by default** · Not certified, not pen-tested, not production-ready

> **Reading guide.** `BUILT` = present in the repository and covered by the offline test suite or a runnable check. `PARTIAL` = present but with a material limitation named in the row. `ROADMAP` = not built; required before a real pilot or enterprise sale. `DESIGNED` = written in [CASE_STUDY.md](CASE_STUDY.md) but not implemented. **No SOC 2, ISO 27001, DPDP or RBI certification/assessment is claimed.** Nothing here is legal advice; DPDP/RBI positions must be confirmed with compliance and the PSP bank.

**Verify in one command (offline, no keys):**

```powershell
cd Kavach
$env:KAVACH_OFFLINE = "1"
.\.venv\Scripts\python.exe -m pytest -q          # 189 passed, 1 skipped on 19 Dec 2026
python eval/run_eval.py --once                    # 300 synthetic scenarios, 50 red-team cases
python app.py                                     # http://127.0.0.1:8000 and /ops
```

**Live URL (prototype, local only):** `http://127.0.0.1:8000` (phone flow) and `http://127.0.0.1:8000/ops` (Trust Operations Center). The server binds `127.0.0.1` by default (`app.py`); never expose the demo ports as-is. **No public hosted deployment is live as of 19 Dec 2026**; a Vercel/Neon path is prepared ([DEPLOYMENT_V2.md](DEPLOYMENT_V2.md)) but not deployed.

---

## 1. What "enterprise layer" means here

An enterprise buyer does not ask "does the AI work?" first. They ask: *can I explain a decision to a regulator, prove the evidence was not edited, control who can act, contain the data, survive a provider outage, and operate cases at 3 a.m.?* The enterprise layer is the set of controls, evidence and operations around the decision:

| Layer | Question it answers | Where it lives |
|---|---|---|
| **Decision integrity** | Who decided, on what evidence, and can it be replayed? | `decision.py`, `planner.py`, `signals.py`, `guardrail.py`, `agents.py` |
| **Evidence** | Can I prove what happened and that it was not changed? | `audit.py`, `/api/audit`, `/api/audit/export`, `privacy.py` |
| **Operations** | Who triages, resolves holds, alerts contacts and reports? | `cases.py`, `agents.py` (briefs/copilot), `/api/cases/*`, `/api/ops/summary`, `web/ops.*` |
| **Access & resilience** | Who can call what; what happens when a provider fails; how is data minimised? | `config.py`, `api.py` (operator key, rate limit), `llm.py` (chain/cooldown), `privacy.py` |
| **Governance** | Consent, retention, DPIA, RBAC/SSO, KMS, SIEM, SLA/DR, incident response | Mostly **ROADMAP**; consent design in [CASE_STUDY.md](CASE_STUDY.md) §8.3 |

**Position in one sentence:** the *control plane* is credible and demonstrable on synthetic data; the *assurance plane* (identity, key management, monitoring, retention, DR, certifications) is largely ahead.

---

## 2. Control matrix

| # | Requirement | Implementation (code / route / config) | Evidence / how to verify | Status |
|---|---|---|---|---|
| 1 | LLM never decides | [decision.py](../kavach/decision.py) maps posterior to release (<0.30) / hold (<0.75) / block (≥0.75); [planner.py](../kavach/planner.py) only picks questions by EVSI; [signals.py](../kavach/signals.py) holds fixed weights; answer-driven risk reduction capped at 3.0 log-odds and a critical-band prior floors the posterior at 0.75 ([ARCHITECTURE.md](ARCHITECTURE.md) §4). | `EVAL_REPORT.md` §5, §9; `tests/test_decision.py`, `test_agent.py`, `test_planner.py`; offline run still decides. | **BUILT** |
| 2 | Guardrail G1–G7 | [guardrail.py](../kavach/guardrail.py): G1 no unearned assurance, G2 no PIN/OTP/CVV/password ask, G3 no refund promise, G4 no authority impersonation, G5 no pay-now pressure, G6 amount must match, G7 ≤60 words and no links/phone numbers; safe template substituted in-language; import-time `self_check()` fails process if a template trips a rule. | 33/33 adversarial blocked, 17/17 benign passed; 0 substitutions in 759 eval turns; 12/12 templates pass ([EVAL_REPORT.md](EVAL_REPORT.md) §6); `tests/test_guardrail.py`. | **BUILT** |
| 3 | Explainable investigation | [agents.py](../kavach/agents.py): six deterministic specialists (Risk, Graph, Pattern, Conversation, Guardian, Case) produce findings, stages, evidence, confidence and next actions; advisory only. LLM use is confined to analyst-facing briefs and copilot; Trust Council itself is deterministic. | `/api/payments/assess` returns `investigation`; case detail carries it; `tests/test_v2_support.py`. | **BUILT** |
| 4 | Tamper-evident audit | [audit.py](../kavach/audit.py): SQLite append-only chain, `hash = sha256(prev_hash + canonical_json(event))`; `verify()` re-hashes the full chain; `/api/audit`, case `evidence.chain_valid`, `/api/audit/export`. | `tests/test_audit.py`; eval appended 1,059 events, `verify() == True`. **Tamper-evident, not tamper-proof** (see gaps). | **PARTIAL** |
| 5 | Case lifecycle & hold resolution | [cases.py](../kavach/cases.py) + [api.py](../kavach/api.py): persistent SQLite case per assessed payment; statuses `in_review`, `released`, `held`, `blocked`, `cancelled_hold`, `released_after_hold`, `reported`; `held → cancel_hold / release_hold / report`; `blocked → report`; invalid transitions 409; `hold_expires_at`; every action appends an audit event. | `/api/cases`, `/api/cases/{id}`, `/api/cases/{id}/resolve`; `tests/test_cases.py`; audit `case_resolved`. | **BUILT** |
| 6 | Trusted-contact alert | `POST /api/cases/{id}/alert`: records alert, timeline event and audit `trusted_contact_alerted`. **Status is `simulated`; no SMS/WhatsApp/push is sent.** Resend is allowed (idempotent within 5 s per contract). | `/api/cases/{id}/alert`; case `alerts[]`. | **PARTIAL** (simulated) |
| 7 | Evidence export with redaction | `GET /api/audit/export?limit=500&redact=1`: returns `chain_valid`, `event_count`, events; `privacy.redact_obj()` masks VPAs, phone numbers, cards and PANs (format-preserving). `chain_valid` is computed on the intact chain **before** redaction and the response says so. | `privacy.py`; `tests/test_v2_support.py`; export response. **Audit export only** — not a full case-file export. | **PARTIAL** |
| 8 | Operator key | Optional `KAVACH_OPERATOR_KEY`; when set, `X-Kavach-Key` required (constant-time compare) on **red-team, case resolve, case alert, case brief, demo reset/seed**. Off by default for local demo. | `api.py` `_operator`; `/api/health` reports `features.operator_key`; 401 on wrong key. | **PARTIAL** (shared secret, see gaps) |
| 9 | Rate limiting | In-process token bucket on mutating `/api` requests (POST/PUT/PATCH/DELETE), per client host; `KAVACH_RATE_LIMIT_PER_MIN`, default **240** in `config.py` (0 = off); 429 + `Retry-After: 60`. | `api.py` `_rate_limit` / middleware; `/api/health` reports the effective limit. | **PARTIAL** (per-process) |
| 10 | Provider chain, fallback, cooldown | [llm.py](../kavach/llm.py): Agentic → NVIDIA NIM (Nemotron/Inkling) → OpenAI-compatible fallback (TokenRouter/DeepSeek) → deterministic templates; failed target cooldown (`KAVACH_LLM_COOLDOWN_S`, default 60 s); `KAVACH_OFFLINE=1` disables all LLM calls; health exposes chain and provider stats. | `tests/test_agent.py` offline path; `/api/health`; `ARCHITECTURE.md` §7. | **BUILT** (residency gap) |
| 11 | Deterministic offline mode | `KAVACH_OFFLINE=1`: keyword extractor + templates; risk, posterior, policy, audit unaffected; two eval runs identical. | `EVAL_REPORT.md` §9; tests pin offline mode (`tests/conftest.py`). | **BUILT** |
| 12 | Data minimisation; no audio | Audio is decoded, transcribed and discarded; no audio is written to audit or case store. Case/audit keep only decision-relevant fields. `privacy.py` masks identifiers on export. | `ARCHITECTURE.md` §3 (B4); `voice/server.py`; `api.py`; `privacy.py`. | **PARTIAL** (PII still in local case/audit DB; retention not enforced) |
| 13 | Loopback / local by default | `app.py` binds `127.0.0.1:8000`; no outbound call to Paytm/NPCI/PSP; synthetic payee directory. | `app.py`; `.env.example`; `README.md` "What is real, what is mock". | **BUILT** for demo; **not** a deployment posture |
| 14 | Consent, notice, withdrawal | **DESIGNED** in [CASE_STUDY.md](CASE_STUDY.md) §8.3 (separate opt-ins for context signals, voice processing, trusted contact; notice read aloud; withdrawal in one tap; 24-hour trusted-contact cooling). No consent service, notice screens, withdrawal endpoint or consent records exist in code. | — | **ROADMAP** |
| 15 | RBAC/SSO; KMS/secrets | [auth.py](../kavach/auth.py): viewer, analyst and admin roles with named keys (`KAVACH_OPERATOR_KEYS`); `KAVACH_AUTH_REQUIRED=1` closes operator reads and fails closed without keys; `set_identity_provider` is the SSO connection point, not connected to a provider. No KMS/HSM or key rotation. | `tests/test_refinement.py` | **PARTIAL** |
| 16 | Observability | `/api/health`, `/api/metrics`, `/api/ops/summary`, audit chain, provider health. No OpenTelemetry, SIEM, alerting, anomaly detection or log-retention policy. | `api.py`; `web/ops.*`. | **PARTIAL** |
| 17 | Backup/DR/SLA; retention | Single-node SQLite; no backups, replication, RTO/RPO, failover or SLA. No retention job, erasure endpoint or legal-hold workflow. | — | **ROADMAP** |
| 18 | Trusted-contact lifecycle | Alert exists; nomination, consent of the contact, removal, 24 h cooling and number verification do not. | — | **ROADMAP** |

---

## 3. DPDP readiness

DPDP Act 2023 and Rules 2025 apply to real personal data; the prototype uses **synthetic** data, so the demo itself is not a processing deployment. The pilot will process real data and needs the following. **Status: design only unless stated.**

| DPDP element | Design in CASE_STUDY | In code today | Pilot gate |
|---|---|---|---|
| **Notice** | Layered, plain language, user's language, read aloud for voice opt-in; lists data, purpose, retention, withdrawal, grievance | None | Notice copy + UX in Hindi, Marathi, English; legal review |
| **Consent** | Separate opt-ins: (a) device context, (b) voice processing, (c) trusted-contact nomination; declining (a) does not block payments; no pre-ticked boxes | None | Consent records with timestamp/version; withdrawal flow |
| **Purpose limitation** | Signals used only for current-payment scam risk; barred from marketing, credit, profiling; role-based access | Partly: no marketing/credit code; no role enforcement | DPA/contract terms; access matrix |
| **Minimisation** | Call state + duration only, never call content or counterparty number; voice → structured signals; no audio stored | Audio not stored (voice service discards); context fields limited; **case/audit still store name, VPA, payee** locally | Retention policy; export redaction; data-flow map |
| **Retention / erasure** | Audio 24 h unless dispute; signals/audit for payment-record period (to confirm); transcripts pseudonymised for model improvement only with separate consent | Not enforced | Retention schedule + deletion jobs; legal hold |
| **Trusted contact** | Contact is a data principal: notice, acceptance, 24 h cooling before change | Alert simulation only | Nomination/acceptance/removal service |
| **Children** | Under-18s excluded from pilot; later verifiable parental consent | Not applicable (no real users) | Age gate / exclusion check |
| **Elderly** | Slower speech, read-back, "ask my family", family-assisted enrolment with the user's own consent | Not built | UX test with seniors |
| **Withdrawal** | One tap or spoken "stop Kavach"; processing stops; data deleted per retention | Not built | Withdrawal endpoint + test |
| **Grievance** | In-app "Why was my payment held?"; escalation to Paytm grievance officer; published TAT | Decision explanation exists; no ticket/escalation workflow | Grievance SOP + owner |
| **DPIA / audit** | DPIA before launch; annual audit if significant data fiduciary (assumed) | Not started | DPIA v1 signed off |
| **Breach notification** | To be confirmed with compliance/legal; not specified here | No incident process | Incident runbook + DPDP counsel sign-off |

**Marathi and voice consent:** speech collection/processing needs its own opt-in, and Marathi is not yet supported; do not enrol Marathi speakers until both are ready.

---

## 4. RBI and regulatory readiness

| Obligation / source | Kavach position | Evidence | Status |
|---|---|---|---|
| **RBI April 2026 discussion paper** (hold, reconfirmation, trusted person, 24 h cooling) | Hold with cancel window and reconfirmation; trusted contact; cooling is **designed, not built**. Works with or during a mandatory hold. | `CASE_STUDY.md` §8.2; `decision.py`; `cases.py` | **PARTIAL**; final directions awaited |
| **RBI authentication directions** (1 Apr 2026) | Kavach **adds** a check and never weakens authentication; PIN is entered in the PSP/NPCI library; no PIN/OTP handling. | `guardrail.py` G2; architecture; `CASE_STUDY.md` §8.2 | **DESIGNED / BUILT** (no integration yet) |
| **RBI payment data localisation (2018)** | Production LLM, speech and logs must be India-resident; fallback chain restricted to India-resident providers. Prototype uses synthetic data. **Default fallback provider and vendor residency are not confirmed.** | `llm.py`; `CASE_STUDY.md` §8.2 | **GAP** — close before pilot |
| **NPCI TPAP guidelines** | No change to UPI rails; pre-initiation hold/risk scoring needs PSP bank written sign-off and NPCI's view on hold duration. | `CASE_STUDY.md` §8.4 | **OPEN** |
| **RBI FREE-AI framework (Aug 2025)** | Explainable decisions, human oversight (ops + case review), incident reporting, bias testing planned. | `CASE_STUDY.md` §8.2; `FAIRNESS.md` | **PARTIAL** (explainability built; bias/incident governance roadmap) |
| **Grievance redressal** | In-app explanation exists; escalation/TAT not built. | `decision.py`; `CASE_STUDY.md` §8.2 | **PARTIAL** |
| **PSP/bank remains regulated entity** | Kavach is a layer; the bank/PSP remains the decision-maker and regulated entity. No legal conclusion is offered. | `CASE_STUDY.md` §8.1 | **POSITION** |

---

## 5. Trust boundaries and threat model

Updated from [ARCHITECTURE.md](ARCHITECTURE.md) §3 for the V2 operations layer.

| Boundary | Threat | Current control | Residual risk / next step |
|---|---|---|---|
| **B1 Browser ↔ API / ops console** | Unauthenticated read of cases, VPAs, audit; unauthenticated customer-path writes; CSRF/XSS; exposed port | Loopback default; operator key on selected mutating routes; rate limit; no CORS middleware in `api.py` | **High for production:** read routes open; customer `assess`/`check` routes not operator-protected; no SSO/RBAC; no TLS/ingress. Put behind an authenticated gateway before non-loopback use. |
| **B2 API ↔ LLM provider** | Prompt injection via payee name, note or answer; unsafe wording; provider data retention/residency | Payee/answer text is untrusted; guardrail on every customer-facing sentence; LLM never decides; fallback; provider keys server-side only. Brief/copilot take a compact facts snapshot. | **Medium:** prompt injection into briefs/copilot not fully tested; no output DLP; provider DPAs/residency unconfirmed. Red-team + injection tests before pilot. |
| **B3 API ↔ audit/case DB** | Edit/delete rows; unauthenticated reset; DB theft; insider | Hash chain + `verify()`; redacted export; operator key on reset/seed; loopback. | **Tamper-evident only.** Anyone with filesystem access can delete the DB; no WORM, external anchor or per-event signature. No encryption at rest. |
| **B4 Voice/audio** | Audio retention, voice spoofing, scammer answering | Local voice service discards audio; no biometrics; check is evidence, not authentication; answers capped. | No hosted Indic STT/TTS wired; no liveness; no recording-consent record. |
| **B5 Prototype ↔ payment rails** | False impression of live integration | No Paytm/NPCI/PSP connection; synthetic payees; simulated alerts; no PIN handling. | Must stay clearly labelled; pilot integration is a separate build. |
| **B6 Ops console / analyst** | Over-broad access; misuse of copilot/briefs; trusted-contact abuse | Operator key (single shared secret); briefs never change decisions; copilot limited to facts snapshot. | No RBAC/actor identity (actor is a free-text field); no read audit; no break-glass. |
| **B7 Supply chain / licence** | GPL in `voice/`; dependency risk; secrets in env | Split licence documented; `.env` gitignored; no secrets in repo; no CI/SAST yet | GPL compliance review before distribution; SCA/SAST/DAST and secret scanning in CI. |

**Not a security certification.** No penetration test, threat-model review or architecture review by an independent party has been performed.

---

## 6. Enterprise roadmap (not built)

Ordered by what blocks a real pilot first:

| Priority | Capability | Why it gates the pilot / sale | Status |
|---|---|---|---|
| **P0** | Authenticated ops access (SSO/OIDC, roles: analyst, supervisor, auditor, admin), read + write authorisation, actor identity in audit | An open read API and shared key do not survive a bank security review; case data is PII | **ROADMAP** |
| **P0** | India-resident production providers + DPAs; data-flow map | RBI localisation; DPDP; currently unconfirmed | **ROADMAP** (gap) |
| **P0** | DPIA, consent/notice/withdrawal, retention + erasure, grievance workflow | DPDP; pilot with real users | **DESIGNED**, not built |
| **P0** | Real trusted-contact notification channel with consent + cooling-off; verified contact | Current alert is simulated; a trusted-contact alert that never arrives is worse than none | **ROADMAP** |
| **P0** | Incident-response runbook + on-call + pause/kill switch; DPDP breach and RBI reporting paths (confirm with compliance) | Pilot stop rules assume someone can pause; no formal process yet | **ROADMAP** |
| **P1** | WORM/external anchor, encryption at rest, KMS/HSM, key rotation, per-event signatures | Tamper-evidence with deletion/insider risk; bank audit expectations | **ROADMAP** |
| **P1** | Observability (OTel traces, SIEM, alerting, SLOs); backups/PITR/DR/SLA; multi-worker-safe rate limiting and case store | Detection and response at scale; SQLite + in-process buckets are single-node | **ROADMAP** |
| **P1** | Case-file export (redacted, chain-of-custody) and read-access audit | Evidence handover to banks/1930/LEA; audit-log export is not enough | **ROADMAP** |
| **P2** | SSO/SAML, SCIM, tenant isolation, admin console, SOC 2 / ISO 27001 readiness, independent pen test, model registry/change control, drift/fairness monitoring, LLM eval suite | Enterprise procurement and regulated model use; **not claimed now** | **ROADMAP** |

---

## 7. Model risk and fairness

| Item | State | Honest reading |
|---|---|---|
| **Model** | Explainable logistic regression, 12 features; trained at import on 12k synthetic rows, ~6% scams, 1% label noise; AUC 0.923 on a 6k synthetic holdout ([README.md](../README.md)). | Every score decomposes into signed log-odds reasons — strong for auditability. The AUC says nothing about field performance. |
| **Evaluation** | 300 synthetic scenarios (50% scams), 150/150 detected, 150/150 genuine released, 0 false blocks; risk model alone decides 147/150 scams before any question; the biller rule was tuned on the same set; payee features are hand-chosen ranges ([EVAL_REPORT.md](EVAL_REPORT.md) §7.2, §10). | **In-sample, saturated, upper bound.** Do not quote 100% as field accuracy. |
| **Fairness** | Hindi 88/88, English 62/62; all cells at the ceiling ([FAIRNESS.md](FAIRNESS.md)). | A ceiling run cannot show a disparity; it is not fairness evidence. Need held-out/real set with failures, confidence intervals, error rates by language, age band and city tier. |
| **Speech** | WER mean 0.170 on 3 TTS clips; hi1 0.111, hi2 0.400, en 0.000; n=3, one speaker ([FAIRNESS.md](FAIRNESS.md)). | Smoke test, not a benchmark; real telephone/elderly/code-switching audio will be worse. |
| **Guardrail** | 33/33 adversarial blocked, 17/17 benign passed; 0 substitutions in 759 turns; 12/12 templates pass. | Hand-written suite; add independent red-team + live sample review. |
| **LLM** | Offline keyword path evaluated; live LLM path not evaluated in the 300-scenario run ([EVAL_REPORT.md](EVAL_REPORT.md) §10). | Brief/copilot quality and injection resistance need their own eval. |
| **V2** | Planner, Trust Council, cases, copilot, export are covered by tests; **no new held-out/field evaluation**. | Treat V2 as product-complete for demo, evidence-incomplete for claims. |

**Mitigations already in the product:** LLM never decides; deterministic weights; guardrail; critical-band floor; risk-reduction cap (3.0 log-odds); offline fallback; explainable reasons; no protected attributes as features. **Missing:** model registry/change control, drift monitoring, fairness gate in CI, independent labels, human-review sampling process, live ASR benchmark.

---

## 8. Incident response

No formal SOC/IR plan exists. The prototype's safety posture is: **fail toward hold, never toward release**; guardrail blocks unsafe sentences; provider failure removes evidence rather than adding reassurance; the pilot has pre-registered pause rules.

| Severity | Example | Immediate action (proposed) | Owner |
|---|---|---|---|
| **P0 — Harm / privacy / security** | Unsafe agent sentence reaches a user and causes harm; PII exposure; DB compromise; unauthorised account use | **Pause checks / disable feature flag**; preserve audit + case DB (do not `reset`); notify pilot lead, compliance and PSP bank; engage incident commander; follow DPDP/RBI reporting as advised by counsel; root-cause + written report before resume. | Pilot lead + compliance |
| **P1 — Guardrail escape, provider/data incident** | Guardrail misses in sampled review; provider outage >X min; alert delivery failure | Triage within 1 hour; block the pattern; fall back to templates; notify affected users where required; review within 24 h. | Engineering + fraud ops |
| **P2 — Quality / ops** | Abandonment spike; hold backlog; brief/copilot error | Daily ops review; adjust thresholds only via pre-agreed change control; document. | Fraud ops + founder |
| **P3 — Cosmetic** | UI defect; wrong label | Normal backlog. | Engineering |

**Pilot pause rule:** any harmful guardrail escape, privacy incident, or evidence of discriminatory outcomes without a fix → **pause first, investigate, do not argue with the stop rule.** A pilot pause is **not** a substitute for regulatory reporting; timelines/obligations must be confirmed with compliance and the PSP bank. The current `/api/demo/reset` destroys evidence and is operator-key-protected; it must be disabled in the pilot environment.

---

## 9. Go-live gates checklist (before any real-user pilot)

| # | Gate | Evidence required | Owner | Status |
|---|---|---|---|---|
| G1 | PSP bank written sign-off (pre-initiation scoring/hold; NPCI view on hold duration) | Signed note / minutes | Founder + PSP partner | **Open** |
| G2 | DPIA v1 + counsel review; data-flow map; DPAs with all providers (India-resident) | Signed DPIA; provider DPAs | Compliance | **Not started** |
| G3 | Consent, notice, withdrawal, retention/erasure, grievance implemented and tested in pilot languages | UX + API tests + legal sign-off | Product + compliance | **Not built** |
| G4 | AuthN/AuthZ on ops console and all PII-bearing routes; roles; read audit; actor identity | Security test + IAM config | Engineering | **Partial** (roles, strict mode and named actors built; bank SSO and read audit are not) |
| G5 | Trusted-contact nomination/acceptance/cooling + real notification channel | End-to-end test with a test contact | Product + engineering | **Not built** |
| G6 | Incident runbook, on-call, kill switch, evidence preservation, reporting paths | Dry-run report | Pilot lead + compliance | **Partial** (audited pause switch, export and receipts built; runbook, on-call and reporting paths are not) |
| G7 | Held-out evaluation + fairness disaggregation with CIs; live ASR benchmark; guardrail/copilot red-team | Report | Founder + fraud/risk | **Partial** (V1 in-sample only) |
| G8 | Fraud-ops labelling SOP, blind review, tooling; pilot protocol pre-registered; power/base-rate plan | Signed protocol; SOP | Fraud/risk lead | **Not built** |
| G9 | Load/security review, pen test (or documented risk acceptance), dependency/licence audit, CI green | Report; CI run | Engineering | **CI partial; no pen test** |
| G10 | Production providers (LLM, speech) contracted, India-resident, with fallback; cost model | Contracts; data-flow map | Founder + procurement | **Open** |
| G11 | Feature flag + staged rollout + monitoring + pause authority named | Runbook; flag config | Engineering + PM | **Not built** |
| G12 | User research (30 interviews) and consent-copy comprehension in 3 languages | Notes; readout | Design + founder | **Not started** |

**Pilot cannot launch with any P0 gate open** (G1–G6, G8–G10). G7/G11/G12 must be complete or explicitly risk-accepted in writing.

---

## 10. Honest gap list and what we do not claim

**Not built / not verified:** SSO/RBAC, per-user auth on read routes, KMS/HSM, encryption at rest, WORM/external audit anchoring, SIEM/OTel/alerting, backups/DR/SLA, retention/erasure, consent service, trusted-contact lifecycle, real notification delivery, full case-file export, multi-tenant isolation, India-resident provider contracts, pen test, SOC 2, ISO 27001, DPDP audit, RBI endorsement, live ASR benchmark, field evaluation, independent fairness audit, model registry/change control, drift monitoring, LLM eval for brief/copilot.

**Built but limited:** audit is tamper-evident and locally mutable; operator key is a single shared secret on selected routes (not RBAC); rate limit is in-process and per-host (default **240** in `config.py`, while `docs/API_V2.md` says 120 — **doc drift**); redaction covers audit export only; `KAVACH_FORCE_OFFLINE` is documented but not implemented (`KAVACH_OFFLINE` is the working switch — **doc drift**); Trust Council is deterministic, and only briefs/copilot call an LLM; alerts are simulated; the payee "graph" is synthetic; `voice/` is GPL-3.0-or-later.

**What we do claim:** a runnable prototype with deterministic decisioning, a working guardrail, a verifiable hash chain, a persistent case lifecycle, an investigation trace, a redacted evidence export, optional operator key and rate limiting, and a test suite. That is a credible **enterprise layer for a demo**, not an enterprise-certified product.

---

*Related: [BUSINESS_BLUEPRINT.md](BUSINESS_BLUEPRINT.md), [PILOT_PLAYBOOK.md](PILOT_PLAYBOOK.md), [INVESTOR_ONE_PAGER.md](INVESTOR_ONE_PAGER.md), [EXECUTION_90_DAYS.md](EXECUTION_90_DAYS.md), [API_V2.md](API_V2.md), [ARCHITECTURE.md](ARCHITECTURE.md), [KNOWN_ISSUES.md](KNOWN_ISSUES.md).*
