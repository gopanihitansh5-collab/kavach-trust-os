# Kavach V2 — Deployment & Runtime Guide (local, voice, Vercel, Neon)

**Status as of 19 December 2026 (IST).** This document covers the two local processes (main app + optional voice
service) and the prepared — **not yet executed** — Vercel deployment. Companion docs:
[`docs/CREDENTIALS_MAP.md`](CREDENTIALS_MAP.md) (masked credential status) and [`docs/API_V2.md`](API_V2.md) (v2 contract).

> **Nothing in this guide has deployed or pushed anything.** `vercel whoami` was verified; `vercel --prod` and
> `git push` were **not** run. The lead must approve and execute both. `.env` is gitignored and must never be
> committed, pasted, or uploaded with the Vercel bundle.

## 0. What is ready (verified) vs not yet verified

| Item | State | Evidence |
|---|---|---|
| `.venv` (Python 3.14.5) + `requirements.txt` | **READY** | `pip install` exit 0; imports OK; offline `pytest -q` → **94 passed, 1 skipped** (temp DBs, no repo data) |
| `.venv-voice` (Python 3.13.5) + `voice/requirements.txt` | **READY** | `pipecat-ai 1.19.0`, `faster-whisper 1.2.1`, `piper-tts 1.9.2`, `av 19.1.0`; imports OK |
| `scripts/setup.ps1` | **TESTED** | Ran end-to-end under Windows PowerShell 5.1: venv detect, install, imports, offline pytest |
| `scripts/run_local.ps1` | **TESTED** | Started app on 8001 via the script, waited for `/api/health`, live flow, clean stop |
| `scripts/run_all.ps1` | **TESTED (no-voice path)** | `-NoVoice` start/health/stop on 8012; full voice path not live-tested yet |
| `.env` (NVIDIA + corrected TokenRouter fallback + HF_TOKEN + cases DB) | **READY** | Masked probe: NVIDIA 200, TokenRouter 1214-free 200, HF whoami 200; see CREDENTIALS_MAP |
| `scripts/check_creds.py` | **TESTED** | Full masked probe, 11 verified / 13 not-needed, no secret printed |
| `vercel.json` + `api/index.py` | **PREPARED, NOT DEPLOYED** | JSON valid; local import → `Kavach Trust OS API 2.0.0`, 28 routes |
| Vercel auth | **VERIFIED (whoami only)** | `vercel whoami` → `terraecotech-alt`, CLI 65.16.0 |
| Neon | **VERIFIED, NOT WIRED** | TCP 5432 reachable; `SELECT 1` OK; app still uses SQLite |
| Voice service live run (Whisper/Piper warm-up) | **NOT YET TESTED** | Lead to verify Pipecat 1.19 integration next; imports are OK |

## 1. One-time local setup

### 1.1 Automatic (recommended)

```powershell
cd C:\Users\rcgop\Desktop\Hackthone!\Kavach\Kavach
powershell -ExecutionPolicy Bypass -File scripts\setup.ps1            # .venv + requirements + offline pytest
powershell -ExecutionPolicy Bypass -File scripts\setup.ps1 -WithVoice # also .venv-voice + voice/requirements.txt
```

`setup.ps1` is idempotent and works under **Windows PowerShell 5.1** and **PowerShell 7 (pwsh)**. It:

1. finds Python 3.14 → 3.13 → 3.12 (or uses `-Python <path>` / `KAVACH_PYTHON`);
2. creates `.venv` if missing, upgrades pip/setuptools/wheel, installs `requirements.txt`;
3. checks core imports and retries the install once on a transient Windows file lock (WinError 32, seen once on 3.14);
4. leaves an existing `.env` untouched (copies `.env.example` only when `.env` is missing);
5. runs `pytest -q` with `KAVACH_OFFLINE=1` and **temp** `KAVACH_AUDIT_DB` / `KAVACH_CASES_DB` so the repo's
   `data/` is never written;
6. with `-WithVoice`, picks Python 3.10–3.13 (3.13 preferred) for `.venv-voice` and installs
   `voice/requirements.txt` (heavy: pipecat, faster-whisper, piper-tts, onnxruntime, ctranslate2; took ~3 min here).

Flags: `-SkipTests`, `-Python <exe>`, `-VoicePython <exe>`. `.env` is tuned for this machine and is **not** created
from scratch by the script when it already exists.

### 1.2 Verified versions

| Environment | Python | Key packages |
|---|---|---|
| `.venv` | **3.14.5** (`C:\Users\rcgop\AppData\Local\Python\pythoncore-3.14-64\python.exe`) | fastapi 0.168.3, uvicorn 0.58.0, httpx 0.29.0, pydantic 2.14.4, numpy 2.5.5, scikit-learn 1.10.0, scipy 1.18.1, python-dotenv 1.2.4, pytest 9.2.0, pytest-asyncio 1.5.0, pip 26.3.1 |
| `.venv-voice` | **3.13.5** (`C:\Users\rcgop\AppData\Local\Programs\Python\Python313\python.exe`) | pipecat-ai 1.19.0, faster-whisper 1.2.1, piper-tts 1.9.2, av 19.1.0, onnxruntime 1.32.0, ctranslate2 4.9.4, fastapi 0.168.3, uvicorn 0.58.0 |

`voice/requirements.txt` targets Python 3.10–3.13; do not create `.venv-voice` with 3.14/3.15.

## 2. Run locally

### 2.1 Main app (API + static UI in one process)

```powershell
powershell -ExecutionPolicy Bypass -File scripts\run_local.ps1               # http://127.0.0.1:8000
powershell -ExecutionPolicy Bypass -File scripts\run_local.ps1 -Port 8001    # spare port
powershell -ExecutionPolicy Bypass -File scripts\run_local.ps1 -Offline      # deterministic, no LLM calls
powershell -ExecutionPolicy Bypass -File scripts\run_local.ps1 -Reload       # dev auto-reload
```

The script uses `.venv\Scripts\python.exe app.py --host 127.0.0.1 --port <Port>`, refuses a busy port, waits up to
60 s for `GET /api/health`, then prints the health result, the provider chain, the UI URL, the mock-UI URL
(`/?mock=1` → `index.html?mock=1`) and stays in the foreground. **Ctrl+C stops the child process** (the finally
block force-stops it if needed). Verified on port 8001: health → `status=ok`, `version=2.0.0`, `llm.mode=direct`,
chain `nvidia/nemotron-3.5-lightning-30b-a3b → thinkingmachines/inkling-2-mini → fallback/deepseek/deepseek-v4.1-flash-1214-free`.

URLs: UI `http://127.0.0.1:8000/`, Trust Ops `/ops.html`, health `/api/health`, API docs `/docs`.
For a throw-away database (no repo writes):

```powershell
$env:KAVACH_AUDIT_DB = Join-Path $env:TEMP 'kavach_audit.db'
$env:KAVACH_CASES_DB = Join-Path $env:TEMP 'kavach_cases.db'
.\.venv\Scripts\python.exe app.py --port 8011
```

### 2.2 Main + optional voice service

```powershell
powershell -ExecutionPolicy Bypass -File scripts\run_all.ps1                 # main :8000, voice :8010
powershell -ExecutionPolicy Bypass -File scripts\run_all.ps1 -NoVoice        # main only
powershell -ExecutionPolicy Bypass -File scripts\run_all.ps1 -Port 8127 -VoicePort 8010
```

`run_all.ps1` starts the main app from `.venv` and, **only if `.venv-voice\Scripts\python.exe` exists**, starts
`python -m uvicorn voice.server:app --host 127.0.0.1 --port <VoicePort>` from `.venv-voice`. It waits for
`/api/health` and `/voice/health` (default 240 s for voice; first warm-up downloads Whisper/Piper models), then prints
all URLs. If `.venv-voice` is absent or `-NoVoice` is passed, it runs the main app only and says so. Both children
are stopped on exit/Ctrl+C.

**Voice notes**

- `.env` `HF_TOKEN` is set so Whisper/Piper downloads are authenticated. Models are cached under the user profile
  (`~/.cache/huggingface`); first run downloads ~460 MB Whisper + ~60 MB per Piper voice.
- The voice service is a **separate process** (`voice/server.py`) and does **not** use the main app's `.env` key chain
  for its own behaviour beyond model downloads.
- CORS allowlist in `voice/server.py` is `http://127.0.0.1:8000`, `http://localhost:8000`, `http://127.0.0.1:8127`.
  If the main UI runs on 8001, browser calls to `:8010` voice endpoints will be CORS-blocked; use 8000 or 8127 for the
  combined demo.
- **Not yet live-tested:** the voice service was installed and import-checked only. The lead is validating the
  Pipecat 1.19 integration next. If warm-up fails, check the first-run network/model download, `HF_TOKEN`, and
  pipecat 1.19 API changes against `voice/server.py` (written for ~1.18).

### 2.3 Offline mode and tests

- `KAVACH_OFFLINE=1` (or no keys) → `llm.mode: "offline"`; risk scoring, planner, guardrail, decisions, cases and audit
  all still work with deterministic templates.
- Offline suite: `$env:KAVACH_OFFLINE='1'; .\.venv\Scripts\python.exe -m pytest -q` → **94 passed, 1 skipped**
  (the skipped test is the opt-in live-provider test). The suite pins its own temp DBs; do **not** run it with live
  keys against the repo's `data/` — use temp `KAVACH_AUDIT_DB` / `KAVACH_CASES_DB` as `setup.ps1` does. Test count
  will grow as v2 tests land; re-run after the merge.
- `-Offline` on `run_local.ps1` / `run_all.ps1` sets `KAVACH_OFFLINE=1` for that run only.

## 3. Vercel deployment (prepared — do not run until the lead approves)

### 3.1 How the config works

```
vercel.json
api/index.py        # exports the existing FastAPI app: from kavach.api import app
```

- **`"framework": null`** selects the "Other" preset. This is **required**: `requirements.txt` contains `fastapi`, so
  Vercel would otherwise apply its FastAPI framework preset and look for a root entrypoint (`app.py`, `index.py`,
  `server.py`, `main.py`, `wsgi.py`, `asgi.py`). The repo's `app.py` is a launcher with no top-level `app`, and
  under the framework preset `api/*.py` would **not** become a function. With `framework: null`, Vercel maps
  `api/index.py` → `/api` and the rewrite `/(.*) → /api/index` sends **all** paths (API + `web/` static UI + `/ops.html`)
  to that one ASGI function. Rewrites preserve the original request path, so FastAPI sees `/api/health`, `/api/cases`,
  `/`, `/ops.html` unchanged.
- **`maxDuration: 60`** — the LLM turns take 2–3 s with NVIDIA and up to 15–30 s on the TokenRouter fallback; 60 s gives
  headroom. (Vercel's default is much lower; verify your plan's limit — Hobby allows up to 60 s for Python functions in
  current docs.)
- **`includeFiles: "web/**"`** explicitly bundles the static UI. **`excludeFiles`** strips `.venv`, `.venv-voice`,
  tests, eval, docs, voice, data, logs, `.env*`, `mygithub.txt`, `__pycache__` etc. from the function bundle. Python
  functions include project files by default; without exclusions the local virtualenvs could push the bundle toward the
  500 MB uncompressed limit.
- **`api/index.py`** adds the project root to `sys.path` before importing `kavach.api`. When `VERCEL` is set it defaults
  `KAVACH_AUDIT_DB=/tmp/kavach_audit.db` and `KAVACH_CASES_DB=/tmp/kavach_cases.db` (only `/tmp` is writable on Vercel
  Functions) **before** importing the app, and leaves an explicitly configured env var alone. Locally it changes
  nothing and is not the normal entrypoint (`app.py` / `uvicorn` remain so).
- Local smoke test (passed): `.venv\Scripts\python.exe -c "import sys; sys.path.insert(0,'api'); import index; print(index.app.title, index.app.version)"`
  → `Kavach Trust OS API 2.0.0`, 28 routes.

**Alternative (framework-preset mode):** if you prefer Vercel's FastAPI preset, add a root `index.py` containing
`from kavach.api import app` (or a `pyproject.toml` with `[tool.vercel]\nentrypoint = "api.index:app"`), remove
`"framework": null` and the rewrites, and keep `includeFiles`/exclusions. Not chosen here because it adds a root
entrypoint file and `app.py` already occupies the conventional name; the API-directory setup needs only files in the
lead-approved write scope.

### 3.2 Secrets and bundle hygiene (do this before any deploy)

`.env` is gitignored, but **the Vercel CLI uploads the working directory** and `.gitignore` alone is not a guarantee.
Before deploying, add a **`.vercelignore`** at the repo root (lead-owned; not created by this task) containing at least:

```
.env
.env.*
.venv/
.venv-voice/
data/
mygithub.txt
*.db
*.log
.pytest_cache/
.paul/
.qa/
.tmp/
tests/
eval/
docs/
harness/
New/
voice/
__pycache__/
```

Also verify `Cred\` is outside the repo (it is: `C:\Users\rcgop\Desktop\Hackthone!\Cred`) and never copy it in.
After deploying, confirm from the Vercel dashboard that the deployment's source/function bundle contains no `.env`.
`excludeFiles` in `vercel.json` is a second line of defence for the **function**, not for the upload itself.

### 3.3 Environment variables to set in Vercel (Production + Preview)

Set these in the Vercel project (dashboard → Settings → Environment Variables, or `vercel env add`). Values come from
the local `.env`; never commit them or echo them.

| Variable | Value / source | Required |
|---|---|---|
| `NVIDIA_API_KEY` | `.env` (masked `nvapi-...if8M`) | **Yes** for live LLM |
| `NVIDIA_BASE_URL` | `https://integrate.api.nvidia.com/v1` | No (default) |
| `KAVACH_NIM_MODELS` | `nvidia/nemotron-3.5-lightning-30b-a3b,thinkingmachines/inkling-2-mini` | Recommended |
| `FALLBACK_API_KEY` | `.env` TokenRouter key (masked `sk-odq...JzgD`) | Optional (fallback) |
| `FALLBACK_BASE_URL` | `https://api.tokenrouter.com/v1` | With fallback key |
| `FALLBACK_MODELS` | `deepseek/deepseek-v4.1-flash-1214-free` | With fallback key |
| `KAVACH_LLM_TIMEOUT_S` | `30` | Recommended (TokenRouter is slow) |
| `KAVACH_OFFLINE` | `0` (or omit) | No |
| `KAVACH_AUDIT_DB` / `KAVACH_CASES_DB` | `/tmp/kavach_audit.db` / `/tmp/kavach_cases.db` | No — `api/index.py` defaults them on Vercel |
| `KAVACH_OPERATOR_KEY` | **leave unset** for the demo | No — if set, mutating routes require `X-Kavach-Key`, which the static UI does not send |
| `KAVACH_RATE_LIMIT_PER_MIN` | `120` (default) or `240` | No |
| `AGENTIC_URL` / `AGENTIC_API_KEY` | **do not set** to the app's own domain | No |
| `HF_TOKEN` | not needed on Vercel (voice is local) | No |

Commands (run only after approval; `vercel env add` prompts for the value so it is not in shell history):

```powershell
cd C:\Users\rcgop\Desktop\Hackthone!\Kavach\Kavach
# read the token from Cred\vercel.txt without echoing it
$env:VERCEL_TOKEN = ((Get-Content '..\..\Cred\vercel.txt' -Raw) -split "`n" | Select-String -Pattern '^token - (vcp_\S+)' | ForEach-Object { $_.Matches[0].Groups[1].Value.Trim() })
vercel whoami                       # expect: terraecotech-alt
vercel link --yes --project kavach  # first time only; creates .vercel/ (keep it untracked)
vercel env add NVIDIA_API_KEY production
vercel env add NVIDIA_API_KEY preview
vercel env add FALLBACK_API_KEY production
# ... repeat for the variables above; paste values from .env interactively
vercel --prod                        # ONLY after the lead approves
```

(If `vercel env add` is awkward in a non-interactive shell, use the dashboard. Do not pass secret values as CLI
arguments — they can end up in shell history/process lists.)

```powershell
# Post-deploy verification
$base = 'https://<your-deployment>.vercel.app'
Invoke-RestMethod "$base/api/health" | ConvertTo-Json -Depth 5        # status ok, version 2.0.0, llm.mode direct
Invoke-RestMethod "$base/api/demo/scenarios" | ConvertTo-Json -Depth 4
Invoke-RestMethod -Method Post -Uri "$base/api/demo/seed" -ContentType 'application/json' -Body '{}'
Invoke-RestMethod "$base/api/cases?limit=5" | ConvertTo-Json -Depth 4
# open $base/ and $base/ops.html in a browser; run the digital-arrest preset end to end
```

If `/api/health` returns `llm.mode: "offline"`, the provider env vars were not visible to the function (check
Production vs Preview scope, then redeploy). If `/` returns 404 but `/api/health` works, `web/` was not bundled —
check `includeFiles` / `excludeFiles` and that `web/` is not in `.vercelignore`.

### 3.4 Vercel limitations you must tell the judges/operators

1. **SQLite on `/tmp` is ephemeral and per-instance.** Cases/audit written by one function instance are not durable and
   are not shared across cold starts or regions. `/api/demo/seed` and the demo flow still work within a warm instance;
   a redeploy/cold start resets state. Persistent production cases need Neon (below) or another managed store — the
   current `kavach/cases.py` is SQLite-only, so this is a **code change**, not just an env switch.
2. **Cold start** imports numpy/scipy/scikit-learn and trains the synthetic risk model at import (~2.5 s locally, more
   on a cold function) — first request may take several seconds. Subsequent warm calls are fast (~3 ms assess).
3. **Static UI is served by FastAPI**, not Vercel's static CDN, so every asset request runs through the function. Fine
   for a demo; for real traffic, move `web/` to Vercel static hosting and keep `/api/*` on the function.
4. **Python version:** Vercel defaults to **3.12** (supported 3.12–3.15). Local wheels were verified on 3.14; 3.12
   wheels for numpy 2.5.5 / scikit-learn 1.10.0 should resolve, but if the build fails, add `.python-version` with
   `3.13` or `3.14` (lead-owned root file) and redeploy.
5. **Bundle size:** the exclude list keeps the upload to source + `web/`; numpy/scipy/sklearn/onnx-free stack should
   stay well under the 500 MB uncompressed function limit. If Vercel reports the 250 MB/500 MB limit, exclude
   `docs/`, `eval/`, `tests/`, `voice/`, `data/` first (already in `excludeFiles`) and check `.vercelignore`.
6. **No voice service on Vercel** — Pipecat/Whisper/Piper is local-only (separate process, large models). The Vercel
   deployment is the main app + UI only.
7. **In-memory state:** live checks (`PAYMENTS`, checks, rate-limit buckets, metrics counters) are per-instance; only
   cases/audit go to SQLite. Same limitation applies locally (single process) and is expected for the demo.

### 3.5 Neon (durable DB path — verified reachable, not yet wired)

- `neon.txt` `DATABASE_URL` (masked: `postgresql://neondb_owner:***@ep-wispy-frog-avqd3id4.c-11.us-east-1.aws.neon.tech/neondb`)
  was verified: TCP 5432 reachable in ~0.3 s and `SELECT 1` succeeded with TLS via `pg8000`. A pooled URL
  (`...-pooler...`) is also present and is the one to prefer for serverless.
- **Not wired.** `kavach/cases.py` and `kavach/audit.py` use SQLite. To move to Neon: add a Postgres driver
  (e.g. `psycopg[binary]`), implement a case/audit adapter (or SQLAlchemy), read `DATABASE_URL` from env, and set it in
  Vercel (Neon integration can inject it). This is a backend change owned by the lead; no dependency was added here.
- `neon.txt` also holds S3 and Realtime secrets and unrelated Planet.com notes; none are used by Kavach.

## 4. Live verification record (19 December 2026)

### 4.1 Live LLM flow — port 8001, `scripts/run_local.ps1`, temp DBs

```text
health   : 200, status=ok, version=2.0.0, llm.mode=direct,
           chain = nvidia/nemotron-3.5-lightning-30b-a3b -> thinkingmachines/inkling-2-mini
                   -> fallback/deepseek/deepseek-v4.1-flash-1214-free
assess   : 200 in 197 ms; risk_score=1.0, band=critical, action=voice_check, case_id created;
           playbook=digital_arrest (match 0.74), trust.beneficiary high_risk (3 prior fraud reports)
start    : 200 in 2876 ms; agent.model=nvidia/nemotron-3.5-lightning-30b-a3b,
           agent.latency_ms=2850.2, agent.fallback=false; guardrail passed
answer 1 : 200 in 2325 ms; agent.model=nvidia/nemotron-3.5-lightning-30b-a3b, latency 1758.8 ms, fallback=false;
           signals: on_call_instructed, authority_claim, urgency_pressure, secrecy_requested; posterior 1.0
answer 2 : 200 in 2086 ms; decision.action=block_and_alert, typology=digital_arrest,
           headline="Payment stopped: matches a 'digital arrest' scam", confidence 1.0,
           trusted_contact_alerted=true; agent.model=nvidia/nemotron-3.5-lightning-30b-a3b, fallback=false
cases    : 1 case, status=blocked, alerts_count=1
provider : calls=4, fallbacks=0, failures=0, avg_latency_ms=1789.8, last_model=nvidia/nemotron-3.5-lightning-30b-a3b
```

First answer used a digital-arrest story ("CBI officer ... digital arrest ... Rs 48,000 ... safe custody ...
don't tell anyone"); the second added the arrest threat/secrecy. All processes were stopped afterwards; ports 8001/8011
verified free; temp DBs only (nothing written under repo `data/`).

### 4.2 Fallback drill — port 8011, broken primary (`KAVACH_NIM_MODELS=nvidia/does-not-exist`, timeout 30 s)

```text
start  : 200 in 15925 ms; agent.model=fallback/deepseek/deepseek-v4.1-flash-1214-free, latency 15435.3 ms, fallback=true
answer : 200 in 28644 ms; reply hit the 30 s timeout after the fallback served the first call;
         agent.model=offline-template, latency 0 ms, fallback=true
provider: calls=1, fallbacks=1, failures=2 (bad primary + one fallback timeout); cooldowns set for both targets
```

The chain degrades as designed (deterministic template, decision integrity unchanged), but TokenRouter-free is too slow
for reliable multi-call turns. Keep NVIDIA as the demo's primary; treat TokenRouter as last resort.

### 4.3 Deploy auth

`vercel whoami` → `terraecotech-alt` (Vercel CLI 65.16.0), exit 0; API `GET /v2/user` → 200. No deploy, no `git push`,
no GitHub mutation.

## 5. Troubleshooting

| Symptom | Cause / fix |
|---|---|
| `pip` fails with `WinError 32` on Python 3.14 | Transient file lock on a package file. Re-run `setup.ps1` (it retries once) or `pip install -r requirements.txt`; nothing else is wrong. |
| `run_local.ps1` says port in use | Choose `-Port 8011` (or stop the other process). `Get-NetTCPConnection -LocalPort 8000 -State Listen`. |
| `/api/health` shows `llm.mode: offline` | No keys in `.env`/env, `KAVACH_OFFLINE=1`, or `-Offline` was passed. Check `.env` is in the repo root (it is loaded by `kavach/config.py`). |
| 404 from the model / provider | NVIDIA model not actually available (e.g. `nemotron-3.5-decision-8b` is listed but 404s) or TokenRouter's `...1017-free` (confirmed 404). Use the verified ids: `nvidia/nemotron-3.5-lightning-30b-a3b`, `thinkingmachines/inkling-2-mini`, fallback `deepseek/deepseek-v4.1-flash-1214-free`. |
| LLM turns slow or empty | NVIDIA lightning needs `chat_template_kwargs.enable_thinking=false` (the client sends it for `nemotron` models); TokenRouter-free is 6–30 s/call and reasons heavily. |
| 401/403 on mutating API routes | `KAVACH_OPERATOR_KEY` is set; the static UI does not send `X-Kavach-Key`. Unset it for the demo. |
| 429 on mutating API routes | `KAVACH_RATE_LIMIT_PER_MIN` exceeded (default 120, current `.env`-less default 240 in v2 health output); wait or set 0 to disable. |
| Voice warm-up fails or hangs | First run downloads Whisper (~460 MB) + Piper voices; check network, `HF_TOKEN` in `.env`, disk space; inspect the uvicorn log. Pipecat 1.19 may need small API updates vs `voice/server.py` (written for 1.18). |
| Vercel build rejects the entrypoint | Ensure `"framework": null` is present and `api/index.py` is not excluded by `excludeFiles`; use the alternative root `index.py` approach only if the lead prefers the framework preset. |
| Vercel function can't write SQLite | Only `/tmp` is writable; `api/index.py` defaults DBs there when `VERCEL` is set. Do not point `KAVACH_CASES_DB` at `data/cases.db` on Vercel. |

## 6. Files owned by this task

| Path | Purpose |
|---|---|
| `.venv/` | Main env, Python 3.14.5 + `requirements.txt` (gitignored) |
| `.venv-voice/` | Voice env, Python 3.13.5 + `voice/requirements.txt` (ignored via its own `.venv-voice/.gitignore` containing `*`, which `python -m venv` creates — verified with `git check-ignore`; the root `.gitignore`'s `.venv/` alone would not match it) |
| `.env` | Local secrets + verified model config (gitignored; **never commit**) |
| `scripts/setup.ps1` | Idempotent setup (main + optional `-WithVoice`), offline test run with temp DBs |
| `scripts/run_local.ps1` | Run main app on `-Port`, wait for `/api/health`, clean shutdown |
| `scripts/run_all.ps1` | Run main + voice (when `.venv-voice` exists), health-wait both, clean shutdown |
| `scripts/check_creds.py` | Masked read-only credential probe (see CREDENTIALS_MAP) |
| `vercel.json` | Vercel config: `framework: null`, 60 s function, static include + excludes, all-path rewrite |
| `api/index.py` | Vercel ASGI entrypoint exporting `kavach.api:app`; `/tmp` DB defaults on Vercel |
| `docs/CREDENTIALS_MAP.md` | Credential inventory and probe results (masked) |
| `docs/DEPLOYMENT_V2.md` | This guide |

**Not touched by this task:** `kavach/`, `web/`, `tests/`, `docs/API_V2.md`, `README.md`, `.env.example`, `app.py`,
`voice/`. `.venv-voice/` is already ignored through the `.gitignore` file that `venv` writes inside it (`*`); adding
`.venv-voice/` to the root `.gitignore` is still good hygiene. `.vercel/` (created by `vercel link`) is not yet
ignored and should be added before committing; `.vercelignore` is deploy-side and lead-owned.
