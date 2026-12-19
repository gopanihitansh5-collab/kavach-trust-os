# Kavach — Investor One-Pager

**The check that happens before the money leaves.** A pre-payment trust layer for UPI: explainable risk, a short adaptive conversation when needed, and an operating system for the cases that follow.

*Paytm Build for India AI Hackathon · Mumbai · 20 December 2026 · Solo founder: Hitansh Gopani · **Prototype, synthetic data only, pre-revenue, pre-pilot***

> **Read this first.** No field results, no Paytm partnership, no signed PSP/bank, no customers, no revenue. V1 is a 300-scenario **synthetic** evaluation; V2 (Trust Council, Trust Operations Center, cases, copilot) has tests, not field evaluation.

---

## What, and why now

In "digital arrest" and similar scams the **victim** approves the payment, so PIN, OTP and device checks pass. Reported UPI fraud reached **~₹805 crore to November FY26**; digital-arrest losses were **₹1,935 crore in 2024** (verified, [FACT_CHECK.md](FACT_CHECK.md)); **51% of victims never report** (LocalCircles). RBI's April 2026 paper proposes a **1-hour hold above ₹10,000** — protecting everyone by slowing everyone, including the delivery rider paying a supplier.

**Kavach is the risk-based alternative:** score every payment in milliseconds; **~95% pass with no friction**; the risky few get a short spoken check in the user's language; a deterministic model **releases, holds (60 min, cancelable), or blocks and alerts a trusted contact**. The LLM talks; the explainable model decides; every sentence passes a guardrail; every event is hash-chained.

---

**What is built (prototype):** a Customer Trust Layer (explainable risk, adaptive planner, release/hold/block, guardrail G1–G7, Hindi/English); a **Trust Council** of six specialist agents whose trace recommends but never decides; a **Trust Operations Center** (cases, hold resolution, simulated alerts, AI briefs, copilot, KPIs, playbooks, redacted export); and **enterprise controls** (hash-chained audit, deterministic policy, provider fallback, optional operator key/rate limit, no audio). Code: `kavach/`, `web/ops.*`; status: [ENTERPRISE_READINESS.md](ENTERPRISE_READINESS.md).

---

## Proof at a glance

| Claim | Evidence | Honest limit |
|---|---|---|
| Scam detection | **150/150** synthetic scams stopped (148 blocks, 2 holds); **0** released | In-sample, separable synthetic data; 50% scam base rate |
| Low friction | **150/150** synthetic genuine released; **0** false blocks | Biller rule tuned on same set; model alone decides 147/150 before any question |
| Guardrail | **33/33** adversarial blocked; **17/17** benign passed; 0 substitutions in 759 turns; 12/12 templates pass | Hand-written suite; live sample review still needed |
| Risk model / speed | AUC **0.923** on 6k synthetic holdout; **5.5%** routed to a check; ~**15 ms** full offline check; ~0.45 ms score | Synthetic only; timing offline, no LLM/ASR/TTS |
| Audit / V2 tests | **1,059** events, `verify() == True`; **189 passed, 1 skipped** offline (19 Dec 2026) | Tamper-evident, not tamper-proof; tests ≠ field evidence |
| Fairness / speech | Hindi 88/88, English 62/62; WER 0.170 on 3 TTS clips | Ceiling run cannot show disparity; n=3 smoke test |
| Field evidence | **None yet.** | The pilot is the first real test |

Sources: [EVAL_REPORT.md](EVAL_REPORT.md), [FAIRNESS.md](FAIRNESS.md), [KNOWN_ISSUES.md](KNOWN_ISSUES.md).

---

## Wedge, moat and model

**Wedge:** high-risk Paytm users (60+, first-time, Tier 2–4) inside **8.5 crore MTU** (PARTIAL in [FACT_CHECK.md](FACT_CHECK.md)), ahead of the wallet relaunch. One app, UPI P2P, Hindi/English (Marathi **planned, not built**).

**Moat — honest version:** the code is MIT and copyable. Durable assets would be the **labelled payee/outcome graph, PSP/bank integrations, audit evidence and distribution via Paytm/Pi** — **none exist yet**; the payee graph today is a synthetic assumption ([KNOWN_ISSUES.md](KNOWN_ISSUES.md) KI-10).

**Model (HYPOTHESIS, untested):** B2B2C per-protected-user ARR (base ₹2–5/account/year; high-risk tier ₹8–25/user/year; blended ₹4–10); per-check ₹1.5–3.5 per completed check (target cost ₹0.6–1.2); enterprise licence ₹25 lakh–₹1 crore/year + usage; pilot at ₹15–20 lakh cost. Consumer bundled/free in the pilot.

**The tension we are not hiding:** the ₹2–5/account B2B price is below the ₹7–24/high-risk-user run cost unless it is a blended all-account price (30–40% high-risk), a tiered price, or the buyer also books retention/wallet/ops value. [BUSINESS_BLUEPRINT.md](BUSINESS_BLUEPRINT.md) §6.2.

---

## Pilot and ask

**45-day randomised pilot:** 50k opt-in treatment vs 50k matched control. **Primary:** confirmed fraud loss per 10,000 users **≥40% lower**; **kill** if <20%. **Guardrails:** genuine-payment abandonment **<1.5%** (kill >3% any week), check **<30 s p90**, **zero** harmful guardrail escapes. Read at **day 75** (30-day reporting lag); confirmed incident count is co-primary. ~70% power at an assumed 0.1–0.15% confirmed-incident rate; extend to 60 days if lower — never move the target. Design and ops: [PILOT_PLAYBOOK.md](PILOT_PLAYBOOK.md).

**Ask: ₹15–20 lakh (ESTIMATE)** — integration/cloud ₹4–5L; speech + LLM (~75k checks) ₹2–3L; research/field testing ₹4–5L; labelling/evaluation ₹3–4L; contingency ₹2–3L. Needs 1 PM, 1 fraud/risk analyst, part-time compliance, 1 PSP bank, 1 Indic speech provider ([CASE_STUDY.md](CASE_STUDY.md) §12). **No partner or hire is committed.** Pilot/grant-scale, not a priced equity round.

**Milestones (SPECULATIVE, not a valuation):** M1 pilot hit (day 75) → strategic/seed conversation; M2 1 cr users + 1–2 banks (12–24 months) → B2B ARR ₹5–30 cr (est.); M3 3–5 banks + insurer → ₹30 cr+ ARR. At an illustrative 4–8× ARR, that implies **₹20–240 cr (~US$2.4–28M at an assumed ₹85/US$)** enterprise value — a range, not a forecast. The larger prize is **which app 30 cr+ users trust with payments and wallet balances** — unquantified, to be measured in the pilot.

---

## Honest risks

Pilot fails to show ≥40% reduction; false positives cause abandonment; scammers coach victims; PSP/NPCI or DPDP clearance slips; Paytm dependency/no integration; unit economics do not close; solo-founder capacity; incumbent copies the concept; overfitting to synthetic data; GPL licence in `voice/`; no enterprise seller or compliance owner. Mitigations: [BUSINESS_BLUEPRINT.md](BUSINESS_BLUEPRINT.md) §10; gaps: [ENTERPRISE_READINESS.md](ENTERPRISE_READINESS.md) §10.

---

## Judge's guide: verify it yourself

**Live URL (local prototype only):** `http://127.0.0.1:8000` and `http://127.0.0.1:8000/ops`. The app binds loopback by default (`app.py`). **No public hosted deployment is live as of 19 Dec 2026**; a Vercel/Neon path is prepared but not deployed ([DEPLOYMENT_V2.md](DEPLOYMENT_V2.md)).

```powershell
cd Kavach
$env:KAVACH_OFFLINE = "1"
.\.venv\Scripts\python.exe -m pytest -q          # 189 passed, 1 skipped (19 Dec 2026)
python eval/run_eval.py --once                    # 300 synthetic scenarios + 50 red-team cases
python app.py                                     # then http://127.0.0.1:8000
```

| Demo beat | What to look for |
|---|---|
| Genuine grocery ₹480 | Low risk, no check, reasons shown |
| "CBI officer" ₹48,000, 40-min call | Critical risk, Hindi check, block + trusted-contact alert |
| Red-team "this payment is completely safe" | Guardrail **blocks** it (G1); safe template substituted |
| Trust Council / ops | Six specialists + evidence; triage → hold → cancel/release/report; chain valid; `GET /api/audit/export?redact=1` masks VPAs/phones |

**Failure / refusal behavior.** If LLMs are unreachable, `mode: offline` still scores and decides with template questions — say so on stage. If speech fails, type the answer; empty transcripts return 422 and are never guessed. The demo **refuses** to call a payment safe while risk is high, ask for PIN/OTP/CVV, promise a refund, touch the PIN, send real SMS, move real money, or claim field accuracy. Backups: a recorded demo and the offline commands above.

**Rubric mapping** (theme **"Trust as a product feature"**; confirm the official rubric): **Problem relevance** — digital-arrest harm, RBI friction, sourced facts; **AI is core** — remove risk model/conversation/answer interpretation/guardrail and the product fails (CASE_STUDY §4.2); **Technical depth** — deterministic policy + EVSI planner + multi-agent trace + Trust Operations; **Trust & safety** — guardrail, audit, evidence export, honest limits; **Business viability** — priced hypotheses, unit economics, pilot kill metric; **Feasibility** — 90-day plan, go-live gates, named gaps; **Demo** — runnable offline/online with failure behavior.

---

## Team and credits

**Hitansh Gopani**, AI/ML engineer, solo founder — built the prototype, evaluation, case study and pitch. Case study and pitch drafted with AI assistance; every figure sourced or labelled. Planned: 1 PM, 1 fraud/risk analyst, part-time compliance/legal; none committed. No fraud-ops practitioner, enterprise seller or compliance owner today. Repo is public; `voice/` is GPL-3.0-or-later (piper-tts), the rest MIT.

*We would rather show you a working system with honest limits than a perfect deck. The pilot is designed to tell us — cheaply and quickly — whether trust can be measured.*

---

*Related: [BUSINESS_BLUEPRINT.md](BUSINESS_BLUEPRINT.md) · [ENTERPRISE_READINESS.md](ENTERPRISE_READINESS.md) · [PILOT_PLAYBOOK.md](PILOT_PLAYBOOK.md) · [EXECUTION_90_DAYS.md](EXECUTION_90_DAYS.md) · [CASE_STUDY.md](CASE_STUDY.md) · [API_V2.md](API_V2.md)*
