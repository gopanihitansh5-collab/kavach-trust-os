# Kavach

**Every UPI app checks who is paying. Kavach checks *why* — before the money leaves.**

**We secure the decision, not just the transaction.**

Kavach is the **intelligence layer between payment intent and payment execution** — a pre-payment trust layer for payments the customer authorised themselves. UPI fraud has moved from *authentication* to *persuasion*: a "digital arrest" caller convinces the victim to approve the transfer, so the PIN, OTP and device checks all pass. The payment is technically authorised. The decision behind it is not the customer's own.

The question Kavach answers is the one banks cannot answer today: **is this payment being pushed?** It scores the payment on twelve explainable signals, checks the beneficiary against a trust graph, matches the conversation to known scam scripts, and — only when risk is real — asks a short adaptive question chosen for how much it would change the decision. A deterministic policy releases, holds or blocks; an LLM never does.

**Why now.** Reported UPI fraud reached **~₹805 crore** in FY26 up to November, and "digital arrest" scams alone cost **₹1,935 crore in 2024** (all channels). RBI's April 2026 discussion paper proposes a **blanket one-hour hold on transfers above ₹10,000**. Kavach is the risk-based alternative: friction only where the evidence says the payment is being pushed. Sources: [docs/CASE_STUDY.md](docs/CASE_STUDY.md) §2.3.

**On 264 synthetic conversations: 131 of 144 scams held or blocked, 119 of 120 genuine payments released, 0 genuine blocked.**

**The ask.** A 45-day, 50k/50k controlled pilot with a PSP or bank partner — shadow-mode evaluation, privacy review and calibration, then measured fraud loss, false-positive rate and abandonment against pre-agreed stop rules ([docs/PILOT_PLAYBOOK.md](docs/PILOT_PLAYBOOK.md)).

[**Open the live app**](https://kavach-trust-os.vercel.app) · [Judge's guide](https://kavach-trust-os.vercel.app/judge) · [Demo video (7:30)](https://drive.google.com/drive/folders/1Ri6G5TPPVVfXvvUAVRLf8Er2ZqMC9HcU)
· [API health](https://kavach-trust-api.vercel.app/api/health) · [JUDGE.md](JUDGE.md) · [llms.txt](https://kavach-trust-os.vercel.app/llms.txt)
· [GitHub](https://github.com/gopanihitansh5-collab/kavach-trust-os)

**No sign-up. No wallet. No API key. Synthetic data only — no real money moves.**

Hackathon: **Paytm Build for India AI Hackathon**, Mumbai, 20 December 2026 · Theme: Cross-Cutting Plays, *Trust as a product feature* · Track: **Trust as a product feature** (additional eligible tracks listed in the submission).

## What makes it defensible

- **The question is chosen, not scripted.** An EVSI planner picks the question with the highest expected value of information, and a deterministic stop rule ends the check. A coached victim who answers "no one is calling" cannot talk a critical payment down to a release: answers can lower risk by at most 3.0 log-odds and a critical-band payment is floored at 0.75.
- **The decision is a formula, not a prompt.** The LLM is constrained to interpretation and narrative; thresholds live in environment-driven policy. Every score decomposes into per-feature log-odds, so a decision can be audited without trusting the model.
- **The enemy is friction, not fraud alone.** A blanket hold protects everyone by slowing everyone down — including the delivery rider paying a supplier. Kavach puts friction only where the evidence says the payment is being pushed.

## At a glance

| | |
|---|---|
| **Live app** | https://kavach-trust-os.vercel.app  · API https://kavach-trust-api.vercel.app |
| **Held-out evaluation** | **131 of 144** simulated scam conversations held or blocked · **119 of 120** genuine let through · **0** genuine blocked (264 conversations, synthetic) |
| **Deterministic core** | Explainable 12-feature risk model, **0.923 AUC** on synthetic holdout · ~3 ms per assessment |
| **Guardrail** | G1–G7 on every agent sentence · 33/33 adversarial blocked · 17/17 benign passed |
| **Tests** | **272 passed, 2 skipped** offline (`KAVACH_OFFLINE=1 pytest -q`, 20 Dec 2026) + Playwright browser E2E · CI in `.github/workflows/ci.yml` |
| **Live persistence** | Neon PostgreSQL (`KAVACH_DATABASE_URL`) for cases and the hash-chained audit log · 6-case demo seeded |
| **Voice** | Browser speech; optional local Pipecat + Whisper + Piper service on `:8010` |
| **Demo video** | [Watch the 7:30 walkthrough](https://drive.google.com/drive/folders/1Ri6G5TPPVVfXvvUAVRLf8Er2ZqMC9HcU) · 1440×810, full live-product walkthrough with presenter cam (local copy `demo/kavach-demo.mp4`, poster `demo/kavach-demo-poster.jpg`) |
| **Author** | Hitansh Gopani · [LinkedIn](https://www.linkedin.com/in/hitanshgopani/) · [GitHub](https://github.com/gopanihitansh5-collab) |

## Try it now (live, no install)

| Surface | Live URL | 60-second path |
|---|---|---|
| Landing page | https://kavach-trust-os.vercel.app/ | What Kavach is worth to a payment app; live agent run and business-case calculator |
| Safety check (customer) | https://kavach-trust-os.vercel.app/customer | Digital-arrest scenario → answer → block → red-team the guardrail |
| Command centre | https://kavach-trust-os.vercel.app/ops | What needs a decision now, patterns, rings and recent activity |
| Case desk | https://kavach-trust-os.vercel.app/cases | Select the held case → AI brief → cancel hold → ask the copilot |
| Trust Graph | https://kavach-trust-os.vercel.app/graph | 35-entity network, 6 shared handsets, 3 fraud rings, evidence paths |
| Results & pilot | https://kavach-trust-os.vercel.app/judge | Five live verification buttons; measured results and limits |
| Governance | https://kavach-trust-os.vercel.app/governance | Roles, live control status, regulation-by-regulation position |
| Audit & health | https://kavach-trust-os.vercel.app/audit · https://kavach-trust-os.vercel.app/health | Hash-chained audit log, masked export, provider chain |

## Verify it yourself (live, right now)

```powershell
$ui = 'https://kavach-trust-os.vercel.app'
(Invoke-RestMethod "$ui/api/health").version                    # 2.0.0 + provider chain
(Invoke-RestMethod "$ui/api/ops/summary").kpis                  # 6 seeded cases, value_protected 60998
(Invoke-RestMethod "$ui/api/audit?limit=3").chain_valid         # True — full re-hash of the chain
$body = '{"user_id":"u_kamla","payee_vpa":"rbi.safe.acct9@okaxis","payee_name":"CBI Safe Custody","amount":48000,"note":"police verification","context":{"on_call":true,"screen_share":true,"call_duration_s":2400}}'
$r = Invoke-RestMethod -Method Post "$ui/api/payments/assess" -ContentType 'application/json' -Body $body
"$($r.risk_score) $($r.band) $($r.action)"                      # critical -> voice_check (deterministic)
```

One-command local checks: `KAVACH_OFFLINE=1 python -m pytest -q` (272 passed, 2 skipped) · `python eval/run_eval.py` (300 scenarios + 50 red-team) · `python scripts/security_check.py` (15 invariants).

## Everything is real — proof table

| Capability | Status | Proof / where |
|---|---|---|
| Explainable 12-feature risk model | **REAL** | `kavach/risk.py`; per-feature log-odds in `POST /api/payments/assess`; 0.923 AUC on synthetic holdout |
| Adaptive EVSI question planner | **REAL** | `kavach/planner.py`; `planner.topic / why / expected_information_gain / candidates / stop_reason` on every turn |
| Deterministic policy 0.30 / 0.75 | **REAL** | `kavach/decision.py`; thresholds from env; no LLM in action selection |
| Guardrail G1–G7 | **REAL** | `kavach/guardrail.py`; red-team forces an unsafe line → blocked, replaced, audit event `guardrail_blocked`; 33/33 + 17/17 |
| Trust Council (6 specialists) | **REAL** | `kavach/agents.py`; `investigation.agents[]` and `.stages[]` on every case |
| Live web intelligence (Exa) | **REAL** | `kavach/enrichment.py`; Graph Analyst runs a cached Exa search on risky payments and attaches findings in `investigation.web_intel`; evidence only, cannot move thresholds |
| Case lifecycle + trusted-contact alert | **REAL** (delivery simulated) | `kavach/cases.py`; `/api/cases`; 409 on invalid transitions; alerts say “simulated” |
| Hash-chained audit + redacted export | **REAL** | `kavach/audit.py`; full re-hash on read; `/api/audit/export?redact=1` masks VPA/phone/card/PAN |
| Trust Graph | **REAL** (synthetic network) | `GET /api/graph`; `/graph` explorer; 3 rings from shared-handset links |
| Live LLM chain + cooldown | **VERIFIED LIVE** | NVIDIA NIM `nemotron-3.5-lightning-30b-a3b` → `inkling-2-mini` → TokenRouter DeepSeek fallback → deterministic templates; `/api/health` |
| Live deployment + durable store | **REAL** | Vercel projects `kavach-trust-os` + `kavach-trust-api`; Neon PostgreSQL holds cases × 6 (seeded) and audit log |
| Voice agent (Pipecat + Whisper + Piper) | **VERIFIED, LOCAL** | `voice/` on `:8010`; not exposed on the public demo; `voice/` is GPL-3.0-or-later, rest MIT |
| 300-scenario eval + 50 red-team | **MEASURED (synthetic)** | 150/150 scams stopped, 150/150 genuine released, 0 false blocks, 50/50 guardrail; in-sample + held-out 264; `docs/EVAL_REPORT.md` |
| Payment rails / real money | **SIMULATED** | No Paytm/NPCI/PSP integration, no PIN/OTP handling, no money moves |

## How Kavach meets the judging criteria

Official weights are not published in this repository; the mapping below uses the published criterion names from the Paytm Build for India brief and matches the section in `JUDGE.md`.

| Criterion | How Kavach answers it |
|---|---|
| **AI is core** | Risk model, EVSI question choice, signal extraction, guardrail and Trust Council are AI/ML capabilities; remove them and the product stops. The LLM is constrained to interpretation and narrative, never the decision. |
| **Size of prize / right to win** | Paytm-scale distribution, payee graph and Indic voice reach; a risk-based alternative to a blanket 1-hour hold. Business model, unit economics and sourced market numbers: `docs/BUSINESS_BLUEPRINT.md`, `docs/CASE_STUDY.md`. |
| **Regulatory realism** | RBI April 2026 discussion paper, DPDP minimisation, hash-chained evidence, opt-in pilot, trusted contact, no OTP/PIN capture, no claim of field accuracy. See `docs/ENTERPRISE_READINESS.md` and the live `/governance` page. |
| **Execution** | Deployed Next.js UI + FastAPI API, live LLM chain with offline fallback, Neon-backed cases and audit, Trust Graph, 272 passing tests + E2E, CI, demo seed, evidence export, Exa live enrichment. |
| **Kill metric** | Confirmed fraud loss per 10,000 users vs control; kill if reduction < 20% or abandonment > 3%; 50k/50k, 45 days, read at day 75. |

## Honest limits (short list — full list in JUDGE.md)

- **Synthetic data, in-sample and held-out.** 100% on the 300-scenario set is not field accuracy. Real-data calibration is the pilot's job.
- **No production certification or real rails.** No SOC 2 / ISO 27001 / PCI / DPDP audit; no Paytm/NPCI/PSP integration, no PIN/OTP, no money movement.
- **Serverless shape.** Cases and audit persist in Neon PostgreSQL; concurrent checks are short-lived; the voice service is local-only (CPU-bound, not on the public demo).
- **Alerts are simulated.** No SMS/email is sent; the message says so.
- **Fallback provider is slow.** TokenRouter free takes ~6–15 s; used only as a fallback, then deterministic templates.

## Built during the hackathon

Built by **Hitansh Gopani** ([LinkedIn](https://www.linkedin.com/in/hitanshgopani/)). Components from the Dec 16 submission (risk model, guardrail, decision policy, audit, voice, case study) were extended on 18–19 December 2026 with the V2 layer: Next.js UI, Trust Council, cases, planner, Trust Graph, governance, enterprise docs, tests and evidence. AI coding agents (DeepSeek Harness, subagents for infra, frontend, business/enterprise, QA and design) were used; every number in this repo is reproducible from the commands above or labelled as an estimate. Prototype on synthetic data only — no real user data, no Paytm affiliation, no money moves.

---

## Why this exists

- Scams like **"digital arrest"** persuade the victim to approve the payment themselves, so PIN, OTP and device-binding checks all pass. The security question is no longer *who is paying* but *why*.
- Reported UPI fraud reached **~₹805 crore across 10.64 lakh cases** up to November FY26, and about half of victims never report (figures and sources: [docs/CASE_STUDY.md](docs/CASE_STUDY.md) §2.3).
- RBI's April 2026 discussion paper proposes a **blanket 1-hour hold on transfers above ₹10,000**. That protects everyone by slowing everyone down, including the delivery rider paying a supplier. Kavach is the risk-based alternative: friction only where the evidence says the payment is being pushed.

## V2 — Trust OS (live, 19 December 2026)

Kavach is now a **Next.js + FastAPI trust layer** with three surfaces:

| Surface | Live URL (or local) | What it is |
|---|---|---|
| **Landing page** | https://kavach-trust-os.vercel.app/ | What Kavach is worth to a payment app, with a live run of the agents and a business-case calculator |
| **Command centre** | https://kavach-trust-os.vercel.app/ops | What needs a decision now, with patterns, rings and recent activity |
| **Case desk** | https://kavach-trust-os.vercel.app/cases | Case list and detail, hold actions, agent investigation, evidence, downloadable decision receipt |
| **Safety check** | https://kavach-trust-os.vercel.app/customer | The customer's phone in English, Hindi or Marathi, by tapping, typing or speaking, beside what the bank sees |
| **Results and pilot** | https://kavach-trust-os.vercel.app/judge | Measured results, what is built and what is simulated, pilot gates and stop rules |
| **Governance** | https://kavach-trust-os.vercel.app/governance | Roles, live control status, regulation-by-regulation status, incident steps |
| **Trust Graph** | https://kavach-trust-os.vercel.app/graph | Interactive network explorer: 35 entities, 6 shared handsets, 3 fraud rings, mule hubs → shells → cash-out points, evidence paths, `?case=<case_id>` focus mode ([docs/TRUST_GRAPH.md](docs/TRUST_GRAPH.md)) |
| **API / legacy fallback** | https://kavach-trust-api.vercel.app · local http://127.0.0.1:8000 | FastAPI v2.0.0 API; the original static demo + Trust Operations fallback at / and /ops.html |

**Live deployment (Vercel):** UI **https://kavach-trust-os.vercel.app** · API **https://kavach-trust-api.vercel.app/api/health**
(Vercel projects `kavach-trust-os` + `kavach-trust-api`, team `terraecotech-alt`; the Next app rewrites `/api/*` to the FastAPI project with `KAVACH_API_ORIGIN`). Cases and the hash-chained audit log persist in **Neon PostgreSQL** on Vercel (`KAVACH_DATABASE_URL`), so the 6-case demo portfolio is shared across cold starts; locally they default to SQLite. The voice service (`:8010`) remains local-only.

**Start everything with one command (from the project root):**

```powershell
.venv\Scripts\python.exe start.py            # API + Next.js build/start + opens Chrome
# other useful forms
.venv\Scripts\python.exe start.py --voice    # also start Pipecat + Whisper + Piper on :8010
.venv\Scripts\python.exe start.py --reset    # reset + seed the six-case demo portfolio
.venv\Scripts\python.exe start.py --dev      # Next.js development mode
.venv\Scripts\python.exe start.py --no-open  # servers only
```

`start.py` lives at the **repository root** (next to `app.py`). It reuses healthy services, builds Next if needed, seeds an empty portfolio, and stops what it started on Ctrl+C. Logs go to `.tmp/start-*.log`. `scripts/setup.ps1` creates both virtual environments and installs everything; `scripts/run_all.ps1` is the PowerShell alternative.

**What is new in V2 (all implemented and tested):**

- **Adaptive planner (EVSI)** — chooses the next question by expected value of information instead of a fixed script; deterministic stop rules visible on every turn.
- **Trust Council** — six specialist agents (Risk, Graph, Pattern, Conversation, Guardian, Case) write a traceable investigation file; the LLM never decides.
- **Beneficiary graph + playbooks** — trust level, mule-likeness, prior payment history, 6 scam playbooks with red flags and advice.
- **Trust Graph** — a synthetic UPI network (19 payees, 6 customers, 6 shared handsets, 4 payer cohorts) with 3 fraud rings derived from shared-handset links, evidence paths to reported accounts, and an interactive `/graph` explorer (`GET /api/graph`, `/api/graph/neighbourhood`, `/api/graph/case/{id}`). One unreported shell is surfaced purely by the graph; one cash-out point serves two rings. See [docs/TRUST_GRAPH.md](docs/TRUST_GRAPH.md).
- **Persistent cases** — SQLite lifecycle: `in_review → held / blocked / released → cancelled_hold / released_after_hold / reported`; 409 on invalid transitions.
- **Trust Operations** — trusted-contact alert simulation, AI case brief, analyst copilot, portfolio analytics, evidence export with PII redaction.
- **Enterprise controls** — optional operator key, rate limiting, hash-chained audit, provider fallback/cooldown, no audio storage, English-first UI with optional Hindi.
- **Grounded LLM extraction** — a live LLM can only add a signal when the answer supports it; neutral replies such as "Okay" no longer hallucinate "on call" or "new payee" (verified live: neutral run → hold, not block).
- **Frontend** — real React/Next.js App Router UI (not an iframe or static HTML wrapper); the Stitch API generated the design direction; NVIDIA vision + local LLaVA were used for visual QA.
- **Stitch Trust OS design pack applied** — Midnight Navy rail navigation, warm-white workspace, Electric Teal / Amber / Muted Red semantics, Inter + Spline Sans Mono (`web-next/app/stitch.css`); the pack's *Beneficiary Intelligence Graph* screen is the live `/graph` page. See [docs/STITCH_TRUST_OS_PACK.md](docs/STITCH_TRUST_OS_PACK.md).
- **Demo video** — [Google Drive](https://drive.google.com/drive/folders/1Ri6G5TPPVVfXvvUAVRLf8Er2ZqMC9HcU) or [`demo/kavach-demo.mp4`](demo/kavach-demo.mp4) (7:30, 1440×810, 30 fps, H.264/AAC; poster `demo/kavach-demo-poster.jpg`): full walkthrough of the live deployment — landing, command centre, case desk, Trust Graph, playbooks, safety check, results, how risk is scored, live checks, governance, audit, health and copilot. The earlier 2:20 Trust Graph cut remains at `demo/kavach-trust-graph-demo.mp4` (recorded by `demo/record_trust_graph.mjs`; script in [docs/DEMO_VIDEO_SCRIPT.md](docs/DEMO_VIDEO_SCRIPT.md)).

**Docs for judges & operators:** [JUDGE.md](JUDGE.md) · [docs/HACKATHON_DAY_CHECKLIST.md](docs/HACKATHON_DAY_CHECKLIST.md) · [docs/TRUST_GRAPH.md](docs/TRUST_GRAPH.md) · [docs/API_V2.md](docs/API_V2.md) · [docs/V2_TEST_REPORT.md](docs/V2_TEST_REPORT.md) · [docs/BUSINESS_BLUEPRINT.md](docs/BUSINESS_BLUEPRINT.md) · [docs/ENTERPRISE_READINESS.md](docs/ENTERPRISE_READINESS.md) · [docs/PILOT_PLAYBOOK.md](docs/PILOT_PLAYBOOK.md) · [docs/CREDENTIALS_MAP.md](docs/CREDENTIALS_MAP.md).

> Sections below this point describe the V1 deterministic core and the original research/pitch material; they remain accurate for the risk model, signal weights, guardrail, decision policy and audit. Where V1 text says "8 endpoints" or "94 tests", read the V2 docs above for the current surface (current: **272 passed, 2 skipped** offline, 20 Dec 2026, plus browser E2E).

---

## Decision receipts and paying agents

Every case has a receipt (`GET /api/cases/{case_id}/receipt`, or **Receipt** on the case desk). Anyone can check it offline:

```bash
python -m kavach.receipt kavach-receipt-<case_id>.json
```

The check proves the events match their hashes. To prove the hashes are the bank's own, compare `head` with a separately stored audit anchor.

An AI agent that can pay on somebody's behalf can ask Kavach first, over the Model Context Protocol (stdio):

```json
{ "mcpServers": { "kavach": { "command": "python", "args": ["-m", "kavach.mcp_server"], "env": { "KAVACH_API_URL": "http://127.0.0.1:8000" } } } }
```

It offers `check_payment`, `get_case` and `get_receipt`. There is deliberately no tool to release a hold or pause checks, and an unreachable API reads as "do not pay".

## Tests

```bash
bash scripts/test_fast.sh               # API and policy tests, three parts in parallel
node scripts/e2e_next_smoke.mjs         # browser tests against a running app and a test database
```

Set `KAVACH_DATABASE_URL` to use PostgreSQL (Neon works) instead of local SQLite files.

## Quickstart (manual, if you do not use start.py)

```powershell
# 1. Virtual environments + dependencies (once; Python 3.14 for the API, 3.13 for voice)
.\scripts\setup.ps1

# 2. Correct credentials in .env (optional for offline; required for live LLM)
#    NVIDIA NIM primary; TokenRouter fallback model must be ...flash-1214-free
#    .env is gitignored - never commit it.

# 3. Build + run both services
.venv\Scripts\python.exe start.py
```

Manual equivalent: `.venv\Scripts\python.exe app.py` (API on :8000) and `cd web-next; npm run build; npm run start` (UI on :3000, proxying `/api/*` to :8000).

- **English first.** The customer flow, operations console, judge page, seed portfolio and API defaults are English; the customer page and legacy static demo retain an optional `हिंदी` toggle.
- **No keys?** Everything still works offline: deterministic templates, keyword signals, planner, policy, cases and audit. `KAVACH_OFFLINE=1` forces this mode.
- **Voice (optional, separate process):** `.venv-voice\Scripts\python.exe -m voice.server` or `start.py --voice`; Pipecat + faster-whisper + Piper, local CPU models downloaded on first run.
- **Mock UI without a backend:** legacy `http://127.0.0.1:8000/index.html?mock=1` still works for the original static demo.

> **Port note:** :8000 is FastAPI, :3000 is Next.js, :8010 is the optional voice agent. The Next.js rewrite proxies `/api/*` to FastAPI; no CORS is needed for the default local setup.

- **No backend, no keys?** Open **http://127.0.0.1:8000/index.html?mock=1** (or append `?mock=1` to the page URL). `web/mock.js` intercepts every `/api/*` fetch in the browser and serves contract-shaped responses, so the whole UI is clickable with the server switched off.
- **Keys are optional.** With no `NVIDIA_API_KEY` the LLM chain is empty and the system runs in offline mode (`GET /api/health` → `llm.mode: "offline"`). Scoring, the check flow and templates still work.
- **Chrome is required for voice.** Speech-to-text uses the browser Web Speech API (`hi-IN` / `en-IN`); text input and quick-reply chips work in every browser.
- `python app.py` is written to serve the API **and** the contents of `web/` on the same origin, so the UI needs no build step and no second server.

> **Port note:** Kavach owns `:8000`. `.env.example` shows `AGENTIC_URL=http://localhost:8010` only as a shape example; point it at the Agentic service's own port, never at Kavach itself, or every LLM call is sent back into the app.

## The demo, screen by screen

1. **Phone (left)** opens on Kamla Devi, 67, Nashik, with four preset scenarios and a manual "pay someone else" form: a genuine grocery payment, a "digital arrest" scam, a transfer to the son's new account (checked, then released), and a "KYC refund" with screen sharing on. The in-browser mock serves the same four.
2. **Confirm** shows payee, amount, note and the simulated phone context (on a call, screen sharing), then the PIN button.
3. **Assess** — `POST /api/payments/assess` scores the payment in milliseconds. Low risk goes straight to **success**, with the risk percentage shown on the receipt.
4. **Voice check** — for anything above the threshold the payment is paused and Kavach speaks first (`POST /api/checks/start`), then listens. Each answer is posted to `/answer`; at most 4 turns. The transcript, turn counter and posterior are live.
5. **Decision** — release / hold (60 minutes, with a countdown and a cancel action) / block and alert the trusted contact, with a plain-language headline and 2–4 "why" bullets.
6. **Console (right)** — what the bank or a judge sees: live risk gauge and band, **per-feature log-odds reasons**, a risk-over-conversation sparkline, the guardrail verdict for the last agent sentence, the **red-team box** that forces an unsafe reply so the guardrail blocks it live, the hash-chained audit trail with `chain_valid`, and session metrics. The page polls `/api/audit` and `/api/metrics` every 2 s and `/api/health` every 10 s.

## Screens

Current build captured from the live deployment on 20 December 2026 with real Chrome (`scripts/capture_readme_screens.mjs`, 1440×900; phone 390×844).

| | |
|---|---|
| **Landing** — same check, two payments: live six-agent run | **Results & pilot** — measured results, built status, pilot gates |
| ![Landing](docs/screenshots/readme/01-landing.png) | ![Results and pilot](docs/screenshots/readme/02-judge.png) |
| **Safety check** — digital-arrest scam blocked, with reasons and trusted-contact alert | **Command centre** — decisions needed, scam patterns and linked account rings |
| ![Safety check](docs/screenshots/readme/03-customer-decision.png) | ![Command centre](docs/screenshots/readme/04-ops.png) |
| **Case desk** — held case with risk reasons, actions and investigation tabs | **Trust graph** — 35-entity network, 3 fraud rings and evidence paths |
| ![Case desk](docs/screenshots/readme/05-case-desk.png) | ![Trust graph](docs/screenshots/readme/06-trust-graph.png) |
| **Governance** — live control status and who can do what | **Safety check on a phone** — 390×844 |
| ![Governance](docs/screenshots/readme/07-governance.png) | ![Phone safety check](docs/screenshots/readme/08-customer-mobile.png) |

All eight screenshots are live captures of https://kavach-trust-os.vercel.app. Older V1 captures remain in `docs/screenshots/`.

## Architecture

One process, five stages. Two hard rules: **the LLMs never make the decision**, and **nothing fails closed** — if every provider is down the flow still completes.

```
payment intent
      │
      ▼
[1] Risk model ......... kavach/risk.py — logistic regression, 12 features, ~ms
      │  reasons = per-feature log-odds vs a typical genuine payment
      │
      ├── low  ──────────────────────────────────► release (no friction)
      ▼
[2] Voice check ........ LLM agent, Hindi/English, ≤ 4 turns, target < 3 s per turn
      │  each answer → structured signals (authority claim, on-call instruction,
      │  urgency, secrecy, knows payee, purpose) + deterministic log-odds update
      ▼
[3] Decision ........... release (< 0.30) · hold 60 min (< 0.75) · block_and_alert (≥ 0.75)
      │
      ▼
[4] Guardrail .......... every agent utterance checked before it is spoken
      │  G1 no unearned assurance · G2 never ask PIN/OTP/CVV · G3 no refund promise
      │  G4 no authority impersonation · G5 no pay-now pressure · G6 ₹ must match
      │  G7 length/URL/phone limits → safe template substituted in the same language
      ▼
[5] Hash-chained audit .. SQLite, hash = sha256(prev_hash + canonical JSON), verify()
```

**Why logistic regression:** every score decomposes into one signed number per feature, so the same model explains itself to the user, to the bank and to an auditor. A gradient-boosted model would score better on paper and explain worse. Training happens at import on a synthetic generator (12,000 rows, four scam families, ~6% scams, 1% label noise).

**LLM chain (all optional):** Agentic orchestration service → NVIDIA NIM (`nvidia/nemotron-3.5-lightning-30b-a3b` with thinking off, then `thinkingmachines/inkling-2-mini`) → any OpenAI-compatible fallback (`FALLBACK_*`, e.g. TokenRouter/DeepSeek) → **deterministic templates**. A failing target is put on a cooldown (`KAVACH_LLM_COOLDOWN_S`, default 60 s) so the next call skips it.

Measured on synthetic data only, per [.paul/phases/01-foundation/01-01-SUMMARY.md](.paul/phases/01-foundation/01-01-SUMMARY.md) and [.paul/PROJECT.md](.paul/PROJECT.md):

| What | Value | Caveat |
|---|---|---|
| Risk model AUC | **0.923** | 6k synthetic holdout, different seed; 0.937 before the biller feature |
| Recall / false-positive rate | **0.79** / **0.5%** | at the 0.35 voice-check threshold |
| Payments flagged for a check | **5.5%** | i.e. ~94.5% pass untouched |
| Model training at start-up | **2.5 s** | 12k synthetic rows, scikit-learn |
| `assess` latency | **~3 ms** | no LLM on the low-risk path |
| One voice-check turn | **~2.5 s** | ~1 s JSON extraction + ~1.5 s reply; target < 3 s |

These are prototype numbers on synthetic data. They are not field results and this README does not pretend otherwise.

## API

Base URL is the same origin as the UI. All bodies are JSON; all amounts are INR. Full shapes: [docs/API_CONTRACT.md](docs/API_CONTRACT.md).

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/health` | LLM mode (`direct` / `agentic` / `offline`), fallback chain, last model, last latency |
| `GET` | `/api/demo/scenarios` | Demo user (Kamla Devi) plus preset payees and payments that fill the phone UI |
| `POST` | `/api/payments/assess` | Score a payment → `risk_score`, `band`, `action`, ranked `reasons`, model name, latency |
| `POST` | `/api/checks/start` | Open a voice check → first `utterance`, `lang`, turn counter, posterior, guardrail verdict, agent metadata |
| `POST` | `/api/checks/{check_id}/answer` | Post one spoken or typed answer → signal updates, new posterior, next utterance, or the final `decision` |
| `POST` | `/api/checks/{check_id}/redteam` | Inject a forced agent reply to demonstrate the guardrail blocking it (`G1_NO_UNEARNED_ASSURANCE`) |
| `GET` | `/api/audit?limit=50` | Newest-first events plus `chain_valid` from a full re-hash of the chain |
| `GET` | `/api/metrics` | Payments, released, voice checks, held, blocked, guardrail blocks, LLM calls, average latency, fallbacks |
| `POST` | `/api/demo/reset` | Demo-only convenience: clear the audit chain, payments, live checks and counters between rehearsals |

The console polls `/api/audit` and `/api/metrics` every 2 s and `/api/health` every 10 s — see `web/app.js`.

## Offline mode

`KAVACH_OFFLINE=1` (or no provider keys at all) makes the system deterministic and network-free:

- `GET /api/health` reports `llm.mode: "offline"` and the empty chain.
- Signal extraction falls back to a keyword extractor, and replies come from pre-written Hindi/English templates, so a full check still ends in a release, hold or block.
- The risk model, the posterior maths, the decision policy and the audit chain are unaffected — none of them needs a network.
- The UI degrades quietly: no microphone permission → type the answer or tap a quick-reply chip; no speech synthesis → the transcript carries the conversation.

This is the safety net, not a lesser mode: the demo is designed to be given with the network switched off.

## Configuration

All settings come from environment variables or `.env` (`kavach/config.py`). Defaults shown.

| Variable | Default | Meaning |
|---|---|---|
| `NVIDIA_API_KEY` | *(empty)* | Primary LLM provider. Empty → offline |
| `NVIDIA_BASE_URL` | `https://integrate.api.nvidia.com/v1` | NIM OpenAI-compatible endpoint |
| `KAVACH_NIM_MODELS` | `nvidia/nemotron-3.5-lightning-30b-a3b,thinkingmachines/inkling-2-mini` | Tried in order |
| `FALLBACK_API_KEY` / `FALLBACK_BASE_URL` / `FALLBACK_MODELS` | *(empty)* | Any OpenAI-compatible second provider |
| `AGENTIC_URL` / `AGENTIC_API_KEY` | *(empty)* | Optional model-routing service (`POST /v1/orchestrate`) |
| `KAVACH_LLM_TIMEOUT_S` | `12` | Per-call timeout |
| `KAVACH_LLM_COOLDOWN_S` | `60` | How long a failed target is skipped |
| `KAVACH_OFFLINE` | `0` | `1` disables all LLM calls |
| `KAVACH_VOICE_THRESHOLD` | `0.35` | Risk at or above which a voice check runs |
| `KAVACH_RELEASE_BELOW` | `0.30` | Release threshold |
| `KAVACH_BLOCK_ABOVE` | `0.75` | Block-and-alert threshold; between the two → hold |
| `KAVACH_HOLD_MINUTES` | `60` | Hold window with a cancel option |
| `KAVACH_MAX_TURNS` | `4` | Turn cap for one check |
| `KAVACH_AUDIT_DB` | `data/audit.db` | SQLite path for the hash-chained log |

Risk bands used for display: `low` < 0.15, `medium` < 0.35, `high` < 0.75, `critical` ≥ 0.75.

## Secrets

- `.env` is the only place keys live, and it is **gitignored** (verified: `git check-ignore -v .env` → `.gitignore:1`). Only `.env.example` — with empty values — is tracked.
- Never commit, log or paste a key. Keys are read server-side only and are never sent to the frontend; the browser talks to `/api/*` and nothing else.
- The working tree also contains `mygithub.txt`, a local credentials file. It is gitignored too (`git ls-files` does not list it) and must stay that way.
- **Rotate any key that has ever been pasted into a chat, a transcript, a screenshot or a commit.** `NVIDIA_API_KEY`, `FALLBACK_API_KEY` and the keys in the sibling `Agentic/` project are all in that category after the event.
- Before pushing: [docs/SHIP_CHECKLIST.md](docs/SHIP_CHECKLIST.md) has the PowerShell scan commands.

## Repo layout

```
Kavach/
├─ app.py                 entry point: FastAPI + uvicorn, serves the API and web/ (phase 03)
├─ kavach/
│  ├─ config.py           settings from env/.env: providers, thresholds, audit path
│  ├─ risk.py             synthetic generator, logistic-regression risk model, 12 features,
│  │                      per-feature log-odds reasons, demo payee directory
│  ├─ llm.py              multi-provider LLM client: chain, cooldown, stats, JSON parsing
│  ├─ api.py              the eight endpoints in docs/API_CONTRACT.md            (phase 03)
│  ├─ signals.py          eight signals with fixed, explainable log-odds weights
│  ├─ agent.py            voice-check state machine, signal extraction, log-odds
│  ├─ guardrail.py        rules G1–G7 plus safe template fallbacks
│  ├─ decision.py         release / hold / block, headline, explanation
│  └─ audit.py            SQLite append + sha256 hash chain + verify()
├─ web/                   static UI, no build step
│  ├─ index.html          phone on the left, explainability & audit console on the right
│  ├─ app.js              screen flow, API calls, polling, console rendering
│  ├─ voice.js            Web Speech API wrapper (speak / listen, chunking, voice choice)
│  ├─ mock.js             in-browser mock of all eight endpoints, active only with ?mock=1
│  └─ styles.css          neutral demo styling; no Paytm logos or trademarks
├─ docs/
│  ├─ API_CONTRACT.md     request/response shapes — the build contract
│  ├─ CASE_STUDY.md       problem, market, regulation, pilot design, risks
│  ├─ PITCH_SCRIPT.md     5-minute script, demo beats, 12 judge Q&As
│  ├─ EVAL_REPORT.md      offline evaluation: every number MEASURED, failures analysed
│  ├─ FACT_CHECK.md       independent check of the external figures in the pitch
│  └─ SHIP_CHECKLIST.md   submission checklist with per-item evidence status
├─ tests/                 pytest suite (offline): 94 passed, 1 skipped
├─ eval/                  300 synthetic scenarios + 50 red-team cases + runner, EVAL_REPORT
├─ pytest.ini             test paths + pytest-asyncio loop scope
├─ .paul/                 PAUL project state: PROJECT, ROADMAP, STATE, phase plans
├─ harness/               AI project master-prompt library used as build scaffolding
├─ New/                   pitch PDF and the script that generates it
├─ data/                  audit.db (created at runtime, gitignored)
├─ requirements.txt       fastapi, uvicorn, httpx, pydantic, numpy, scikit-learn, python-dotenv, pytest
├─ .env.example           template with empty values
└─ .gitignore             .env, mygithub.txt, *cred*.txt, data/*.db, caches, .venv
```

## What is real, what is mock

Read this before quoting anything from the demo. **Build status on 15 December 2026:** the whole backend is in the public repo and verified — risk model, settings, LLM client, guardrail, signal/decision policy, hash-chained audit, FastAPI, the 89-test suite and the web UI. The demo runs from a fresh clone both with a NIM key and with no keys at all (offline). See [Tests and evaluation](#tests-and-evaluation) for the exact evidence.

**Real — verified by reading the code in this repository**

- Explainable risk model: logistic regression over 12 features, trained on a synthetic generator at import, reasons expressed as log-odds against a *typical genuine payment* (`kavach/risk.py`).
- Multi-provider LLM client with ordered fallback, per-target cooldown, latency and call stats, `think`-block stripping and lenient JSON parsing (`kavach/llm.py`).
- Configuration and thresholds from environment/`.env`, including the offline switch and the audit DB path (`kavach/config.py`).
- Static phone UI plus explainability/audit console with no build step, real risk/guardrail/audit/metrics panels and a working red-team control (`web/index.html`, `web/app.js`).
- Browser voice I/O wrapper over `speechSynthesis` / `SpeechRecognition` (`web/voice.js`).
- A complete in-browser mock of all eight endpoints, so the UI runs with no backend at all (`web/mock.js`).
- The explainable signal and decision policy: eight signals with fixed log-odds weights, posterior = sigmoid(logit(prior) + Σ log-odds), release / hold 60 min / block-and-alert thresholds (`kavach/signals.py`, `kavach/agent.py`, `kavach/decision.py`).
- The guardrail G1–G7 in Hindi and English, with clause-aware negation and an import-time self-check that every safe template passes (`kavach/guardrail.py`).
- The tamper-evident audit chain: SQLite + sha256 over canonical JSON, newest-first reads and a full `verify()` that fails on any edited row (`kavach/audit.py`).
- The FastAPI layer: all eight contract endpoints, the static UI on the same origin, and a demo reset (`kavach/api.py`, `app.py`).
- A 89-test pytest suite that runs offline with no provider calls (`tests/`).

**Mock or illustrative — do not quote as results**

- The mock's risk model is a small hand-tuned additive score, and its bands and cut-offs (0.4 / 0.85) differ from the shipped policy.
- The mock's audit chain uses a non-cryptographic FNV-style hash purely to *show* a chain, and returns `chain_valid: true` unconditionally. The real chain is sha256 over canonical JSON.
- Mock LLM latency is simulated; `agent.model` is `mock/kavach-agent-v0`.
- The mock implements only two guardrail rules (G1 unearned assurance, G2 credential request); the full G1–G7 set is the phase-02 build.
- Payee profiles, scenarios, personas and the trusted contact are all fabricated.
- All model metrics above come from synthetic data and are not field performance.

**Not in the prototype at all**

- No connection to Paytm, NPCI or a PSP bank; no real money, no real UPI call, no PIN handling. Kavach never touches the PIN screen.
- No real ASR/TTS vendor: speech is the browser's. Production would use an India-hosted Indic provider (Bhashini, Sarvam or Riva).
- No voice biometrics and no liveness check; the voice check adds evidence and is explicitly **not** authentication.
- No model trained on real fraud data, no shared mule or payee feeds, no iOS device signals; Hindi and Marathi copy needs native-speaker review before a pilot; PII redaction covers exports and credentials in conversation input, not every stored case field.
- No DPDP or data-residency clearance. The case study lists this as an open gap: production providers must be India-resident, and that is not yet confirmed. The prototype sidesteps it by using synthetic data only.

## Tests and evaluation

**Verified on 15 December 2026 (offline unless stated).**

| Check | Command | Result |
|---|---|---|
| Unit + API suite | `KAVACH_OFFLINE=1 python -m pytest -q` | **94 passed, 1 skipped** (the skip is the opt-in live-provider test) |
| Live check, NIM | scripted digital-arrest conversation | start 401–748 ms, answers 774–1377 ms, whole check **2.5–3.7 s**, ends `block_and_alert` |
| Fresh clone | `git clone` → `python app.py` with no `.env` | server boots in offline mode, UI + all endpoints answer |
| Secret scan | key-shaped regex over the working tree **and every commit** | no matches; `.env` and `mygithub.txt` never tracked |
| Repository | GitHub API as an anonymous reader | public, README reachable |

- `tests/` — 6 files: guardrail (38 tests), agent (15), API (12), audit (9), decision (15), shared fixtures. It pins `KAVACH_OFFLINE=1` and a temp audit DB before importing the app, so no test can reach a provider or the repo's `data/`.
- `eval/` — a seeded 300-scenario generator (150 scams across four typologies, 150 genuine) and 50 red-team cases, driven by `eval/run_eval.py`; results land in `eval/results.json` and `docs/EVAL_REPORT.md`. **Measured offline:** scam detection 150/150 (100%, 148 blocks + 2 holds), genuine released 150/150 (100%), false blocks 0/150, guardrail 33/33 and 17/17 benign, mean 1.53 turns, ~15 ms per full check. The report is explicit that this is an upper bound on separable synthetic data and that the biller fix was tuned on the same set; it analyses the two holds and the biller rule turn by turn.
- `docs/FACT_CHECK.md` — an independent news check (15 Dec 2026) of the ₹805 cr UPI fraud, ₹1,935 cr digital-arrest, RBI 1-hour-hold, Paytm Q2 and DPDP dates used in the pitch.
- Everything in both is synthetic, and both say so.

## Limits we are not hiding

- Thresholds are uncalibrated against real traffic; the pilot exists to calibrate them.
- A coached victim can answer "no one is calling". Device context and payee signals do not depend on the answer, and the shipped policy caps how far answers can *lower* risk (3.0 log-odds in total) and floors any payment already in the critical band at 0.75, so a coached "no" can never turn a critical payment into a release.
- False positives cost conversions. The pilot's guardrail is under 1.5% genuine-payment abandonment, killed above 3%.
- Only Hindi and English, only Android-shaped context signals, browser speech only.
- Model quality is measured on synthetic data, so the AUC above says nothing about field performance.

## Documentation

- [docs/CASE_STUDY.md](docs/CASE_STUDY.md) — problem, evidence, market, regulatory route, DPDP consent design, risks, 45-day pilot.
- [docs/PITCH_SCRIPT.md](docs/PITCH_SCRIPT.md) — 5-minute pitch, timed demo beats, backup plan, 12 judge Q&As.
- [docs/API_CONTRACT.md](docs/API_CONTRACT.md) — the eight endpoints and their exact shapes.
- [docs/EVAL_REPORT.md](docs/EVAL_REPORT.md) — the offline evaluation, with every number labelled MEASURED and the failures analysed.
- [docs/FACT_CHECK.md](docs/FACT_CHECK.md) — independent verification of the external figures used in the pitch.
- [docs/HARNESS_AUDIT.md](docs/HARNESS_AUDIT.md) — independent conformance audit of the prompt library in `harness/`.
- [docs/DELIVERY_REPORT.md](docs/DELIVERY_REPORT.md) — the final delivery report: what was built, measured, reused and what remains.
- [docs/TEST_REPORT.md](docs/TEST_REPORT.md) — every test run and its result, plus what is not tested.
- [docs/KNOWN_ISSUES.md](docs/KNOWN_ISSUES.md) — severity-ranked issues with mitigations.
- [docs/PERFORMANCE.md](docs/PERFORMANCE.md) — benchmarks, voice latency and the rejected optimisations.
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — components, data flow, trust boundaries, determinism rules.
- [docs/HANDOFF.md](docs/HANDOFF.md) — the build hand-off: what is verified, what is deliberately unfinished, and where to continue.
- [docs/VOICE_API.md](docs/VOICE_API.md) — strict API for the optional voice agent service (Pipecat + Whisper + Piper). Run `python -m voice.server` and open http://127.0.0.1:8010/.
- [docs/SHIP_CHECKLIST.md](docs/SHIP_CHECKLIST.md) — submission checklist with evidence status for every item.
- [.paul/PROJECT.md](.paul/PROJECT.md) — scope, API inventory (which provider models were actually verified), constraints.

## Licence

- **MIT** for the project: `app.py`, `kavach/`, `web/`, `tests/`, `eval/`, `scripts/` and the docs. See [LICENSE](LICENSE).
- **GPL-3.0-or-later for `voice/`**, because the optional voice service uses `piper-tts`, which
  resolves to the GPL fork (the MIT `rhasspy/piper` repository is archived). The full corresponding
  source is this public repository. See [voice/LICENSE](voice/LICENSE) and
  [docs/RESEARCH_REGISTER.md](docs/RESEARCH_REGISTER.md) for the licence audit and the sherpa-onnx
  (Apache-2.0) migration path.
- Third-party components and their licences (Pipecat BSD-2-Clause, faster-whisper MIT, scikit-learn
  BSD-3-Clause, and the rest) are listed in the research register.

## Credits

Built by **Hitansh Gopani** (solo) for the Paytm Build for India AI Hackathon, Mumbai, 20 December 2026.

LLM inference on **NVIDIA NIM** (Nemotron), with an OpenAI-compatible fallback and a deterministic offline path. Built with the **PAUL** plan → apply → unify loop and the AI project master-prompt library in `harness/`. Case study and pitch drafted with AI assistance; every figure in them is either sourced or labelled as an estimate.
