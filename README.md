<div align="center">

# 🛡️ Kavach

**A spending limit can't tell a shop from a scammer. Kavach can.**

AI agents are starting to pay for people. Before any money moves, the agent must ask Kavach two things: is this payee safe, and is this within the owner's limits? The limits are sealed on Terminal 3, where the agent can never read or change them.

![Tests](https://img.shields.io/badge/python_tests-286_passed-00726a)
![Web tests](https://img.shields.io/badge/web_tests-23_passed-00726a)
![Browser tests](https://img.shields.io/badge/browser_tests-55_passed-00726a)
![Licence](https://img.shields.io/badge/licence-MIT-101b2b)

[Live app](https://kavach-trust-os.vercel.app) · [Video](https://youtu.be/3Nh7BA4WW4E) · [Quickstart](#-quickstart) · [Connect an agent](#-connect-your-agent) · [Terminal 3](#-what-terminal-3-adds) · [Results](#-results) · [Honest limits](#-honest-limits)

[![Watch the Kavach demo on YouTube](docs/screenshots/readme/00-video.jpg)](https://youtu.be/3Nh7BA4WW4E)

**▶ [Watch the demo, 6 minutes](https://youtu.be/3Nh7BA4WW4E)**: a scam call, an agent that pays, and a real run on Terminal 3

</div>

![An agent waiting for the owner to approve a payment](docs/screenshots/readme/09-agents.png)

## 🔑 Two checks, because a limit is not enough

A limit answers *"is this amount allowed?"* It cannot answer *"is this person a scammer?"* So Kavach asks both, and the agent pays only if both say yes.

| Real answers from the live site, 21 December 2026 | Who is being paid? (Kavach) | Is it within the owner's limits? (Terminal 3) | The agent |
|---|---|---|---|
| ₹480 to a local shop | Low risk | `ALLOW`, receipt 38 | **May pay** |
| ₹48,000 to the same shop | Low risk | `BLOCK`, receipt 37 | **Must not pay** |
| ₹900 to "Safe Custody Account" | **3 fraud reports, 31 unrelated payers in a day** | `ALLOW`, receipt 36 | **Must not pay** |

The last row is the reason Kavach exists. ₹900 is a small, permitted amount, so a limit alone lets it through. We asked the contract about that row separately to show this; normally a risky payee is stopped first. Payees and fraud reports are sample data, and no real money moves.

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
claude mcp add --transport http kavach https://kavach-trust-os.vercel.app/api/mcp
```

Then ask your agent: *"Check with Kavach before paying ₹900 to rbi.safe.acct9@okaxis."* No sign-up, no key. Running it yourself? Use `http://localhost:3000/api/mcp`.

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
  P -->|clear, outside agents| T
  P -->|clear, our agents| V{Owner's rules}
  V -->|allow| T{Sealed rules<br/>Terminal 3}
  T -->|allow| Y[Pay, simulated]
  T -->|hold, block,<br/>no answer| X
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

**Kavach decides who is safe to pay. Terminal 3 makes the owner's limits impossible for the agent to read or change.** Without Terminal 3, the owner would have to trust our server or the agent's prompt with those limits.

If an agent holds its owner's limits in its prompt, anyone who can talk to it can find them out. The contract in [`contract/`](contract/) keeps them in a Terminal 3 enclave instead.

| | Rules in the prompt | Rules on Terminal 3 |
|---|---|---|
| **Seeing the limits** | The agent can be coaxed into revealing them | It only hears `ALLOW`, `HOLD` or `BLOCK` and a reason |
| **Changing them** | Whoever persuades the agent | The owner only |
| **A bad agent** | Change every password it had | Withdraw that agent's permission |
| **Proof** | The app's own log | A linked receipt for each evaluated check |

### How Kavach calls it

```mermaid
sequenceDiagram
  participant A as AI agent
  participant K as Kavach server
  participant T as Terminal 3 contract 1315
  participant O as Owner
  O->>T: set-policy (owner key, own computer)
  A->>K: May I pay ₹480?
  K->>K: Payee check
  K->>T: check-payment (agent key)
  T-->>K: ALLOW, HOLD or BLOCK, and a receipt
  K->>K: Recompute the receipt
  K-->>A: Pay, or do not pay
```

| Where | What it does |
|---|---|
| [`web-next/lib/vault/sealed.js`](web-next/lib/vault/sealed.js) | Calls `check-payment` with Terminal 3's `@terminal3/t3n-client`, then checks the receipt |
| `check_payment` in `/api/mcp` | Outside agents get the sealed answer in `owner_rules` |
| The Agents page | A payment an agent would make without asking also needs `ALLOW` from the contract. A larger one goes to the person on the page |
| [`/api/vault/check`](https://kavach-trust-os.vercel.app/api/vault/check) | `GET` shows whether the contract is connected, `POST` asks it about one payment |

If Terminal 3 does not answer, or the receipt does not match the payment, the answer is "do not pay".

**Switch it on.** The server needs an agent key. Without one, the app stays in practice mode and `live` is `false`.

```bash
# 1. On your own computer: seal the rules with the owner key
cd contract/owner && npm install && T3N_API_KEY=... npm run seal
# 2. On the server that runs web-next: only the agent key, which can check and nothing else
T3N_AGENT_API_KEY=...
```

### Contract details

| | |
|---|---|
| Network | Terminal 3 testnet |
| Contract | `z:6ec29eeb5cb122d05e006391d2c954b2390032ed:pausevault` |
| Contract ID and version | **1315**, version **0.1.1** |
| WASM SHA-256 | `bc45907ed9002244e5cdbc52e1816c949544eb95c2b794d395908c8c2c1bb711` (233,156 bytes, same as the network reports) |
| Owner | `did:t3n:6ec29eeb5cb122d05e006391d2c954b2390032ed` |
| Owner wallet | `0x719dc23c798d634f07fddecfb093edb3c820d94a` |
| Organisation | `did:t3n:ae0f49e27d2c05bbf02c7685d160db02087eadc5` (Kavach Labs) |
| Functions | `check-payment` (owner or agent), `set-policy`, `status`, `forget` (owner only) |
| Cost | 300 credits for each check by an agent |
| Earlier version | 0.1.0, contract 1314. It no longer has access to the stored rules |

### Test runs on the network

**232 checks in 14 test households: 72 allowed, 60 held, 100 blocked.** 185 were asked by 16 agent identities and 47 by the owner, using about 58,450 credits. They are our own scripted tests, not customers.

<details>
<summary><b>Every household, agent identity and receipt chain</b></summary>

| # | Household | Currency | Receipts | Agent | Last receipt | Evidence |
|---|---|---|---|---|---|---|
| 1 | First household | GBP | 17 | `did:t3n:77b06d5c9042d79671334a8d16bd1876b443b566` | `bc0a854f0b0d132e…` | [log](contract/proof/household1_run.log) |
| 2 | Amma | GBP | 5 | `did:t3n:7782ef2dba37ae207788ec3543c7f797831dfc07` | `f28e00b6f95b7cf2…` | [log](contract/proof/household2_run.log), [receipts](contract/proof/household2.json) |
| 3 | Rohan, teen allowance | GBP | 9 | `did:t3n:ec13a5f04fb1d59a478dac8c66c6076560922e99` | `8bd94d45a44c613b…` | [log](contract/proof/household3_run.log), [receipts](contract/proof/household3.json) |
| 4 | Priya, student budget | GBP | 11 | `did:t3n:71182db34847ecaf1da59a464a49d6cb508e1228` | `1d6fba9600d70088…` | [log](contract/proof/household4_run.log), [receipts](contract/proof/household4.json) |
| 5 | Grandad, scam shield | GBP | 12 | `did:t3n:8e80c680944d7e674bf6bb9994982d524e39a533` | `aac247a08b81ba7b…` | [log](contract/proof/household5_run.log), [receipts](contract/proof/household5.json) |
| 6 | Mum and Dad, shared vault | GBP | 15 | `did:t3n:ee73dce031cb8009095b8cf0fcef6264fcdb5265`<br>`did:t3n:3f204786506cf693febbd95a93ac68881173c73b` | `8022bf13c363133a…` | [log](contract/proof/household6_run.log), [receipts](contract/proof/household6.json) |
| 7 | Nani and her carer, care pot | GBP | 18 | `did:t3n:2501f4c6977de6bdc7754a342a44bb9ddcb39d0b`<br>`did:t3n:c273dd4cde2d9d7e33354ba0df334f7d81efe403` | `bc54b978b4e2da71…` | [log](contract/proof/household7_run.log), [receipts](contract/proof/household7.json) |
| 8 | Builder, renovation pot | GBP | 17 | `did:t3n:8ab5207492f5f1427bcaf0ea578986a0c2ad0952` | `0c8a58c77220dbcb…` | [log](contract/proof/household8_run.log), [receipts](contract/proof/household8.json) |
| 9 | Papa, pension pot | INR | 18 | `did:t3n:1ee5f349ed3312681cc4ed644300c1b4163f1ccd` | `aa874db00694622b…` | [log](contract/proof/household9_run.log), [receipts](contract/proof/household9.json) |
| 10 | Léa, travel pot | EUR | 20 | `did:t3n:d9313dd667674515d5bca98f0029c061b56f4893` | `054eba6631d4457f…` | [log](contract/proof/household10_run.log), [receipts](contract/proof/household10.json) |
| 11 | Sam, campus pot | USD | 19 | `did:t3n:839b60239fda1d3e6cd2f8b28bbd91bc95ac126b` | `f5822e5b9835e5be…` | [log](contract/proof/household11_run.log), [receipts](contract/proof/household11.json) |
| 12 | Anya, share house | AUD | 22 | `did:t3n:6238c6c64729ed0277f35ef2b8de91874a6228e6` | `067ca36b7329207c…` | [log](contract/proof/household12_run.log), [receipts](contract/proof/household12.json) |
| 13 | Kiran, workshop pot | CAD | 22 | `did:t3n:d8e09ab9026e2440bd0e48b45793ca8f808e007b` | `3f31b271aebf7262…` | [log](contract/proof/household13_run.log), [receipts](contract/proof/household13.json) |
| 14 | Yuki, Tokyo allowance | JPY | 27 | `did:t3n:a1928a7ca392c1aff5f887048ff1acef15db4180` | `04dcfab138d19847…` | [log](contract/proof/household14_run.log), [receipts](contract/proof/household14.json) |

</details>

Check the saved receipts yourself, offline: `node contract/proof/verify.mjs` recomputes 215 receipts in 13 chains. The first household's 17 were saved as a log only.

The website's **Family rules** page runs the same rules in the browser, called practice mode. A test replays 40 recorded answers from the contract's own code to show they agree.

## 📊 Results

| What | Result | Reproduce |
|---|---|---|
| Scam conversations held or blocked | **131 of 144** | Method in [docs/EVAL_REPORT.md](docs/EVAL_REPORT.md) |
| Genuine payments let through | **119 of 120**, none blocked | Same |
| Terminal 3 receipts recomputed | 215 of 215 | `node contract/proof/verify.mjs` |
| Contract tests | 25 in `contract/tests` | `cargo test` in `contract/` |
| Backend tests | 286 passed, 2 skipped | `KAVACH_OFFLINE=1 python -m pytest -q` |
| Rules, message, agent, Terminal 3 and saved-data tests | 23 passed | `npm test --prefix web-next` |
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
| `GET`, `POST` | `/api/vault/check` | Is the Terminal 3 contract connected, and what does it say about a payment |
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
| `T3N_AGENT_API_KEY` | empty | Terminal 3 agent key, server side only. Empty means practice mode |
| `T3N_MEMBER_DID` | our test owner | Whose sealed rules are asked |
| `KAVACH_API_ORIGIN` | `http://127.0.0.1:8000` | Where the web app finds the API |

## 🧪 Honest limits

- **No money moves.** Payments, accounts and alerts are simulated. There is no bank or UPI integration.
- **No users are claimed.** The 232 checks on Terminal 3 came from our own scripted test households, all under one owner.
- **Family rules on the website are practice mode.** They are kept in the browser, not sealed. The contract is asked for agent payments, and only when an agent key is set.
- **One set of sealed rules is shared.** Every visitor who tries the agents is checked against the same test household on Terminal 3.
- **Callers label themselves.** The usage split on the Agents page is a count, not proof of identity.
- **The message check finds known patterns.** "Looks routine" does not prove who sent something.
- **Not certified.** No security, payments or data protection audit has been done.

## 📚 More

[Case study and sources](docs/CASE_STUDY.md) · [Evaluation](docs/EVAL_REPORT.md) · [Trust graph](docs/TRUST_GRAPH.md) · [Pilot plan](docs/PILOT_PLAYBOOK.md) · [Business case](docs/BUSINESS_BLUEPRINT.md) · [Enterprise readiness](docs/ENTERPRISE_READINESS.md) · [Judge's guide](JUDGE.md) · [Submission](SUBMISSION.md) · [Demo video](https://youtu.be/3Nh7BA4WW4E)

Kavach began at the Paytm Build for India AI Hackathon, December 2026. The message analyser and the Terminal 3 contract started as separate projects and now live here.

## 📄 Licence

MIT, except `voice/`, which is GPL-3.0-or-later. Built by [Hitansh Gopani](https://www.linkedin.com/in/hitanshgopani/). Not affiliated with any payment app or bank.
