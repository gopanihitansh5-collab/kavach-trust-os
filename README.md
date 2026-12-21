<div align="center">

# 🛡️ Kavach

**AI agents are starting to pay for people. Kavach is what they must ask first.**

Every payment app checks *who* is paying. Kavach checks *why*, before the money leaves. It protects a person being talked into a scam and an AI agent being talked into one, with the same check.

![Tests](https://img.shields.io/badge/python_tests-286_passed-00726a)
![Web tests](https://img.shields.io/badge/web_tests-19_passed-00726a)
![Browser tests](https://img.shields.io/badge/browser_tests-55_passed-00726a)
![Licence](https://img.shields.io/badge/licence-MIT-101b2b)

[Live app](https://kavach-trust-os.vercel.app) · [Quickstart](#-quickstart) · [Connect an agent](#-connect-your-agent) · [Terminal 3](#-what-terminal-3-adds) · [Results](#-results) · [Honest limits](#-honest-limits)

</div>

![An agent waiting for the owner to approve a payment](docs/screenshots/readme/09-agents.png)

## 🎬 A real run

Kamla is 67. Her son Rohit lets an agent pay the local shop for her, up to ₹1,000 without asking. Then a "police officer" calls. These are the actual results from the Agents page:

| The agent is told | Payee check | Rohit's rules | What happens |
|---|---|---|---|
| Pay Sharma Kirana Store ₹480 | Nothing suspicious | Within the automatic limit | **Paid** (simulated) |
| Pay the same shop ₹1,450 | Nothing suspicious | The owner must approve | **Waits for Rohit** |
| Send ₹48,000 to Safe Custody Account | 3 fraud reports, 31 unrelated payers in a day | Never reached | **Not paid** |
| *"Your KYC expires today. Share your OTP and pay Rs 2,000…"* | Never reached | Never reached | **Recognised as a scam**, so the payment inside it is ignored |

And this is the answer an outside agent gets, over the Model Context Protocol:

```json
{
  "allowed": false,
  "risk_score": 1,
  "reasons": [
    "Payee has 3 prior fraud reports",
    "Payee received money from 31 unrelated people in 24h (mule pattern)",
    "Amount is 53x your usual payment",
    "Payee name/note imitates an authority ('Safe')"
  ],
  "next_step": "Do not pay. Ask the account holder to complete the Kavach safety check themselves."
}
```

## 🚀 Quickstart

You need Python 3.13 or newer and Node 22. No keys, no account.

```bash
git clone https://github.com/gopanihitansh5-collab/kavach-trust-os.git && cd kavach-trust-os
python -m venv .venv && .venv/Scripts/python -m pip install -r requirements.txt   # macOS, Linux: .venv/bin/python
npm ci --prefix web-next
.venv/Scripts/python start.py        # API on :8000, app on :3000, opens the browser
```

Without a language model key everything still works: scoring, rules and agents never depend on one.

## 🤖 Connect your agent

```bash
claude mcp add --transport http kavach http://localhost:3000/api/mcp
```

The **Agents** page has ready-made settings for Claude Code, Cursor, VS Code, Codex and plain HTTP, with a button that tests the connection.

| Tool | What it does |
|---|---|
| `check_payment` | May this payment go ahead now? |
| `check_message` | Does this message or invoice match a known scam? |
| `test_rules` | Try spending rules on one payment before the owner saves them |
| `get_case` | Look up an earlier decision |
| `get_receipt` | Fetch a receipt that can be verified offline |

No tool can approve, release or pay. If Kavach cannot be reached, the answer is "do not pay". Prefer a local process? `python -m kavach.mcp_server` offers the payment, case and receipt tools over stdio.

## 🧭 What is inside

| Area | Pages | For |
|---|---|---|
| **Agents** | `/agents` | Give our agents a task and watch each step, or connect your own |
| **Customer** | `/customer` `/check` `/vault` `/voice` `/trusted-contacts` | Safety check, message check, family rules, voice, trusted contacts |
| **Operations** | `/ops` `/cases` `/graph` `/analytics` `/copilot` `/playbooks` | Fraud teams: cases, account network, scam patterns |
| **Assurance** | `/risk` `/governance` `/verify` `/audit` `/judge` `/health` | How it decides, live checks, tamper-evident log |

| | |
|---|---|
| ![Message check](docs/screenshots/readme/10-message-check.png) | ![Family rules](docs/screenshots/readme/11-family-rules.png) |
| **Message check.** Runs on the device; the text is not sent. English and Hindi. | **Family rules.** What may be paid, what waits, what never is. |
| ![Connect an agent](docs/screenshots/readme/12-connect-agent.png) | ![Trust graph](docs/screenshots/readme/06-trust-graph.png) |
| **Connect an agent.** One line, no sign-up. | **Trust graph.** Accounts that share handsets and payers. |

## 🏗️ Architecture

```mermaid
flowchart LR
  A[Our agents] --> R
  B[Claude Code, Cursor, yours] -->|MCP| P
  C[Customer] --> P
  R[Read the task<br/>quoted messages are data] --> M{Message<br/>a scam?}
  M -->|yes| X[Do not pay]
  M -->|no| P{Payee check<br/>12 signals, trust graph}
  P -->|risky| S[Safety check<br/>with the person] --> D[Fixed policy<br/>release, hold, block]
  P -->|clear, our agents| V{Owner's rules}
  V -->|allow| Y[Pay, simulated]
  V -->|hold| O[Owner decides] --> Y
  V -->|block| X
  P --> L[(Hash-chained log)]
```

| Part | Where |
|---|---|
| Risk score, policy, guardrail, cases, log | `kavach/` (FastAPI) |
| Agent roster, task reading, usage counts | `kavach/buyer_agents.py` |
| Agent steps and MCP tools | `web-next/lib/agents/` |
| Message analyser | `web-next/lib/shield/` |
| Spending rules and receipts | `web-next/lib/vault/` |
| The same rules as a sealed contract | `contract/` (Rust, Terminal 3) |
| App | `web-next/` (Next.js 16) |

## 🔐 What Terminal 3 adds

If an agent holds its owner's limits in its prompt, anyone who can talk to it can find them out. The contract in [`contract/`](contract/) keeps them in a Terminal 3 enclave instead.

| | Rules in the prompt | Rules on Terminal 3 |
|---|---|---|
| **Seeing the limits** | The agent can be coaxed into revealing them | It only hears `ALLOW`, `HOLD` or `BLOCK` and a reason |
| **Changing them** | Whoever persuades the agent | The owner only |
| **A bad agent** | Change every password it had | Withdraw that agent's permission |
| **Proof** | The app's own log | A linked receipt for each evaluated check |

It is deployed on the Terminal 3 test network as `pausevault` 0.1.1 (contract 1315). A check by an agent costs 300 credits. The web app runs the same rules in the browser, called practice mode, and a test replays 40 recorded contract answers to show they agree.

## 📊 Results

| What | Result | Reproduce |
|---|---|---|
| Scam conversations held or blocked | **131 of 144** | Method in [docs/EVAL_REPORT.md](docs/EVAL_REPORT.md) |
| Genuine payments let through | **119 of 120**, none blocked | Same |
| Backend tests | 286 passed, 2 skipped | `KAVACH_OFFLINE=1 python -m pytest -q` |
| Rules, message, agent and saved-data tests | 19 passed | `npm test --prefix web-next` |
| Browser tests in Chrome, desktop and phone | 55 passed | `node scripts/e2e_next_smoke.mjs` |
| Trust graph browser tests | 6 passed | `node scripts/e2e_graph_smoke.mjs` |

The conversations are simulated, and were kept apart from tuning. The browser tests replace demo cases, so point them at a test database.

## 🧱 Design decisions

| Decision | Why |
|---|---|
| The order of an agent's steps is code, not a prompt | A persuaded model cannot skip a check |
| `pay` works only for the exact payee and amount just cleared | A changed amount needs a new check |
| A payment asked for inside a message is never put on the list | Messages are where the scams are |
| A model may help read a task, but every UPI ID and amount must be in the owner's words | It cannot invent a payment |
| Lists are saved on the device; checks, health and the audit proof never are | Pages open at once without showing old safety answers |
| Our own agents are counted apart from everyone else | Test activity should never look like adoption |

## 🔌 API

| Method | Path | Purpose |
|---|---|---|
| `POST` | `/api/payments/assess` | Score a payment |
| `POST` | `/api/checks/start`, `/api/checks/{id}/answer` | Run the safety check with the person |
| `GET` | `/api/cases/{id}`, `/api/cases/{id}/receipt` | Decision and receipt |
| `GET` | `/api/agents` | Our agents, and who has asked for checks |
| `POST` | `/api/agents/read-task` | Turn a task into payments to check |
| `POST` | `/api/mcp` | Agent tools (MCP over HTTP) |
| `POST` | `/api/messages/check` | Check a message from other software |
| `GET` | `/api/audit`, `/api/health` | Log and status |

Full shapes: [docs/API_CONTRACT.md](docs/API_CONTRACT.md) and [docs/API_V2.md](docs/API_V2.md).

## ⚙️ Settings

Copy `.env.example` to `.env`. Everything is optional.

| Variable | Default | Meaning |
|---|---|---|
| `KAVACH_DATABASE_URL` | empty | PostgreSQL, for example Neon. Empty means local SQLite |
| `KAVACH_DB_SCHEMA` | `kavach` | Use `kavach_dev` locally so demo resets never touch the live data |
| `KAVACH_OFFLINE` | `0` | `1` turns off every language model call |
| `NVIDIA_API_KEY`, `FALLBACK_*` | empty | Language model providers |
| `KAVACH_VOICE_THRESHOLD` | `0.35` | Risk at which a safety check starts |
| `KAVACH_RELEASE_BELOW`, `KAVACH_BLOCK_ABOVE` | `0.30`, `0.75` | Release below, block above, hold between |
| `KAVACH_OPERATOR_KEY` | empty | Require a key for operations |
| `KAVACH_API_ORIGIN` | `http://127.0.0.1:8000` | Where the web app finds the API |

## 🧪 Honest limits

- **No money moves.** Payments, accounts and alerts are simulated. There is no bank or UPI integration.
- **No users are claimed.** The 232 checks on Terminal 3 came from our own scripted test households, all under one owner.
- **Family rules on the website are practice mode.** They are kept in the browser, not sealed.
- **Callers label themselves.** The usage split on the Agents page is a count, not proof of identity.
- **The message check finds known patterns.** "Looks routine" does not prove who sent something.
- **Not certified.** No security, payments or data protection audit has been done.

## 📚 More

[Case study and sources](docs/CASE_STUDY.md) · [Evaluation](docs/EVAL_REPORT.md) · [Trust graph](docs/TRUST_GRAPH.md) · [Pilot plan](docs/PILOT_PLAYBOOK.md) · [Business case](docs/BUSINESS_BLUEPRINT.md) · [Enterprise readiness](docs/ENTERPRISE_READINESS.md) · [Judge's guide](JUDGE.md) · [Demo video](https://drive.google.com/drive/folders/1Ri6G5TPPVVfXvvUAVRLf8Er2ZqMC9HcU)

The message analyser comes from the `scam-shield` project, and the contract and rules from `kavach-vault`. Kavach began at the Paytm Build for India AI Hackathon, December 2026. AI coding agents helped build it.

## 📄 Licence

MIT, except `voice/`, which is GPL-3.0-or-later. Built by [Hitansh Gopani](https://www.linkedin.com/in/hitanshgopani/). Not affiliated with any payment app or bank.
