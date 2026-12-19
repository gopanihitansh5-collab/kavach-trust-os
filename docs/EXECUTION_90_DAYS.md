# Kavach — 90-Day Execution Plan

**From today's prototype to a live, gated pilot.** Day 0 = 19 December 2026 · 90 days = 19 March 2027 · Owner: founder, with roles to fill

> **Plan, not a report.** The current team is **one person** (founder/AI engineer); every other owner is a role to hire, contract or borrow. Budget depends on the ₹15–20 lakh ask ([BUSINESS_BLUEPRINT.md](BUSINESS_BLUEPRINT.md) §12). **No pilot launches with a P0 go-live gate open** ([ENTERPRISE_READINESS.md](ENTERPRISE_READINESS.md) §9).

---

## 1. Gate map and critical path

| Gate | When | Must be true | Decision |
|---|---|---|---|
| **G0 — Demo frozen** | Day 7 (26 Dec) | V2 tests green; event demo delivered; held-out eval started; licence/CI hygiene; owners named; protocol v0; vendor RFQs; PSP/compliance intros. | Freeze v2.1; release pilot budget. |
| **G1 — Evidence + compliance** | Day 30 (17 Jan) | Held-out + fairness evaluation with failures, not a ceiling; DPIA v1 + counsel; India-resident provider plan/DPAs; PSP sponsorship; consent copy in 3 languages; 30 interviews; RBAC/auth, retention, redaction, case export in progress; speech vendor selected. | Proceed to integration/shadow, or re-baseline. |
| **G2 — Shadow calibrated** | Day 45 (31 Jan) | Shadow scoring on live/synthetic-like traffic; ~95% pass and thresholds calibrated; labelling SOP + blind review; ops trained; load/security review; feature flag + kill switch; real alert channel tested. | Proceed to readiness, or extend shadow. |
| **G3 — Pilot go-live** | Day 60 (14 Feb) | **All P0 gates closed:** PSP sign-off; DPIA; consent/withdrawal; RBAC/SSO; trusted-contact lifecycle + delivery; incident runbook/kill switch; labelling SOP; pre-registered protocol; held-out/fairness/ASR/red-team evidence; India-resident providers; trained ops; 30 interviews. | Launch 5% treatment; ramp on schedule. |
| **Interim safety** | Pilot week 4 (~Day 84) | Abandonment, false positives, guardrail, privacy (aggregate safety view only). | Continue / pause / stop. |
| **Final read** | Pilot day 75 (~Day 135, outside 90 days) | Confirmed fraud loss per 10k, incident count, guardrails, fairness, ops, cost. | **Go / iterate / kill** ([PILOT_PLAYBOOK.md](PILOT_PLAYBOOK.md) §7). |

**Critical path:** PSP sign-off and DPIA → data-sharing agreement → shadow mode → G3 → pilot. If G1 or G3 slips, the pilot does not launch on time; weeks 9–13 become hardening/re-baselining (Plan B), not a rushed launch.

---

## 2. Immediate next 7 days (19–26 December 2026)

Event: **20 December 2026**. Two jobs: land the event cleanly, then convert the V2 demo into a pilot-ready baseline.

| Date | Action | Output |
|---|---|---|
| **19 Dec (Day 0)** | Freeze V2 for the event; run offline suite, eval, secret scan; verify demo path/backups; note the **local** live URL (`http://127.0.0.1:8000`, `/ops`); no public deployment claimed. | Test log; demo script; backup recording. |
| **20 Dec** | **Hackathon event:** phone flow → guardrail red-team → Trust Council → Trust Operations Center. State synthetic limits; open with the problem, close with the pilot ask. | Event feedback; judge questions logged. |
| **21 Dec** | Retro; split feedback into "must fix before pilot" vs "nice to have"; update [KNOWN_ISSUES.md](KNOWN_ISSUES.md). | Prioritised backlog. |
| **22 Dec** | **Held-out evaluation** on a new generator seed; disaggregate errors; fairness script; fix in-sample biller caveat; add CI (pytest + security). | Held-out report; CI green. |
| **23 Dec** | Vendor RFQs (Indic STT/TTS: Bhashini, Sarvam or equivalent); provider residency/DPA questionnaire; DPIA scoping note to counsel. | Quotes; data-flow draft. |
| **24–26 Dec** | PSP/compliance intros; confirm PM, fraud/risk analyst, design/engineering help; protocol v0; budget release; **G0 review**; freeze v2.1; update README/TEST_REPORT. | Named owners; G0 sign-off. |

**One-command check:**

```powershell
cd Kavach
$env:KAVACH_OFFLINE = "1"
.\.venv\Scripts\python.exe -m pytest -q          # 189 passed, 1 skipped (19 Dec 2026)
python eval/run_eval.py --once                    # synthetic V1 evaluation
python app.py                                     # http://127.0.0.1:8000 and /ops
```

**Done on 26 Dec means:** an offline-runnable demo; held-out evaluation started; no unverified claim presented as fact; a named pilot owner; RFQs out; G0 recorded.

---

## 3. Owners (roles, not yet filled)

| Role | Who today | Accountable for | Time |
|---|---|---|---|
| **Founder / AI engineer** | Hitansh Gopani | Product, model/planner, Trust Council, engineering, evaluation; pilot lead until a PM is named | Full-time |
| **Pilot PM** | **To fill** | Scope, PSP/Paytm coordination, timeline, budget, go/kill recommendation | Full-time for pilot |
| **Fraud / risk lead** | **To fill** | Labelling SOP, blind adjudication, ops workflow, fraud readout, fairness review | Full-time for pilot |
| **Compliance / legal** | **To fill** (part-time counsel) | DPIA, consent/notice, DPAs, RBI/NPCI questions, incident/reporting, go-live gates | Part-time |
| **Design + second engineer + data analyst** | **To fill** (contract/fractional) | Consent copy in 3 languages, UX/elderly testing; RBAC/SSO, retention, notification, observability; pre-registration, power, dashboards, readout | Weeks 3–13 |
| **PSP bank partner** | **To secure** | Sign-off, data-sharing, compliance review, pilot oversight | Gate owner |

**Single-founder risk is real.** G1 requires at least a PM and a fraud/risk lead engaged. If hiring slips, **the pilot date moves** — not the gates.

---

## 4. Week-by-week plan

| Week | Dates | Workstream | Deliverables | Lead |
|---|---|---|---|---|
| **0–1** | 19–26 Dec | Event + freeze | V2 demo; held-out eval started; CI; RFQs; protocol v0; PSP intros; **G0** | Founder |
| **2** | 28 Dec–3 Jan | Evidence | Held-out + fairness results; speech vendor selected; DPIA v1; PSP meetings; consent copy; data-sharing term sheet | Founder, compliance, fraud/risk |
| **3** | 4–10 Jan | Hardening | RBAC/auth + actor identity; retention/erasure design; case export with redaction; India-resident provider plan; 30 interviews; Marathi go/no-go; alert-channel vendor | Engineering, design, compliance |
| **4** | 11–17 Jan | Foundation gate | RBAC rollout; case export; incident runbook + kill switch; DPIA signed; consent copy tested; labelling SOP; shadow plan; **G1** | All |
| **5** | 18–24 Jan | Integration + shadow | Feature-flag integration; shadow scoring; threshold calibration (~95% pass); dashboards; ops training; load test | Founder, engineering, fraud/risk |
| **6** | 25–31 Jan | Shadow + QA | Shadow analysis; ASR benchmark; fairness review; security review; UAT; real notification test; pre-registration draft; **G2** | Founder, fraud/risk, compliance |
| **7** | 1–7 Feb | Dry run | Full 2-day dry run; ops rota; incident drill; consent journey; protocol signed; label pipeline; fixes | PM, fraud/risk, compliance |
| **8** | 8–14 Feb | Go-live gate | Final security/DPIA/PSP sign-off; kill switch tested; training complete; **G3**; launch readiness | PM + compliance |
| **9** | 15–21 Feb | **Soft launch** | 5% of treatment (~2.5k users); daily review of every hold/block; incident log; first base-rate read | PM, fraud/risk, founder |
| **10** | 22–28 Feb | Ramp | 50% of treatment; base-rate/power check; ops fixes; weekly fairness report | PM, fraud/risk |
| **11** | 1–7 Mar | Full cohort | Full 50k treatment; steady-state ops; adaptation review begins | All |
| **12** | 8–14 Mar | Interim safety | Interim safety review (pilot week 4); continue/pause recommendation | Independent reviewer + PM |
| **13** | 15–21 Mar | 90-day exit | Steady state; learnings; extension decision; **Plan B** if G3 slipped: hardening/re-baselining | PM + founder |

**Pilot continues past Day 90:** enrolment ends at pilot day 45 (~end March); final read at pilot day 75 (~late April). The 90-day goal is a **live pilot under its pre-registered protocol with all gates evidenced** — not a final result.

---

## 5. Dependencies, budget and risks

**Hard dependencies:** PSP written sign-off; DPIA/counsel; data-sharing agreement with Paytm; India-resident LLM/speech providers and DPAs; real notification channel + trusted-contact consent/cooling; RBAC/SSO; fraud-label access; 30 interviews; 2–3 hires; feature flag and kill switch. **If any is missing at G3, do not launch.**

**Budget (₹15–20 lakh, ESTIMATE; [CASE_STUDY.md](CASE_STUDY.md) §12):** integration/cloud ₹4–5L; speech + LLM (~75k checks) ₹2–3L; research/field testing ₹4–5L; labelling/evaluation ₹3–4L; contingency ₹2–3L. Indicative spend: ~25% weeks 1–4 (evidence, compliance, design), ~40% weeks 5–8 (integration, shadow, dry run), ~35% weeks 9–13 (pilot ops, speech, contingency). Hiring and legal fees beyond part-time review are **not** fully covered; the plan assumes Paytm/Pi provides a PM and integration support.

**Risks to the date:** PSP/DPIA slips (Plan B: pilot-ready by day 90, not live); key hires slip; speech vendor lead time; India-residence/DPA turnaround; Marathi not ready (exclude Marathi speakers rather than delay); no real notification channel; single-founder bandwidth. Each is a **gate miss**, not a reason to lower a gate.

**Honest limits:** the schedule is aggressive for a solo founder with no compliance owner; the pilot needs a Paytm/PSP commitment that does not exist today; the budget is an estimate; and the plan cannot make the pilot succeed — only make the result trustworthy.

---

*Related: [PILOT_PLAYBOOK.md](PILOT_PLAYBOOK.md) · [ENTERPRISE_READINESS.md](ENTERPRISE_READINESS.md) §9 · [BUSINESS_BLUEPRINT.md](BUSINESS_BLUEPRINT.md) · [INVESTOR_ONE_PAGER.md](INVESTOR_ONE_PAGER.md) · [CASE_STUDY.md](CASE_STUDY.md) · [EXECUTION_ROADMAP.md](EXECUTION_ROADMAP.md)*
