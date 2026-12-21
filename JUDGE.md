# Kavach — Judge guide & proof pack

**AI that checks the *why* before the money leaves.**

> Paytm Build for India AI Hackathon · 20 December 2026 · Theme: **Trust as a product feature**  
> **Live app:** https://kavach-trust-os.vercel.app · **API:** https://kavach-trust-api.vercel.app/api/health  
> Public repo: https://github.com/gopanihitansh5-collab/kavach-trust-os · Author: Hitansh Gopani ([LinkedIn](https://www.linkedin.com/in/hitanshgopani/))  
> Prototype on synthetic data. No real user data, no Paytm affiliation, no money moves.

**Demo video:** https://youtu.be/3Nh7BA4WW4E

## Terminal 3

The owner's spending limits are sealed in a contract on the Terminal 3 testnet: `pausevault` 0.1.1, contract ID **1315**. An agent can only ask `check-payment` and hears `ALLOW`, `HOLD` or `BLOCK`.

| Claim | Check it |
|---|---|
| The app calls the contract, and never pays without its answer | `web-next/lib/vault/sealed.js`, `web-next/tests/sealed.test.mjs` |
| Whether the live site is connected right now | https://kavach-trust-os.vercel.app/api/vault/check |
| 232 checks on the network, all our own scripted tests | `contract/proof/` |
| The receipts are intact | `node contract/proof/verify.mjs` |
| IDs, digests and every agent identity | [README, What Terminal 3 adds](README.md#-what-terminal-3-adds) |

## Try it in 60 seconds

**Live, no install, no sign-up:** open https://kavach-trust-os.vercel.app

| Surface | Live URL | 60-second path |
|---|---|---|
| Trust Operations | https://kavach-trust-os.vercel.app/ | Seed → select the held case → AI brief → Cancel hold → Ask Kavach AI |
| Customer check | https://kavach-trust-os.vercel.app/customer | Digital arrest → answer → block → red-team guardrail |
| Judge & proof | https://kavach-trust-os.vercel.app/judge | Click the five live verification buttons |
| Governance | https://kavach-trust-os.vercel.app/governance | Roles, live control status, regulation-by-regulation position |
| Trust Graph | https://kavach-trust-os.vercel.app/graph | Follow a ring from shared handset to cash-out point |
| API health | https://kavach-trust-api.vercel.app/api/health | provider chain, model, version, case store |
| Audit export | https://kavach-trust-os.vercel.app/api/audit/export?limit=500 | hash-chained evidence (add `&redact=1` for PII masking) |
| llms.txt | https://kavach-trust-os.vercel.app/llms.txt | one-page guide for AI reviewers |

Run locally (optional):

```powershell
cd <repo>
.venv\Scripts\python.exe start.py       # builds Next if needed, starts API + UI, opens Chrome, seeds 6 cases
```

**No sign-up, no wallet, no API key needed for the demo.** The live LLM chain is optional; offline templates keep every flow working. The public repo ships the code; the live app runs on Vercel (Next.js + FastAPI) with cases and audit persisted in Neon PostgreSQL.

## The problem, in one scene

A 67-year-old receives a call from a "CBI officer" who says she is under digital arrest and must transfer ₹48,000 to a "safe custody" account for verification. Her PIN is correct. Her OTP is correct. Her device is hers. Every existing check passes — because she is the one approving the payment. The question is no longer *who is paying*; it is *why*.

Kavach scores the payment before it leaves, asks a short adaptive question set only when the risk warrants it, and then an explainable policy releases, holds for 60 minutes, or blocks and alerts a trusted contact. **The LLM never decides.**

## What is real right now

| Capability | Status | Proof / where |
|---|---|---|
| Explainable 12-feature risk model | **REAL** | `kavach/risk.py`; per-feature log-odds in `POST /api/payments/assess`; 0.923 AUC on synthetic holdout |
| Adaptive EVSI question planner | **REAL** | `kavach/planner.py`; every start/answer returns `planner.topic / why / expected_information_gain / candidates / stop_reason` |
| Deterministic policy 0.30 / 0.75 | **REAL** | `kavach/decision.py`; `decision.confidence`; thresholds from env; no LLM in action selection |
| Guardrail G1–G7 | **REAL** | `kavach/guardrail.py`; red-team forces “this payment is completely safe” → blocked by G1 and replaced; audit event `guardrail_blocked` |
| Trust Council (6 specialists) | **REAL** | `kavach/agents.py`; `investigation.agents[]` and `.stages[]` on every case; deterministic |
| Live web intelligence (Exa) | **REAL** | `kavach/enrichment.py`; on risky payments Graph Analyst runs a cached Exa search and records results in `investigation.web_intel`; evidence only, cannot move thresholds |
| Persistent case lifecycle | **REAL** | `kavach/cases.py`; SQLite locally, Neon PostgreSQL on Vercel; held → cancelled_hold / released_after_hold / reported; blocked → reported; 409 on invalid transitions |
| Trusted-contact alert simulation | **REAL, simulated delivery** | `POST /api/cases/{id}/alert`; auto-created on block; idempotent within 5 s; audit event; message explicitly says “simulated” |
| AI case brief | **REAL + fallback** | `POST /api/cases/{id}/brief`; live NVIDIA NIM; guardrail substitutes the customer-facing line if G1 fires; deterministic template offline |
| Analyst copilot | **REAL + fallback** | `POST /api/copilot/ask`; grounded in a compact portfolio facts snapshot; says LLM or deterministic; never changes decisions |
| Ops analytics | **REAL** | `GET /api/ops/summary`; value protected, typologies, funnel, outcomes, holds, guardrail blocks; demo portfolio labelled |
| Hash-chained audit + redacted export | **REAL** | `kavach/audit.py`; full re-hash on read; `/api/audit/export?redact=1` masks VPA/phone/card/PAN and reports pre-redaction chain validity |
| Provider chain + cooldown | **VERIFIED LIVE** | NVIDIA NIM nemotron-3.5-lightning-30b-a3b ≈1.0–1.5 s/call; fallback TokenRouter `deepseek/deepseek-v4.1-flash-1214-free`; deterministic templates; per-target cooldown |
| Grounded LLM extraction | **VERIFIED LIVE** | `merge_signals` in `kavach/agent.py` only accepts LLM signals supported by the answer text; neutral “Okay” run → hold, not block |
| Next.js UI (React) | **REAL** | `web-next/`: Trust Operations, /customer, /judge; SSR + client state; same-origin /api rewrite; no iframe/static wrapper |
| English-first UI | **REAL** | customer/ops/judge/seed/API defaults English; optional हिंदी toggle on customer + legacy demo |
| Stitch design direction | **REAL, design artifact** | Google Stitch MCP project `12804759006741116687`; `docs/design/stitch-0.png` + `.html`; built in Next.js, not shipped as HTML |
| Pipecat voice service | **VERIFIED, LOCAL** | `voice/`: Pipecat 1.19 + faster-whisper + Piper, .venv-voice Python 3.13; :8010; live session + 2 text turns returned WAV replies and ended block_and_alert (≈2.1 s/turn after warm); optional `--voice` |
| 300-scenario eval + 50 red-team | **MEASURED (synthetic)** | 150/150 scams stopped (148 block, 2 hold), 150/150 genuine released, 0 false blocks; 50/50 guardrail; in-sample |
| Tests / CI | **MEASURED** | **286 passed, 2 skipped** offline (`KAVACH_OFFLINE=1 pytest -q`, 20 Dec 2026); CI in `.github/workflows/ci.yml`; Playwright E2E harness in `scripts/e2e_next_smoke.mjs` |
| 45-day pilot | **DESIGNED, NOT RUN** | 50k treatment / 50k control; kill metric confirmed fraud loss per 10k users; `docs/PILOT_PLAYBOOK.md` |

## How it meets the judging criteria

| Criterion | How Kavach answers it |
|---|---|
| **AI is core** | Risk model, EVSI question choice, signal extraction, guardrail and Trust Council are AI/ML capabilities; remove them and the product stops. The LLM is constrained to interpretation and narrative, never the decision. |
| **Size of prize / right to win** | Paytm-scale distribution, payee graph and Indic voice reach; risk-based alternative to a blanket 1-hour hold. Business model, unit economics and sourced market numbers: `docs/BUSINESS_BLUEPRINT.md` + `docs/CASE_STUDY.md`. |
| **Regulatory realism** | RBI April 2026 discussion paper, DPDP minimisation, hash-chained evidence, opt-in pilot, trusted contact, no OTP/PIN capture, no claim of field accuracy. See `docs/ENTERPRISE_READINESS.md`. |
| **Execution** | Deployed Next.js UI + FastAPI API, live LLM + offline fallback, Neon-backed persistent cases and audit, 286 passing tests, CI, demo seed, evidence export, Trust Graph, Exa live enrichment, governance page. |
| **Kill metric** | Confirmed fraud loss per 10,000 users vs control; kill if reduction < 20% or abandonment > 3%; 50k/50k, 45 days, read at day 75. |

## Verify it yourself

```powershell
# live proof (no install)
$ui = 'https://kavach-trust-os.vercel.app'
(Invoke-RestMethod "$ui/api/health").version          # 2.0.0
(Invoke-RestMethod "$ui/api/ops/summary").kpis        # 6 seeded cases, value_protected 60998
(Invoke-RestMethod "$ui/api/audit?limit=3").chain_valid  # True

# offline deterministic core (local clone)
$env:KAVACH_OFFLINE="1"; .venv\Scripts\python.exe -m pytest -q          # 286 passed, 2 skipped
.venv\Scripts\python.exe eval\run_eval.py                             # 300 scenarios + 50 red-team
.venv\Scripts\python.exe scripts\security_check.py                    # 15 invariants
node scripts\e2e_next_smoke.mjs --url http://localhost:3000 --api http://127.0.0.1:8000
```

Or click the five buttons on **/judge**; each executes against the live API and shows the raw result.

## Architecture (five layers, one decision record)

```
Next.js UI (React)  ──/api proxy──►  FastAPI  ──►  SQLite (local) / Neon PostgreSQL (Vercel) cases + hash-chained audit
   /  /customer  /judge                 │
                                        ├─ risk.py      12-feature explainable model
                                        ├─ trust.py     beneficiary graph + mule score
                                        ├─ planner.py   EVSI next-question choice
                                        ├─ signals.py   10 fixed-weight signals
                                        ├─ agent.py     adaptive check + grounded extraction
                                        ├─ patterns.py  6 scam playbooks
                                        ├─ agents.py    Trust Council + brief + copilot
                                        ├─ decision.py  deterministic 0.30 / 0.75 policy
                                        ├─ guardrail.py G1–G7 on every utterance
                                        └─ cases.py     persistent lifecycle + alerts
LLM chain: NVIDIA NIM (nemotron-3.5-lightning) → TokenRouter free → deterministic templates
Voice (optional): browser → Pipecat → Whisper STT → CheckAgent → Piper TTS → browser (:8010)
```

**Hard rule:** *the model proposes; deterministic code decides.* The policy, thresholds, guardrail and signal weights are code. A provider outage removes evidence rather than adding reassurance.

## What we refuse to do

- **No unearned assurance:** G1 blocks “this payment is safe” while risk is high; the red-team button proves it live.
- **No credential requests:** G2 blocks any OTP/PIN/CVV/password ask; the agent never needs them.
- **No LLM decisions:** no model output can set the action, alter thresholds or release a payment.
- **No hidden money movement:** “block”, “hold” and “alert” are simulated lifecycle actions; no real UPI rail is connected.
- **No secret in the browser or repo:** `.env` is gitignored; keys are server-side only; `docs/CREDENTIALS_MAP.md` contains masked identifiers only.
- **No fabricated traction:** synthetic evaluation is labelled in-sample; no customers, revenue or partnerships are claimed.

## Honest limits

1. **Synthetic data, in-sample evaluation.** 100% detection/release on the 300-scenario set is not field accuracy. The biller rule was tuned on the same set. Real-data calibration is the pilot's job.
2. **No production certification.** No SOC 2, ISO 27001, PCI or DPDP audit. The enterprise doc maps real controls and marks RBAC/SSO/KMS/SIEM/DR as roadmap.
3. **No real payment rails.** No Paytm/NPCI/PSP integration, no PIN/OTP, no money movement.
4. **Serverless shape.** Live on Vercel (`kavach-trust-os.vercel.app` / `kavach-trust-api.vercel.app`) with cases and audit persisted in Neon PostgreSQL. Voice is **local-only** (CPU-bound, not exposed on the public demo). Durable cloud voice, WebRTC and barge-in are not built.
5. **Voice is local-only and CPU-bound.** Pipecat + Whisper small + Piper; ~3 s/audio turn warm; not exposed on the public demo; no WebRTC/barge-in.
6. **Fallback provider is slow.** TokenRouter free takes ~6–15 s; used only as fallback with a 30 s timeout, and the tested failure drill falls back to deterministic templates after one call.
7. **Rattle is not integrated.** `anthropics/rattle` is a research preview for a formally verified Rust-like language, not a stable Python/JS dependency and not security-audited. We reviewed it for proof-carrying ideas; integrating it would add an unaudited toolchain and delay the product. Our evidence is runtime verification (tests, hash chain, audit export), not formal proof.
8. **TwIL-8B is not integrated.** The referenced `webAI-Official/TwIL-8B` model card was reviewed as a candidate vision model; the shipped visual QA uses NVIDIA NIM + a local LLaVA 1.5 7B llamafile, and the product does not depend on either.
9. **Demo seed is deterministic and reset-able.** It is a showcase portfolio, not a benchmark; `/api/demo/reset` clears it.
10. **Alert delivery is simulated.** No SMS/email is sent; the message says so; this is a demo surface, not a notification provider.

## Built with

**Runtime:** Next.js 16 / React 19, Tailwind-free custom CSS (paper/ink/indigo/marigold), FastAPI, uvicorn, SQLite, scikit-learn, NumPy, httpx, Pydantic.  
**AI providers:** NVIDIA NIM (nemotron-3.5-lightning-30b-a3b, inkling-2-mini), TokenRouter free DeepSeek fallback, deterministic offline templates, Exa live web search (Trust Council graph stage; not configured = skipped gracefully).  
**Voice:** Pipecat 1.19, faster-whisper 1.2, piper-tts 1.9 (voice/ is GPL-3.0-or-later; rest MIT).  
**Design / vision:** Google Stitch MCP (design system + screen reference). NVIDIA vision models were attempted but the provider returned HTTP 503 "content safety screening temporarily unavailable"; a local LLaVA 1.5 7B llamafile (4.57 GB) was downloaded for offline QA but did not start on this Windows host. Actual visual QA was Playwright + screenshots + DOM/overflow assertions; see `docs/design/vision-review.md`.  
**Free research tools:** Monid free tools (TinyFish web/news search), Exa, OpenAlex, Semantic Scholar, Kaggle, Hugging Face. Runtime uses only server-side provider keys; research keys are documented, not shipped.  
**Hackathon research:** DoraHacks winning-patterns analysis (proof tables, judge-first structure, honest limits, refusal demo).

## Credentials & what was used

- **Runtime:** NVIDIA NIM key (live primary), TokenRouter key (fallback), Hugging Face token (model/dataset access), optional Vercel token (deploy config only; not deployed), Neon DB (verified connectivity; optional durable store, not wired).
- **Design/vision:** Stitch API key (project/screen generation, downloaded artifacts), NVIDIA vision model (QA attempt; provider safety screening returned 503 on the day, so local LLaVA was downloaded for offline review).
- **Research only, not runtime:** OpenAlex, Semantic Scholar, Kaggle, Monid (free search tools), Planet/PlantNet, T3, Stable Diffusion/other unrelated keys.
- **Not used:** unrelated personal/creative keys (T3, Stitch token beyond design, Planet, etc.). Full masked map: `docs/CREDENTIALS_MAP.md`.

## Repo map (V2)

```
start.py                 one-command launcher (API + Next + optional voice)
app.py                   FastAPI entry (v1-compatible)
kavach/                  planner, trust, patterns, agents, cases, privacy + v1 core
web-next/                Next.js app: /, /customer, /judge
web/                     legacy static demo + static Ops fallback
voice/                   Pipecat voice service
tests/                   173 tests (v1 + v2)
eval/                    300 scenarios + 50 red-team
scripts/                 setup, run, E2E, security, bench, credentials
docs/                    V2 API, business, enterprise, pilot, credentials, test report
JUDGE.md                 this file
```

## What we got wrong / fixed during the build

- **LLM over-extraction (fixed 19 Dec):** on a live neutral "Theek hai"/"Okay" answer, the LLM marked `on_call_instructed=true` and `known_beneficiary=false`, turning a genuine hold into a false block. `merge_signals` now only accepts LLM signals grounded in the answer text (or explicit yes/no for the asked topic). Verified live: neutral run → hold.
- **TokenRouter model id (fixed):** `1017-free` returned 404; corrected to `1214-free`.
- **Seed had no held case (fixed):** 0 held / 4 blocked / 2 released → 1 held / 3 blocked / 2 released, so the hold-resolution workflow is demonstrable.
- **Alert resend was not idempotent (fixed):** same channel + message within 5 s now returns the existing alert; no duplicate row.
- **Mojibake in Next metadata (fixed):** “Â·” / “â€”” replaced with proper UTF-8 punctuation.
- **Favicon 404 (fixed):** added `app/icon.svg`.
- **README drift (fixed):** V2 section added; V1 sections labelled as historical core.

## Team / honesty

Built by **Hitansh Gopani** ([LinkedIn](https://www.linkedin.com/in/hitanshgopani/) · [GitHub](https://github.com/gopanihitansh5-collab)) with AI coding agents (DeepSeek Harness, subagents for infra, frontend, business/enterprise, QA, and design). Some components were pre-existing from the Dec 16 submission (risk model, guardrail, decision policy, audit, voice, case study); the V2 layer, Next.js UI, Trust Council, cases, planner, business/enterprise docs, tests and evidence were built on 18–19 Dec 2026. All numbers in this repo are reproducible from the commands above or clearly labelled as estimates/assumptions. The prototype is not production-ready; the docs say so.
