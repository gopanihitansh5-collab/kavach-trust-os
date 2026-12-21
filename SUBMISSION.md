# Kavach: a spending limit can't tell a shop from a scammer

Text for the DoraHacks page of the **Terminal 3 Build+Scale Agent Micro Grant**.

**[Demo video](https://youtu.be/3Nh7BA4WW4E)** · **[Live app, no sign-up](https://kavach-trust-os.vercel.app)** · **[Watch an agent work](https://kavach-trust-os.vercel.app/agents)** · **[Judge's guide](JUDGE.md)** · **[Code](https://github.com/gopanihitansh5-collab/kavach-trust-os)**

**One line:** Before an AI agent pays, Kavach checks who is being paid, and Terminal 3 checks the owner's sealed limits. Both must say yes.

## The problem

Kamla is 67. A "police officer" keeps her on the phone and tells her to move ₹48,000 to a safe account. Her PIN and OTP are correct, so the bank sees a normal payment.

Now an AI agent can pay for her too. If its limits sit in its prompt, the same caller can talk it into revealing or ignoring them.

## Why a limit is not enough

A limit answers *"is this amount allowed?"* It cannot answer *"is this person a scammer?"* So Kavach asks both, and the agent pays only if both say yes.

| Real answers from the live site, 21 December 2026 | Who is being paid? (Kavach) | Is it within the owner's limits? (Terminal 3) | The agent |
|---|---|---|---|
| ₹480 to a local shop | Low risk | `ALLOW`, receipt 38 | **May pay** |
| ₹48,000 to the same shop | Low risk | `BLOCK`, receipt 37 | **Must not pay** |
| ₹900 to "Safe Custody Account" | **3 fraud reports, 31 unrelated payers in a day** | `ALLOW`, receipt 36 | **Must not pay** |

The last row is the reason Kavach exists. ₹900 is a small, permitted amount, so a limit alone lets it through. We asked the contract about that row separately to show this; normally a risky payee is stopped first. Payees and fraud reports are sample data, and no real money moves.

**Kavach decides who is safe to pay. Terminal 3 makes the owner's limits impossible for the agent to read or change.** Without Terminal 3, the owner would have to trust our server or the agent's prompt with those limits.

## Who it is for

Families who let an agent pay small bills, and developers whose agents handle someone else's money.

## What it does

- **Ask:** an agent calls `check_payment` before it pays, with one line of setup over MCP.
- **Check:** Kavach scores the payee, using fraud reports, unusual payers and linked accounts.
- **Decide:** the owner's limits are sealed in a Terminal 3 contract. The agent hears `ALLOW`, `HOLD` or `BLOCK`, never the limits.
- **Prove:** each evaluated check leaves a receipt linked to the one before it.

## What is real

| Part | Status | Proof |
|---|---|---|
| Contract `pausevault` 0.1.1, ID 1315 | Deployed on the Terminal 3 testnet | [IDs and digest](README.md#contract-details) |
| 232 checks in 14 households, 16 agent identities | Real testnet runs, scripted by us | [`contract/proof/`](contract/proof/) |
| Server asks the contract before an agent pays | Live | [Live status](https://kavach-trust-os.vercel.app/api/vault/check), [`sealed.js`](web-next/lib/vault/sealed.js) |
| Agent endpoint over MCP | Live | [Connect an agent](README.md#-connect-your-agent) |
| Payments, accounts and alerts | Simulated | [Honest limits](README.md#-honest-limits) |

## Safe by construction

- The server's agent key can call `check-payment` and nothing else.
- Only the owner's key can change rules or approve a held payment in the contract.
- The server recomputes the receipt and refuses one that does not match the payment.
- If Terminal 3 does not answer, the agent does not pay.

## How it meets the criteria

- **Traction (80%):** checks are counted in public on the [Agents page](https://kavach-trust-os.vercel.app/agents), with our own agents kept apart from outside ones. The 232 testnet checks are ours, and we do not present them as adoption.
- **Visibility (20%):** the [demo video](https://youtu.be/3Nh7BA4WW4E) includes a real run on Terminal 3.

## Verify it yourself

```bash
git clone https://github.com/gopanihitansh5-collab/kavach-trust-os.git && cd kavach-trust-os
node contract/proof/verify.mjs     # recomputes 215 Terminal 3 receipts, offline
```

## Built with

Terminal 3: a Rust contract in the enclave, private key-value storage, agent identities, member delegation, credits, `@terminal3/t3n-client` and `@terminal3/t3n-sdk`. Also Next.js, FastAPI and PostgreSQL.

## Feedback for Terminal 3

- Member delegation stops at 10 unique agents. We had to remove older agents to add new households.
- An identity made from a wallet alone cannot join an organisation, because it has no verified email. The error says the user does not exist.
- A 403 from `invoke` does not always say if the cause is a missing grant or no credit.

## Limits

This is a prototype. No real money moves, all test data is simulated, and there has been no security or payments audit.
