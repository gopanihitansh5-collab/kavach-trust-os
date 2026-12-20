# Trust Graph — the network behind every payment

**Kavach's fourth layer: the fraud network, made visible and explainable.**

A single payment can look reasonable in isolation. The network it belongs to
usually cannot: mule accounts receive from dozens of unrelated payers, share a
handset with two other accounts, forward the money to a cash-out point, and that
cash-out point serves a second ring. The **Trust Graph** is the synthetic UPI
network Kavach reasons over, exposed as a JSON API and an interactive
`/graph` explorer.

> **Synthetic data only.** Every person, VPA, handset, payment and ring in this
> document is fabricated for the hackathon demo. No real Paytm, NPCI or user data.

---

## 1. What the graph contains

| Entity | Count | Meaning |
|---|---|---|
| Customers | 6 | Named payers; `u_kamla` is the demo user from the rest of Kavach |
| Payees | 19 | 10 original demo payees + 9 network accounts (shells, cash-out points, extra verified merchants) |
| Handsets (devices) | 6 | Device fingerprints shared by accounts — the strongest ring signal |
| Payer cohorts | 4 | Aggregated, unnamed payers in the last 24h (so 129 victims do not need 129 nodes) |
| Rings | 3 | Validated clusters derived from shared-handset links |
| Edges | 52 | `payment` (customer → payee, payee → payee layering/cash-out) and `shared_device` (payee → device) |

**The three rings**

| Ring | Typology | Accounts | Reported | Payers / 24h | Value at risk | Risk |
|---|---|---|---|---|---|---|
| ring-1 · Digital-arrest & KYC cash-out | digital arrest / authority impersonation | 5 | 5 | 129 | ₹8,39,999 | Critical 92% |
| ring-2 · Task-reward payout | task / reward scam | 4 | 4 | 249 | ₹5,26,500 | Critical 99% |
| ring-3 · Marketplace "Army buyer" | marketplace / impersonation | 2 | 1 | 21 | ₹1,07,500 | High 56% |

Two structural facts the page makes obvious, and that a per-transaction model
cannot express:

1. **An unreported shell is caught by the network.** `army.buyer.id@okhdfc` has
   **zero fraud reports**; it is surfaced only because it shares handset
   `D-6630` with the reported `olx.buyer.army@paytm` hub (1 hop).
2. **One cash-out point serves two rings.** `quick.cash.point@ybl` receives
   forwarded money from ring 2 (`reward.claim.hub@paytm`) and ring 3
   (`army.buyer.id@okhdfc`). Taking it down breaks both rings at once.

And the control case: `msedcl.bill@ptybl` has **900 payers in 24h** and is
clean. Volume alone is not fraud — a verified merchant's crowd looks nothing
like a mule's crowd once the network is drawn.

## 2. How it is computed (`kavach/graph.py`)

Everything is deterministic, offline and stdlib + `networkx` only.

- **Graph** — a `networkx.DiGraph` built from constants in `kavach/graph.py`;
  rebuilt at import. No randomness: layout is deterministic in the UI via
  `layout_seed`.
- **Shared-handset projection** — a payee-to-payee graph where an edge means "two
  accounts appear on the same handset". Used for ring validation and evidence paths.
- **Rings** — curated clusters cross-checked at import (`_validate()`): every ring
  must be a subset of one connected component of the shared-handset projection,
  and its anchor must exist in the payee directory. A stale ring definition fails
  loudly at import instead of drifting.
- **Ring risk** — `min(0.99, 0.35 + 0.65 × max(member mule score) + 0.10 × reported ratio)`
  → Critical ≥ 0.80, High ≥ 0.50, else Elevated.
- **Ring value at risk** — sum of incoming payments to ring members from
  *outside* the ring (internal layering is excluded so the number is not
  double-counted). Ring payer counts exclude the cash-out point's own volume.
- **Evidence paths** — shortest shared-handset path from a payee to the nearest
  reported account (`networkx.shortest_path`), expanded into a bipartite
  `payee → handset → payee` walk so the UI can light it up.
- **Mule score** — the same transparent formula as `kavach.trust.graph_intel`
  (payer diversity, account age, prior reports; verified merchants are not
  penalised for volume).
- **Trust enrichment** — `graph_intel()` now also returns a compact `network`
  block (`ring_id`, `shared_devices`, `linked_accounts`, `hops_to_reported`,
  `evidence_path`, `evidence`) inside `trust.graph`, additive to the existing
  contract.

All nine network payees live in `kavach.risk.PAYEES`, so any of them can be
pasted into the customer check and scored by the **real** risk model, Trust
Council, policy and audit — the graph is not a separate simulation.

## 3. API contract (v2, additive)

Base URL = same origin as the UI. All routes are `GET`, JSON, deterministic,
offline. Existing v1/v2 routes are unchanged.

### `GET /api/graph`

Full network. Shape:

```jsonc
{
  "version": "1.0", "synthetic": true, "generated_at": "2026-12-19T18:33:00Z",
  "layout_seed": 7,
  "stats": { "nodes": 35, "edges": 52, "payees": 19, "customers": 6, "devices": 6,
             "cohorts": 4, "rings": 3, "reported_payees": 10, "unreported_in_rings": 1,
             "value_at_risk": 1391999.0, "value_flow_24h": 5609000.0 },
  "nodes": [ { "id": "payee:rbi.safe.acct9@okaxis", "type": "payee|customer|device|cohort",
               "label": "Safe Custody Account", "sublabel": "rbi.safe.acct9@okaxis",
               "vpa": "…", "role": "mule_hub", "role_note": "…",
               "trust_level": "high_risk", "trust_score": 11, "mule_score": 0.53,
               "age_days": 2, "payers_24h": 31, "fraud_reports": 3,
               "verified_merchant": false, "paid_before": false, "reported": true,
               "ring_id": "ring-1", "ring_ids": ["ring-1"],
               "amount_in_24h": 269000.0, "amount_out_24h": 145000.0, "degree": 6 } ],
  "edges": [ { "id": "e000", "source": "customer:u_kamla", "target": "payee:sharmakirana@ptys",
               "type": "payment|shared_device", "subtype": "cashout|layering|null",
               "label": "₹480 · groceries", "amount": 480.0, "count": 3,
               "weight": 0.057, "tone": "legit|warn|risk|mule", "note": "groceries" } ],
  "rings": [ { "id": "ring-1", "name": "…", "typology": "digital_arrest", "typology_label": "…",
               "risk": 0.92, "risk_label": "Critical", "member_ids": ["payee:…"],
               "member_vpas": ["…"], "anchor_id": "payee:…", "anchor_label": "…",
               "accounts": 5, "reported_accounts": 5, "payers_24h": 129,
               "fraud_reports": 14, "value_at_risk": 839999.0, "anchor_inflow_24h": 269000.0,
               "summary": "…", "evidence": ["…"] } ],
  "insights": [ { "tone": "risk|warn|info|ok", "title": "…", "text": "…" } ]
}
```

Node id convention: `<type>:<key>` (`payee:<vpa>`, `customer:<user_id>`,
`device:<device_id>`, `cohort:<cohort_id>`).

### `GET /api/graph/neighbourhood?vpa=<vpa>`

Focused subgraph around one payee: the payee's ring (if any), its handsets,
victim customers, payer cohorts, the next payee money is forwarded to, plus

- `focus_id`, `focus_vpa`, `focus` (node), `ring`, `rings`, `nodes`, `edges`
- `path_edge_ids` / `path_node_ids` — evidence path highlight sets
- `paths[]` — `{from, to, to_label, hops, via[], nodes[], edges[], label}`
- `evidence[]` — plain-language bullets (age, payer diversity, reports, handset links, hops)
- `narrative` — one paragraph
- `neighbours`, `components`
- **404** if the VPA is not in the demo graph.

### `GET /api/graph/case/{case_id}`

Same payload as `neighbourhood` for the case's payee, plus `case_id` and a
compact `case` object (`case_id`, `status`, `amount`, `payee_vpa`,
`payee_name`, `risk_score`). Unknown case → **404**; a case whose payee is
outside the demo directory returns a safe empty view (never breaks).

### Trust payload addition

`POST /api/payments/assess`, `GET /api/cases/{id}` etc. now include:

```jsonc
"trust": { "beneficiary": {…}, "graph": { "mule_score": 0.53, "signals": ["…"],
  "network": { "ring_id": "ring-1", "ring_name": "Digital-arrest & KYC cash-out ring",
               "ring_risk": 0.92, "ring_accounts": 5,
               "shared_devices": ["dev-d8841"], "linked_accounts": ["safe.custody.collect@okhdfc"],
               "hops_to_reported": 0, "evidence_path": null, "evidence": ["…"] } } }
```

`hops_to_reported` is `0` for an account that is itself reported, `null` when no
shared-handset path exists.

`GET /api/health` → `features.trust_graph: true`.

## 4. The `/graph` page

`web-next/app/graph/page.js` + `web-next/components/TrustNetwork.js` — a custom
Canvas 2D force-directed explorer (no graph library, no npm dependency).

- Dark indigo stage (control-room map) against the paper UI; rings render as
  glowing convex hulls with labels; payment edges carry animated money particles.
- Click any node → paper inspector: mule score, trust score, age, payer
  diversity, reports, "why the network flags it", connections, actions.
- Ring cards → "Inspect ring" highlights the cluster and eases the camera to it.
- Search, filters (All · Rings · Reported · Legit), zoom/pan/fit, Esc, and
  "Replay money flow".
- `?case=<case_id>` dims everything outside the case neighbourhood, highlights
  the evidence path, and shows the case banner + "Open in Trust Operations →".
- Deterministic layout (`layout_seed`) so screenshots and demos are repeatable;
  honours `prefers-reduced-motion`; labels are collision-managed (priority order:
  selected → hovered → search match → reported → handset → mule hub → payee → cohort).
- Restyled to the **Stitch Trust OS design pack** (Midnight Navy rail, warm-white
  workspace, teal/amber/red semantics, Inter + Spline Sans Mono): the pack's
  "Beneficiary Intelligence Graph" screen is this page. See
  [docs/STITCH_TRUST_OS_PACK.md](STITCH_TRUST_OS_PACK.md).
- Browser E2E: `node scripts/e2e_graph_smoke.mjs` (6/6) — renders a painted
  canvas, opens a ring file, searches a payee and checks the graph stays centred,
  cycles the filters, opens case mode, asserts zero console errors and no overflow.
  Screenshots: `docs/screenshots/v2-next-graph.png`, `v2-next-graph-case.png`.
- Demo video: `demo/kavach-trust-graph-demo.mp4` (recorded by
  `demo/record_trust_graph.mjs` through a real Chrome CDP screencast).

Design contract: `docs/TRUST_GRAPH_UI_SPEC.md`. API samples:
`docs/trust_graph_sample.json`, `docs/trust_graph_case_sample.json`.

## 5. Tests

`tests/test_graph.py` — 16 tests:

- payload shape, unique ids, edge endpoints exist, deterministic ordering
- rings derived from the shared-handset network, risk floor, unreported shell
- ring payer counts exclude the cash-out point
- insights grounded (largest ring, shared handsets)
- neighbourhood for a ring hub (members, handsets, victims, cross-ring cash-out)
- evidence path to a reported account (1 hop via `D-6630`), path highlight sets
- legit payee → no ring, no path; unknown VPA → 404
- `/api/graph/case/{id}` for a real digital-arrest case, a legit payment, an
  unknown case (404) and an unknown VPA (safe empty view)
- trust enrichment (`network` block) for risky and legit payees
- a ring shell (`safe.custody.collect@okhdfc`) pasted into the real customer
  check scores as risk and resolves to ring-1

Run: `KAVACH_OFFLINE=1 .venv/bin/python -m pytest -q tests/test_graph.py`
(full suite: 189 passed, 1 skipped).

## 6. Limits (stated plainly)

- The network is **synthetic and hand-built** (35 nodes) to demonstrate the
  interface and the reasoning. It is not a model of real UPI traffic.
- In production the same JSON contract would be fed by the PSP / NPCI payee
  graph: beneficiary links, device fingerprints, complaint records and payment
  flows — at which point the analysis needs real graph storage (Neo4j / Postgres
  recursive CTEs) and community detection (Louvain/Leiden) instead of curated
  rings on 35 nodes.
- Rings are curated and validated against components; they are not discovered
  by an algorithm yet. `networkx` community detection is the next step.
- Handsets are the only link signal here (no shared IP, PAN, address or phone
  number).
