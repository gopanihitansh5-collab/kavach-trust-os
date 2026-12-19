# Hackathon-day checklist — Kavach Trust OS (Paytm Build for India AI Hackathon, 20 Dec 2026)

## Links to have open

- **Live app (Vercel):** https://kavach-trust-os.vercel.app — `/`, `/customer`, `/judge`, `/graph`
- **Live API health:** https://kavach-trust-api.vercel.app/api/health (live NVIDIA NIM → fallback chain)
- **Private working repo:** https://github.com/gopanihitansh5-collab/kavach-trust-os (this repo, `main`)
- **Public repo (Hitansh's):** https://github.com/gopanihitansh5-collab/kavach
- **Demo video:** `demo/kavach-trust-graph-demo.mp4` (2:20, 1440×900; poster `demo/poster.png`)
- **Local stack (fallback, no internet):** `./.venv/bin/python start.py` (API :8000 + Next :3000), or `KAVACH_OFFLINE=1 ./.venv/bin/python app.py` + static UI at :8000/?mock=1

## 3-minute live demo flow (fallback to the video if wifi is bad)

1. **Open `/graph`** — "Every payment is a node. Fraud lives in the edges."
   Point at the three ring hulls and the one unreported account pill.
2. **Click "Inspect ring" on ring 1** — "5 accounts, 129 unrelated payers in 24h, ₹8.4L at risk, all linked by two shared handsets."
3. **Search "Safe Custody" → Enter** — inspector: mule score 53%, trust 11/100, age 2 days, 3 reports, "why the network flags it".
4. **Click "Replay money flow"** — "129 payers → 2 hubs → 3 collection accounts → 1 cash-out point."
5. **Type `army.buyer.id@okhdfc` in the search** — "*zero* fraud reports; caught only because it shares handset D-6630 with a reported hub." Then select `quick.cash.point@ybl` — "serves ring 2 **and** ring 3."
6. **Open `/` Trust Operations** — seed (if needed) → open the blocked digital-arrest case → scroll to **Beneficiary trust → Network evidence** → click **Open in Trust Graph →** (lands on `/graph?case=…` with evidence path highlighted).
7. **Open `/judge`** — click the live verification buttons (health, seed, audit, ops, red-team G1).
8. Close: "Kavach doesn't slow down every payment. It asks the one question that matters — and reads the network behind it."

## Numbers to quote (and their honest caveats)

- 35 entities · 52 links · 6 shared handsets · 3 rings · ₹14.7L value at risk · 1 unreported shell (**synthetic demo network**, `kavach/graph.py`).
- 12-feature logistic regression, AUC 0.923 on synthetic holdout; 94.5% of payments pass untouched (synthetic).
- 300-scenario eval: 150/150 scams stopped, 150/150 genuine released, 0 false blocks (in-sample, synthetic).
- 189 tests + 1 skipped; Next E2E 7/7; Trust Graph E2E 6/6; audit chain valid.
- ₹805 cr reported UPI fraud losses FY26-to-Nov (see `docs/CASE_STUDY.md` + `docs/FACT_CHECK.md`) — say "reported", cite the doc.
- Never claim field accuracy, no real Paytm/NPCI data, no money moves — say "synthetic data" once.

## Likely judge questions (short answers)

- **Why is this AI and not rules?** Explainable risk model + adaptive EVSI question planner + LLM signal extraction & phrasing + deterministic guardrail + Trust Council; the LLM never decides.
- **What is new vs. typical fraud dashboards?** The Trust Graph: shared-handset ring detection, evidence paths to reported accounts, the unreported shell, cross-ring cash-out — and it's wired into case files and the customer check.
- **Regulatory fit?** RBI Apr-2026 1-hour-hold discussion paper → risk-based alternative; DPDP minimisation; hash-chained evidence; 60-min hold with cancel; trusted-contact alert.
- **False positives?** 0.5% FPR at the voice-check threshold on synthetic data; pilot kill metric = <20% fraud reduction or >3% abandonment.
- **What's mock?** Synthetic graph/payees; trusted-contact alert delivery; Vercel case store is ephemeral (`/tmp`).

## Submission-day items (need a human)

- [ ] Flip `kavach-trust-os` public **or** push `main` to the public `kavach` repo — whichever the form expects (repo is private now by request).
- [ ] Upload `demo/kavach-trust-graph-demo.mp4` (or link the live URL) in the submission form.
- [ ] Confirm team/hackathon rules on using the Vercel deployment (public URL, live provider keys are server-side env vars, not in the repo).
- [ ] If a public deployment URL is required, keep both Vercel projects (they are already live; re-deploy with `npx vercel deploy --prod` from repo root and from `web-next/`).
- [ ] Optional: post on X/TG tagging @Paytm / event handles — needs Raj's go-ahead per message.

## Re-run verification (5 commands)

```bash
cd ~/hermes-work/kavach-src
KAVACH_OFFLINE=1 ./.venv/bin/python -m pytest -q            # 189 passed, 1 skipped
./.venv/bin/python scripts/security_check.py                 # 15/15
KAVACH_CHROME_PATH=$HOME/.hermes/tools/chromium-1254/chrome-linux64/chrome \
  node scripts/e2e_graph_smoke.mjs                           # 6/6 (servers on :3000/:8000)
node scripts/e2e_next_smoke.mjs                              # 7/7
curl -s https://kavach-trust-os.vercel.app/api/health | head -c 120   # live deployment
```
