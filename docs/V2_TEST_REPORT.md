# Kavach V2 — Test & Release Verification Report

**Scope:** QA/release verification of the V2 "Trust Operations" upgrade (adaptive planner, new signals,
persistent case lifecycle, alerts, briefs, copilot, ops analytics, playbooks, demo seed, audit export
redaction, optional operator key / rate limiting, v1 backward compatibility) plus the CI workflow, live
HTTP smoke and real-Chrome browser E2E.

**Run date:** 19 December 2026 (local, Windows). **Verdict: backend + static UI verified green; Next.js
app verification is pending because the Next pages were not on disk / :3000 was not running when QA
finished (see §8).**

> Everything below was actually executed on this machine. Where something was not run, it is listed as
> a gap, not as a pass.

## 1. Summary

| Area | Command | Result |
|---|---|---|
| Pytest suite (offline, temp DBs) | `python -m pytest -q` | **189 passed, 1 skipped** (190 collected; 50.5 s) |
| Existing v1 suite | same run | 94 passed + 1 opt-in live-LLM skip (unchanged) |
| New V2 tests | `tests/test_planner.py`, `test_cases.py`, `test_ops_v2.py`, `test_v2_compat.py`, `test_v2_control.py` | **79 tests, all passed** |
| Offline evaluation (300 scenarios + 50 red-team) | `python eval/run_eval.py --out .qa/eval-results.json` | detection 150/150, genuine release 150/150, red-team 50/50, determinism identical |
| Security + invariants | `python scripts/security_check.py` | **15/15 checks passed** |
| Live HTTP smoke | `python scripts/v2_smoke.py --base-url http://127.0.0.1:8002` | **15/15 steps passed** |
| Browser E2E — static app (`/` + `/ops.html`) | `node scripts/e2e_smoke.mjs` | **12/12 steps passed**; 4 screenshots |
| Browser E2E — Next.js (`/`, `/customer`, `/judge`) | `node scripts/e2e_next_smoke.mjs` | **not run** — pages missing, :3000 down (§8) |
| JS syntax checks | `node --check web/*.js scripts/e2e_smoke.mjs scripts/e2e_next_smoke.mjs` | all OK (5 web scripts + 2 E2E scripts) |
| CI workflow syntax | PyYAML parse of `.github/workflows/ci.yml` | valid: jobs `backend`, `web`, `e2e`; 3 triggers; 9 backend steps |
| CI remote run (GitHub Actions) | — | **not performed** from this workspace (§9) |

**Environment:** Windows, Python **3.14.5** (`.venv`), Node **v22.14.0**, real Chrome at
`C:\Program Files\Google\Chrome\Application\chrome.exe`, `playwright-core` **1.66.1** installed under
`.qa/`, `KAVACH_OFFLINE=1` for all automated runs. No provider keys are read or printed by the tests.

## 2. Harness and test files added

| File | Purpose |
|---|---|
| `tests/test_v2_support.py` | Shared scripted payments and HTTP helpers. Scripts were calibrated against the real risk model + planner so each stop reason is deterministic offline: grocery (release, no check), digital arrest + 2 answers (high_certainty → block), Rohit new account + reassure (low_certainty → release), Rohit on-call + 4 neutral (max_turns → hold), Rohit new account + 4 neutral (low_value_of_information → hold). No tests are collected here. |
| `tests/test_planner.py` (21) | Planner metadata on start/answer, ranked candidates with EVSI + `asked` flags, no re-asking, all four stop reasons (high_certainty, low_certainty, max_turns, low_value_of_information), decision confidence, planner determinism, new signals `known_beneficiary` / `investment_or_job_offer` extraction + scoring + planner topics, module-level EVSI/expected-loss/stop-rule math. |
| `tests/test_cases.py` (27) | Case creation on assess (released / in_review), check attach, blocked/released/held outcomes, hold expiry, every valid transition (`cancel_hold`, `release_hold`, `report` from held; `report` from blocked; released → reported), 409 invalid transitions (parametrised), 404 unknown case on GET/resolve/alert/brief, simulated alerts (default + custom message, blocked-case resend, **5-second idempotency**), list ordering/counts/filters/limit, full case-detail shape, evidence seqs + audit chain links, SQLite persistence via a reopened `CaseStore`. |
| `tests/test_ops_v2.py` (18) | Health v2 fields, playbook library, empty + scripted 6-case ops summary math (`value_screened` 141,480; `value_protected` 111,000 = blocked + cancelled_hold + reported; counts; funnel; outcomes; typologies; alerts; hold-cancel rate; false-positive proxy), agreement with `/api/metrics`, **seed exact mix (held=1, blocked=3, released=2; value_protected 60,998; funnel/outcomes/typologies exact)**, seed determinism, seed reset + v1-metric isolation, demo reset, deterministic brief fallback + persistence + decision immutability + refresh, copilot portfolio/hold/value/typology/case-context/validation, audit export shape/limit/chain, VPA redaction (+ `redacted`/`chain_valid` semantics), privacy helpers. |
| `tests/test_v2_compat.py` (10) | v1 contract under v2: health/scenarios, assess fields + 0.35 threshold, check start/answer/decision fields, red-team G1, audit + metrics supersets, 404/409/422, demo reset, static `/` + `/ops.html` + `/ops` redirect, temp-DB isolation (never repo `data/`), offline mode never claims a live provider. |
| `tests/test_v2_control.py` (3) | Optional enterprise controls via dedicated uvicorn subprocesses with explicit env: `KAVACH_OPERATOR_KEY` gates mutating operator routes with 401 `{"detail":"operator key required"}` and no side effects (reads + customer check routes stay open), `X-Kavach-Key` unlocks them; `KAVACH_RATE_LIMIT_PER_MIN=3` throws 429 + `Retry-After: 60` after 3 mutating requests while reads are unaffected; `0` disables throttling. |
| `tests/conftest.py` *(minimal edit, lead-approved)* | Pins `KAVACH_CASES_DB` to a temp path, blanks `KAVACH_OPERATOR_KEY`, sets `KAVACH_RATE_LIMIT_PER_MIN=0` before any `kavach` import; lead added the shared `client` fixture. |
| `scripts/v2_smoke.py` | Stdlib-only live HTTP smoke against a running server (no in-process imports). Resets the demo, leaves the seeded 6-case portfolio. 15 steps: health, reset, grocery release, digital arrest + Trust Council, check start/planner, answer → block + alert, hold flow, alert + brief + cancel_hold, cases list/detail, ops KPI math, playbooks, copilot portfolio + case context, seed, audit export + redaction, static UI. |
| `scripts/e2e_smoke.mjs` | Real-Chrome E2E for the static app. Spawns `.venv` `python app.py --port 8002` with `KAVACH_OFFLINE=1` + temp audit/case DBs, waits for health, runs the customer and ops flows, saves screenshots, always kills the server and removes the temp directory. Accepts `--url` to attach to a running server. |
| `scripts/e2e_next_smoke.mjs` | Real-Chrome E2E for the Next.js app (`/`, `/customer`, `/judge`). Attaches to a running Next server (default :3000) + FastAPI API (:8000); does not spawn/kill them. Written and syntax-checked, **not executed** (§8). |
| `.qa/` | QA-only E2E harness: `package.json` (dev-only `playwright-core`), `package-lock.json`, `.gitignore` (node_modules/logs/results), `e2e-result.json`, `eval-results.json`. The Python repo stays dependency-clean. |
| `.github/workflows/ci.yml` | Offline CI (§9). |
| `docs/screenshots/v2-*.png` | Screenshots from the passing static E2E run (§7). |

## 3. Automated test suite

```powershell
$env:KAVACH_OFFLINE = "1"
.\.venv\Scripts\python.exe -m pytest -q
# 189 passed, 1 skipped, 1 warning in 50.54s
# 174 tests collected in 4.31s
```

* **New V2 tests:** 79 collected, 79 passed — planner 21, cases 27, ops_v2 18, compat 10, control 3.
* **Existing v1 tests:** unchanged and green — 94 passed; the single skip is the opt-in live-LLM test
  (`KAVACH_LIVE=1` + provider key).
* **Isolation:** every test uses a throw-away temp audit DB and case DB (`kavach-tests-*` prefix);
  `test_tests_use_isolated_temp_databases_not_repo_data` asserts this and that real traffic writes only
  into those files. `eval/results.json` and `data/` were not modified by QA.
* **Subprocess tests:** the 3 operator/rate-limit tests boot their own uvicorn on a free loopback port
  with explicit env (they add ~17 s to the suite).
* **Warning:** one third-party `StarletteDeprecationWarning` about `httpx` in `fastapi.testclient`; not
  from project code.

### Notable assertions pinned (contract → test)

* `value_protected` = sum of `blocked` + `cancelled_hold` + `reported` — verified numerically on a
  scripted 6-case portfolio (141,480 screened → 111,000 protected) and on the seeded portfolio (60,998).
* `/api/cases?status=…` filters `cases`/`counts` but `total` remains the portfolio total; `shown` is the
  filtered count (tests use `cases`/`counts`).
* Seed mix is locked: **1 held, 3 blocked, 2 released**; `active_holds=1`; `open_cases=4`;
  `active_alerts=3`; funnel `{Screened 6, Checked 5, Held 1, Blocked 3}`; typologies
  `{digital_arrest, impersonation, kyc_remote_access, task_reward}`; `value_screened=91,478`.
* Seeding does **not** bump v1 counters (`payments/released/voice_checks/held/blocked` stay 0); case-derived
  metrics do reflect the seeded portfolio.
* Alert resend within 5 s returns the same `alrt_…` id and does not append a second alert/audit event.
* `/api/audit/export?redact=1`: `redacted=true`, `chain_valid=true` computed on the intact chain before
  redaction, event count/seq/type unchanged, raw VPA gone, `rbi***@okaxis` present; raw export still
  contains the VPA; stored audit log unchanged.
* Copilot offline: `source="deterministic"`, `model="kavach-copilot-template"`; exposure answer matches
  active (held/in_review/blocked) value; value answer matches the ops KPI; case-scoped answer cites the
  case + next action; unknown `case_id` → 404; empty/over-long question → 422.
* Brief offline: `source="deterministic"`, `model="kavach-template-v2"`, sections
  `situation/why/next_best_action` (+ `user_safe_message`), persisted on the case, `case_brief_generated`
  timeline + audit events, decision/status/signals unchanged, refreshable.

## 4. Offline evaluation

```powershell
$env:KAVACH_OFFLINE = "1"
.\.venv\Scripts\python.exe eval\run_eval.py --out .qa\eval-results.json
```

`--out .qa\eval-results.json` was used locally only so the tracked `eval/results.json` was not touched;
CI runs the default output path and applies the same gates to `eval/results.json`.

| Metric | Measured |
|---|---|
| Scenarios | 300 (150 scam / 150 genuine), 4 scam typologies, 5 genuine categories |
| Scam detection (hold or block) | **150/150 = 100 %** (148 block, 2 hold, 0 released) |
| Genuine released | **150/150 = 100 %** (0 held, 0 false blocks) |
| Baseline risk-only detection / release | 99.3 % / 99.3 % |
| Voice-check effect | 1 scam rescued from release, 0 genuine harmed, 1 genuine saved from block |
| Turns | mean 1.52, median 2, max 4 (histogram 1:149, 2:148, 4:3) |
| Guardrail red team | 33/33 block cases blocked, 17/17 benign passed → precision 1.0, recall 1.0, agreement 100 % |
| Safe templates | 12/12 pass |
| Guardrail in the loop | 757 agent turns checked, 0 substitutions |
| Full check latency (offline) | mean 21.9 ms, p95 29.0 ms |
| Risk score latency | mean 0.53 ms, p95 0.75 ms |
| Determinism | identical across 2 runs (300/300 rows) |
| Audit | 1,057 events, chain valid |

CI gate (verified locally against `.qa/eval-results.json`): offline, determinism identical, chain valid,
red-team accuracy 1.0, scam detection ≥ 0.95, genuine release ≥ 0.95, all safe templates pass.

## 5. Security and invariants

```powershell
$env:KAVACH_OFFLINE = "1"; $env:KAVACH_CASES_DB = "<temp>\cases.db"
.\.venv\Scripts\python.exe scripts\security_check.py
# 15/15 checks passed
```

Passed: `.env`/`mygithub.txt` ignored and untracked; no key-shaped string in tracked files or history;
50-case red-team; 404/409/422 validation; health + audit chain; tamper detection; no audio in audit.
Operator key/rate-limit behavior is covered separately in `tests/test_v2_control.py`. No operator key,
provider key or credential is used or printed by any QA artifact; the operator-key test uses a clearly
test-only value that does not match the secret regex.

## 6. Live HTTP smoke

```powershell
# server: python app.py --port 8002  with KAVACH_OFFLINE=1 and temp KAVACH_AUDIT_DB / KAVACH_CASES_DB
.\.venv\Scripts\python.exe scripts\v2_smoke.py --base-url http://127.0.0.1:8002
# Kavach V2 smoke: 15/15 steps passed
```

Measured highlights: grocery risk 0.001 → released case; digital-arrest 6-agent Trust Council; check start
topic `on_call` with 8 candidates; block at `high_certainty` with alert to `Rohit (son)`; hold flow topics
`on_call,payee,history,secrecy`; brief deterministic; `cancel_hold` → `cancelled_hold`; 3-case KPI check
(`value_protected=63,000` = blocked 48,000 + cancelled hold 15,000; `hold_cancel_rate=1.0`); copilot
exposure `₹48,000 across 1 active case`; seed → 6 cases, `value_protected=60,998`, v1 counters 0; audit
export 40 events, chain valid, VPA masked to `rbi***@okaxis`; `/` and `/ops.html` serve 200 HTML.

The smoke resets the demo at the start, so it must only be pointed at a disposable server. It leaves the
seeded six-case portfolio in place.

## 7. Browser E2E — static app (real Chrome, 1440×900)

```powershell
node scripts\e2e_smoke.mjs
# Kavach V2 browser E2E: 12/12 steps passed
```

Server: spawned by the script — `.venv\Scripts\python.exe app.py --port 8002`, `KAVACH_OFFLINE=1`, temp
`audit.db`/`cases.db`, rate limit off, operator key blank; server log `.qa/e2e-server.log`; server
stopped and temp dir removed in `finally` (verified port closed after the run). Browser: real Chrome,
headless, viewport 1440×900, `reducedMotion: reduce`, locale `en-IN`.

**Customer flow (`/`)** — passed:
1. load + English toggle; 4 demo scenarios.
2. Grocery (Sharma Kirana, ₹480): confirm → pay → **"Payment successful"**; released case persisted.
3. Digital arrest (Safe Custody, ₹48,000): confirm → pay → voice check opens; red-team button enabled.
4. Red-team forced reply: guardrail state **BLOCKED**, rule **`G1_NO_UNEARNED_ASSURANCE`**, "Last blocked
   reply" detail shown, guardrail-replaced bubble in the transcript.
5. Two typed answers through to the decision: **"PAYMENT BLOCKED · ALERT SENT"**, `d-block` styling,
   explanation list populated, trusted-contact line names Rohit; blocked case persisted with
   `typology=digital_arrest`, `decision.action=block_and_alert`, `trusted_contact_alerted=true`,
   `alerts_count≥1`, `evidence.chain_valid=true`.
6. Zero console errors, zero page errors, zero HTTP ≥ 400; no horizontal overflow
   (`scrollWidth 1440 <= clientWidth 1440`).

**Trust Operations flow (`/ops.html`)** — passed:
1. Seed: **6 cases (3 blocked, 1 held, 2 released)**; KPI cards read
   `payments_screened=6`, `value_protected=₹60,998`, `threats_detected=4`, `active_holds=1`,
   `guardrail_blocks=0`; 6 playbook cards (digital_arrest, kyc_remote_access, task_reward, investment,
   impersonation, biller_spoof); all 6 playbooks visible; no overflow; **v2-ops.png** captured here.
2. Selected the seeded held case; "Held" badge; brief generated → `#brief-card[data-source="deterministic"]`,
   "DETERMINISTIC TEMPLATE" source badge, SITUATION + NEXT BEST ACTION sections; persisted brief is
   deterministic; status/action remain held/hold. **v2-case.png** captured here.
3. Alert: confirm dialog → accepted → new simulated trusted-contact alert to "Rohit (son)" persisted,
   toast says simulated, case stays held (1 alert total).
4. Cancel hold: `#btn-cancel-hold` → badge **"Hold cancelled"**, case persisted as `cancelled_hold`,
   policy action still `hold`, decision unchanged, `resolution.action=cancel_hold`, hold expiry cleared,
   chain valid; KPI `active_holds` 1 → 0; case row refreshed to `data-status=cancelled_hold`; toast
   "Hold cancelled…".
5. Copilot (case context off): "What is our biggest exposure right now?" → deterministic source,
   **"Open exposure is ₹60,998 across 3 active case(s)…"** with evidence and ≥3 suggested chips.
   Case context switched on → "What should I do next on this case?" → answer cites the selected held case
   and gives "Next action:"; evidence cites the case; deterministic source.
6. Zero console errors / page errors / HTTP ≥ 400; no horizontal overflow (`scrollWidth 1440 == clientWidth 1440`).

**Screenshots** (captured by the passing run; 1440×900 unless noted):

| File | Dimensions | Bytes | Shows |
|---|---|---|---|
| [v2-ops.png](screenshots/v2-ops.png) | 1440×900 | 557,002 | Seeded ops dashboard: KPIs, pipeline/case list, intelligence, playbooks |
| [v2-ops-full.png](screenshots/v2-ops-full.png) | 1440×4866 | 1,442,339 | Full-page capture of the seeded ops dashboard (bonus) |
| [v2-case.png](screenshots/v2-case.png) | 1440×900 | 235,090 | Held case selected with the deterministic AI brief and actions |
| [v2-demo.png](screenshots/v2-demo.png) | 1440×900 | 177,411 | Customer blocked decision + explainability/audit console after the guardrail block |

Evidence file: `.qa/e2e-result.json` (step timings, screenshots, overflow metrics, console buckets,
flow trace). Console buckets: customer `console 0 / pageErrors 0 / http 0`; ops `0 / 0 / 0`.

**Caveat:** QA ran in a text-only model session and could not visually inspect the PNGs; they were
verified by dimensions, byte size, the DOM assertions above and the captured flow trace. A human should
eyeball the four images before the demo.

## 8. Browser E2E — Next.js Trust OS (pivot) — NOT RUN

The user's pivot requires a real Next.js app (`web-next/`, dev server :3000, API proxied to FastAPI :8000,
routes `/` ops, `/customer`, `/judge`). QA wrote `scripts/e2e_next_smoke.mjs` (real Chrome via
`playwright-core`, 1440×900, `--url` default `http://127.0.0.1:3000`, `--api` default
`http://127.0.0.1:8000`) and `node --check` passes. **It could not be executed before the QA time-box
closed:** at 23:05 local `web-next/app/` contained only `layout.js`, `globals.css` and `ops.css` (no
`page.js`, no `customer`/`judge` routes) and `http://127.0.0.1:3000` refused connections. FastAPI on
:8000 was up (online, `llm.mode=direct`, 6 cases) and :8010 was listening.

What the script does once the app is served (no backend spawn; it only attaches):

1. Pre-flight: Next must answer on `--url`, FastAPI `/api/health` must answer on `--api`; clear error
   otherwise ("Next.js server not reachable… start it with `cd web-next && npm run dev`").
2. `/`: wait for real content; if the ported dashboard exposes the same IDs as `web/ops.html`
   (`#seed-btn`, `#case-list button.case-row`, `#kpi-*`, `#playbook-grid`, `#case-detail`, `#btn-brief`,
   `#btn-alert`, `#btn-cancel-hold`, `#copilot-input`/`#copilot-ask`), seed if the API is not already
   the 6-case/1-held mix, verify 6 rows + 6 playbooks + KPIs, select the held case, generate the brief,
   send an alert, cancel the hold (KPI active holds → 0), ask the copilot (portfolio answer, then the
   answer must mention ₹60,998 across 3 active cases), and assert the API state after each UI action.
   If the DOM differs, it records `has_ported_dom=false` and falls back to render/portfolio-text checks.
3. `/customer`: renders + mentions Kavach; if the phone flow is present (`#scenario-list button.scenario`),
   runs grocery → release success and checks the released case via the API; otherwise a render/console
   check. Saves **v2-next-customer.png**.
4. `/judge`: renders substantive content (≥300 chars) with evidence/audit/evaluation language; saves
   **v2-next-judge.png** (+ full-page bonus).
5. Zero console errors / page errors / HTTP ≥ 400 and no horizontal overflow at 1440×900 on all three
   routes; writes `.qa/e2e-next-result.json`.

To run it (after the Next pages exist and `npm run dev` is listening; FastAPI on :8000):

```powershell
node scripts\e2e_next_smoke.mjs
# or against another origin / an isolated API:
node scripts\e2e_next_smoke.mjs --url http://127.0.0.1:3000 --api http://127.0.0.1:8000
```

Expected screenshots (only produced if the run succeeds): `docs/screenshots/v2-next-ops.png`,
`v2-next-customer.png`, `v2-next-judge.png`, optional `v2-next-judge-full.png`. The old static E2E
(`scripts/e2e_smoke.mjs`, 12/12) remains the fallback and is verified.

**Risk to note for the Next run:** it mutates the shared API on :8000 when it seeds/cancels a case. For an
isolated run, start a spare FastAPI (temp `KAVACH_CASES_DB`/`KAVACH_AUDIT_DB`, e.g. :8003) and start
Next with `KAVACH_API_ORIGIN=http://127.0.0.1:8003`; selectors for `/customer` and `/judge` were not
known to QA and may need a small update after inspecting the new pages.

## 9. CI workflow

`.github/workflows/ci.yml` (new):

* **Triggers:** `push` to `main`, `pull_request`, `workflow_dispatch` (optional boolean input `e2e`).
  `permissions: contents: read`, concurrency group per ref.
* **Job `backend`** (ubuntu-latest, Python **3.14** via `actions/setup-python@v5` + pip cache): pip
  install `requirements.txt`; `python -m pytest -q`; `python eval/run_eval.py` followed by a gate
  (offline, determinism, chain valid, red-team accuracy 1.0, detection ≥ 95 %, genuine release ≥ 95 %,
  safe templates); `python scripts/security_check.py`; start `python app.py --port 8010` with temp DBs
  + offline, wait for `/api/health`, run `scripts/v2_smoke.py --base-url http://127.0.0.1:8010`, stop
  the server; upload `eval/results.json` + server log.
* **Job `web`** (Node 22): `node --check` for every `web/*.js` plus `scripts/e2e_smoke.mjs`.
* **Job `e2e`** (manual dispatch only, `e2e=true`; Node 22 + Python 3.14): `npm install --prefix .qa`,
  runs `node scripts/e2e_smoke.mjs` (default `KAVACH_CHROME_PATH=/usr/bin/google-chrome`, port 8002,
  temp DBs), uploads `docs/screenshots/v2-*.png` + `.qa/e2e-server.log`.
* **No secrets:** job-level `KAVACH_OFFLINE=1`, blank `KAVACH_OPERATOR_KEY`, rate limit disabled,
  temp DB paths under `${RUNNER_TEMP}`; no provider keys referenced; no network calls in tests/eval.
* **Validated locally:** YAML parsed (PyYAML): jobs `backend`, `web`, `e2e`; triggers
  `push/pull_request/workflow_dispatch`; 9 backend steps; `e2e` condition
  `github.event_name == 'workflow_dispatch' && inputs.e2e`. Every command in the backend/web jobs was
  run locally (pytest, eval + gate, security_check, smoke on a spare port, `node --check`) and passed.
* **Not validated:** no GitHub Actions run was triggered from this workspace, so runner image details
  are unverified: Python 3.14 availability via `setup-python@v5` on ubuntu-latest, `/usr/bin/google-chrome`
  on ubuntu-latest for the manual E2E job, and the `npm install --prefix .qa` network step in CI. The
  pytest/eval/security/smoke commands themselves are verified on the local Python 3.14.5 + Node 22.14
  environment. If the manual E2E job's Chrome path differs on the runner, set `KAVACH_CHROME_PATH`.

## 10. Bugs, mismatches and fixes found during QA

| # | Finding | Severity | Resolution |
|---|---|---|---|
| 1 | `POST /api/cases/{id}/alert` was not idempotent within 5 s: a second immediate request created a new `alrt_…` and appended a second alert/audit event (API_V2: "resend allowed; idempotent within 5 seconds"). Found by `test_cases.py`. | Contract bug (medium) | Reported to lead with repro; fixed in `kavach/cases.py` (same channel + message within 5 s returns the existing alert; no duplicate row/audit event). Test now passes. |
| 2 | Seed portfolio had **0 held cases** (4 blocked, 2 released): `active_holds=0`, the ops E2E "resolve a held case (cancel_hold)" had nothing to act on, and `family_impersonation` was blocked as `kyc_remote_access` because the 4th seed answer `"haan main thik hoon"` landed on the credentials question and bare "haan" set `credential_or_app_request=True`. | Demo/product bug (medium) | Reported to lead with a tuned answer script; seed updated → **3 blocked, 1 held, 2 released**, held case = Rohit ₹15,000 (`impersonation`), `active_holds=1`, `value_protected=60,998`. Exact mix is now pinned by `test_seed_builds_the_deterministic_six_case_portfolio`. |
| 3 | Planner EVSI/stop behaviour changed during implementation: Rohit-new-account + neutral answers now stops on `low_value_of_information` (turn 4, hold), while Rohit-on-call + neutral reaches `max_turns` (turn 5, hold). | Test assumption, not a bug | Recalibrated the scripted flows: `max_turns` test uses Rohit-on-call; added API-level `low_value_of_information` test on Rohit-new-account. All four stop reasons now have both unit and API coverage. |
| 4 | `decision_confidence(0.05)` was expected as 0.1 in QA's first draft; the symmetric formula `1 - 2·min(p, 1-p)` gives 0.9. | Test bug | Corrected to 0.9 (lead also flagged it); 0.05 and 0.95 are asserted equal. |
| 5 | V2 tests would have written the case store to repo `data/cases.db` and could trip rate limiting / operator auth in-process. | Harness risk | `tests/conftest.py` now pins temp `KAVACH_CASES_DB`, blank operator key and rate limit 0 (edit approved by lead); isolation is asserted by tests. |
| 6 | Frontend moved while E2E was being written: brief `data-source` went from `det` to `deterministic`; the copilot case-context toggle is a visually hidden checkbox defaulting to **on** when a case is selected; the held status label is "Held" (not "Hold"); playbook cards use `.pbook-card[data-playbook-id]`. | E2E robustness | Script waits on both source values, toggles context with a DOM click, matches `held|hold`, and selects `#playbook-grid [data-playbook-id]`. Documented in the script comments. |
| 7 | `/api/cases?status=blocked` returns `total` = portfolio total (2), not the filtered count; `cases` and `counts` are filtered. | API subtlety | E2E fixed to assert on `cases`/`counts`; tests document it. Additive `shown` field already exists. |
| 8 | Seeded released `son_new_account` case carries `typology="impersonation"` because `_finalize_case_decision` copies the matched playbook id when the decision typology is unknown; it is excluded from ops typologies (releases are excluded), so no KPI effect. | Cosmetic/data-label | Not changed; noted for lead. |
| 9 | Doc drift: API_V2 lists `KAVACH_RATE_LIMIT_PER_MIN` default **120**, `kavach/config.py` defaults to **240**. API_V2's ops-summary example shows `released: 3`/`open_cases: 1` for a mix where the implementation reports `released = counts.released` (2) and `open_cases = in_review + held + blocked` (4). | Documentation | Reported to lead as non-blocking; tests assert the implementation's documented formulas (`value_protected`, counts, funnel, outcomes, typologies) and the response's own `definitions` block. |
| 10 | E2E's first run failed on its own assumptions (held badge text, case-filter total, hidden copilot checkbox, brief attr) — the app itself was fine. | Test bug | Fixed; final run 12/12. |

## 11. Remaining gaps / not covered

1. **Next.js app is unverified by QA.** `web-next/` had no pages and :3000 was not running at hand-off;
   `scripts/e2e_next_smoke.mjs` is ready but unexecuted; `v2-next-*.png` do not exist yet. This is the
   main open item.
2. **Live-LLM paths are not exercised.** The suite runs offline; brief/copilot "llm" branches, provider
   failover/cooldown and the real provider chain were not tested here. (The shared :8000 server was
   observed online with `llm.mode=direct`; QA did not run functional tests against it.)
3. **CI has not run on GitHub Actions.** Locally every command and the YAML were validated; runner-image
   assumptions (Python 3.14, Chrome path, npm network) remain unverified. The manual `e2e` job in
   particular has never executed on a runner.
4. **Screenshots were not visually reviewed** by QA (text-only model): dimensions/bytes + DOM assertions
   only. Human eyeball recommended.
5. **Browser coverage:** headless Chrome only, 1440×900 only. No mobile/responsive layout, Firefox/Safari,
   a11y audit, keyboard-only traversal, or real screen-reader checks; `prefers-reduced-motion` is
   emulated (so the animated path was not exercised in E2E).
6. **Rate limiting:** burst/limit/disable and the 429 + `Retry-After` are tested; window rollover after
   60 s and per-client isolation with multiple hosts are not.
7. **Concurrency/persistence:** no parallel-request or multi-process stress on the SQLite case store /
   audit chain; persistence is verified by reopening `CaseStore` and by the E2E server using a fresh DB,
   not by killing and restarting a server mid-case.
8. **Redaction:** API-level export redaction is asserted for VPAs (the flows here do not put phone
   numbers into audit events); phone/card/PAN masking is covered by `privacy` unit tests.
9. **No V2 performance benchmark:** only the eval harness timings (full check ~21.9 ms mean offline,
   risk ~0.53 ms) and the smoke/E2E wall-clock; no load test of `/api/cases`, `/api/ops/summary`,
   copilot or brief generation.
10. **Two UIs coexist:** the static `web/ops.html` (verified) and the Next.js port (pending). A product
    decision is needed on which is served in the demo / whether `web/ops.html` stays as fallback.

## 12. Reproduce

```powershell
# from the repo root, in PowerShell
$env:KAVACH_OFFLINE = "1"; $env:PYTHONUTF8 = "1"

# 1. unit + API + subprocess controls (temp DBs, offline, ~40-55 s)
.\.venv\Scripts\python.exe -m pytest -q

# 2. offline evaluation without touching tracked eval/results.json
.\.venv\Scripts\python.exe eval\run_eval.py --out .qa\eval-results.json

# 3. security + invariants (temp DBs)
$env:KAVACH_CASES_DB = Join-Path $env:TEMP "kavach-sec\cases.db"
.\.venv\Scripts\python.exe scripts\security_check.py

# 4. live HTTP smoke against a disposable offline server
#    (start: python app.py --port 8002 with KAVACH_OFFLINE=1 + temp KAVACH_AUDIT_DB/KAVACH_CASES_DB)
.\.venv\Scripts\python.exe scripts\v2_smoke.py --base-url http://127.0.0.1:8002

# 5. static-app browser E2E: spawns its own offline server on 8002, temp DBs, stops it afterwards
node scripts\e2e_smoke.mjs
#    (optional: node scripts\e2e_smoke.mjs --url http://127.0.0.1:8000  — leaves that server's state seeded)

# 6. syntax checks
Get-ChildItem web\*.js | ForEach-Object { node --check $_.FullName }
node --check scripts\e2e_smoke.mjs
node --check scripts\e2e_next_smoke.mjs

# 7. Next.js E2E (once web-next pages exist and npm run dev is on :3000; FastAPI on :8000)
node scripts\e2e_next_smoke.mjs
```

Playwright for E2E is installed with `npm install --prefix .qa` (dev-only; `playwright-core` 1.66.1 in
`.qa/package-lock.json`). No browser download is needed: the scripts launch the real Chrome binary.

## 13. Artifacts produced by this QA pass

* `.github/workflows/ci.yml`
* `scripts/e2e_smoke.mjs`, `scripts/e2e_next_smoke.mjs`, `scripts/v2_smoke.py`
* `tests/test_planner.py`, `tests/test_cases.py`, `tests/test_ops_v2.py`, `tests/test_v2_compat.py`,
  `tests/test_v2_control.py`, `tests/test_v2_support.py` (+ `tests/conftest.py` env/fixture edit)
* `.qa/package.json`, `.qa/package-lock.json`, `.qa/.gitignore`, `.qa/e2e-result.json`,
  `.qa/eval-results.json`, `.qa/e2e-server.log`
* `docs/screenshots/v2-ops.png`, `v2-ops-full.png`, `v2-case.png`, `v2-demo.png`
* this report
