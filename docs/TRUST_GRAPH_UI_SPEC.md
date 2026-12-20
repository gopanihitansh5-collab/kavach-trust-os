# Kavach Trust Graph — /graph page UI spec

Status: build now. Owner: frontend subagent. Backend contract is LIVE and tested.

## 0. What you are building

A new Next.js page at `/graph` for Kavach (repo root: `/home/ubuntu/hermes-work/kavach-src`):

**"Trust Graph" — the fraud network behind every UPI payment.**

The rest of the product scores one payment at a time. This page shows the
network the rest of the product cannot show: payers, payees, shared handsets,
aggregated "unrelated payer" cohorts, money flowing through mule hubs to
cash-out points, and 3 fraud rings highlighted as clusters. It must look like a
premium intelligence product (think Palantir Foundry / Graphistry), not a demo.

The backend is done and running (JSON samples on disk, see §2). Do NOT modify
any Python file. Do NOT add npm dependencies. React 19 + Next 16.5.3, plain
Canvas 2D + CSS only (no d3, no vis, no force-graph packages).

## 1. Files you own (create / edit only these)

- CREATE `web-next/app/graph/page.js`
- CREATE `web-next/app/graph/graph.css`
- CREATE `web-next/components/TrustNetwork.js` (main client component; you may split into 2-3 files under `web-next/components/graph/` if useful)
- EDIT `web-next/components/AppNav.js` — add one link `{ href: '/graph', label: 'Trust Graph' }`
  after 'Customer check' and before 'Judge & proof'. Nothing else.

Do NOT touch: `web-next/components/TrustGraph.js` (existing mini SVG in customer console),
`web-next/app/customer/*`, `web-next/app/page.js`, `kavach/*`, tests, README, docs.

## 2. API contract (live)

Next proxies `/api/*` to FastAPI (`127.0.0.1:8000`). Use plain `fetch` with an
AbortController, `cache: 'no-store'`.

### GET /api/graph
Full sample: `docs/trust_graph_sample.json` (read it first!). Shape:

```
{
  "version": "1.0", "synthetic": true, "generated_at": "2026-12-19T18:33:00Z",
  "layout_seed": 7,
  "stats": { "nodes": 35, "edges": 52, "payees": 19, "customers": 6, "devices": 6,
             "cohorts": 4, "rings": 3, "reported_payees": 10, "unreported_in_rings": 1,
             "value_at_risk": 1391999.0, "value_flow_24h": 5609000.0 },
  "nodes": [ {
      "id": "payee:rbi.safe.acct9@okaxis",     // prefix = type
      "type": "payee",                        // customer | payee | device | cohort
      "label": "Safe Custody Account",
      "sublabel": "rbi.safe.acct9@okaxis",
      "vpa": "rbi.safe.acct9@okaxis",         // payees/customers only
      "role": "mule_hub",                     // payee: merchant|relative|biller|landlord|new_account|
                                              //   small_business|mule_hub|mule_shell|cashout|unknown
                                              // customer: payer|customer; device: device; cohort: cohort
      "role_note": "Hub · 'Safe Custody Account' · 3 reports",   // payee only
      "trust_level": "high_risk",             // trusted|established|new|unknown|high_risk (payee)
      "trust_score": 11,                      // 0-100
      "mule_score": 0.53,                     // 0-1
      "age_days": 2, "payers_24h": 31, "fraud_reports": 3,
      "verified_merchant": false, "paid_before": false,
      "reported": true,
      "ring_id": "ring-1", "ring_ids": ["ring-1"],
      "amount_in_24h": 269000.0, "amount_out_24h": 145000.0,   // payees; customers have amount_out_24h; cohorts amount_out_24h
      "degree": 6,
      "owners": ["vpa1","vpa2"]               // device nodes only
  } ],
  "edges": [ {
      "id": "e014",
      "source": "customer:u_kamla", "target": "payee:rbi.safe.acct9@okaxis",
      "type": "payment",                      // payment | shared_device
      "subtype": null,                        // "cashout" | "layering" | null   (payee -> payee flows)
      "label": "₹48,000 · 'CBI officer' verification",
      "amount": 48000.0, "count": 1, "weight": 0.566,   // weight 0..1 for thickness
      "tone": "risk",                         // legit | warn | risk | mule
      "note": "..." } ],
  "rings": [ {
      "id": "ring-1", "name": "Digital-arrest & KYC cash-out ring",
      "typology": "digital_arrest", "typology_label": "Digital arrest / authority impersonation",
      "risk": 0.92, "risk_label": "Critical",          // Critical >= .8, High >= .5, else Elevated
      "member_ids": ["payee:..."], "member_vpas": ["..."],
      "anchor_id": "payee:rbi.safe.acct9@okaxis", "anchor_label": "Safe Custody Account",
      "accounts": 5, "reported_accounts": 5, "payers_24h": 129, "fraud_reports": 14,
      "value_at_risk": 839999.0, "anchor_inflow_24h": 269000.0,
      "summary": "...", "evidence": ["...", "...", "..."] } ],
  "insights": [ { "tone": "risk|warn|info|ok", "title": "...", "text": "..." } ]
}
```

### GET /api/graph/case/{case_id}
Sample: `docs/trust_graph_case_sample.json`. Same as `/api/graph/neighbourhood` plus `case_id` + `case` object:

```
{
  "case_id": "case_...",
  "focus_id": "payee:rbi.safe.acct9@okaxis", "focus_vpa": "rbi.safe.acct9@okaxis",
  "focus": { ...node... },
  "ring": { ...ring... } | null,
  "rings": [ ...all rings... ],
  "nodes": [ ...subset: ring members, their devices, victim customers, cohorts, next payee... ],
  "edges": [ ...subset... ],
  "path_edge_ids": ["e0xx"],                  // shared-device edges on the evidence path
  "path_node_ids": ["payee:...", "device:..."], // nodes on the evidence path (highlight these)
  "paths": [ { "from","to","to_label","hops","via":["shared handset d-6630"],
               "nodes":[...],"edges":[...],"label":"1 hop(s) to Army Officer Buyer via shared handset DEV-D6630" } ],
  "evidence": [ "Account is only 2 day(s) old.", "..." ],
  "narrative": "Safe Custody Account sits in the “Digital-arrest & KYC cash-out ring”: 5 accounts, 5 reported, ₹839,999 of incoming flow in 24h.",
  "neighbours": 6,
  "components": [...],
  "case": { "case_id","status","amount","payee_vpa","payee_name","risk_score" }
}
```

### Other endpoints already on the page's nav
`/api/cases/{case_id}` returns `{case:{...}}`. Not needed.

## 3. Page layout (desktop, >= 1180px)

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ [AppNav — dark bar, new link "Trust Graph" active]                          │
├──────────────────────────────────────────────────────────────────────────────┤
│ Eyebrow: TRUST GRAPH · SYNTHETIC DEMO NETWORK                                │
│ H1 (serif): Every payment is a node. Fraud lives in the edges.               │
│ Lede (1-2 lines): async sentence about rings, shared handsets, cohorts.     │
│ Stat pills row: 35 entities · 52 links · 3 rings · ₹13.9L value at risk ·    │
│                 10 reported payees · 1 unreported account found in the graph │
├───────────────────────────────────────────────┬──────────────────────────────┤
│                                               │  RIGHT INSPECTOR (paper)     │
│   GRAPH STAGE (dark indigo canvas card)       │  — default: "Network view"   │
│   ~62-68vh tall, rounded 18px, position rel    │    · 3 ring cards            │
│   - canvas fills stage (devicePixelRatio!)     │    · legend                  │
│   - top-left: search input (glass)             │    · "How to read this"      │
│   - top-right: zoom +, −, fit buttons          │  — node selected: node file  │
│   - bottom-left: legend chips (glass)          │  — ring selected: ring file  │
│   - bottom-right: "Replay money flow" button   │                              │
│   - filter chips above canvas or in header:    │                              │
│     All · Rings · Reported · Legit             │                              │
├───────────────────────────────────────────────┴──────────────────────────────┤
│ Footer strip inside page: 3 insight cards (from insights[]) + synthetic note │
└──────────────────────────────────────────────────────────────────────────────┘
```

Mobile (< 900px): canvas 52vh, inspector stacks under it. Page padding uses
`--page-pad`, max width `--page-max`, like OpsClient.

Use the existing design system tokens from `web-next/app/ops.css` (`--ink`,
`--paper`, `--surface`, `--gold`, `--gold-bright`, `--indigo*`, `--ok`, `--danger`,
`--serif`, `--sans`, `--mono`, `--r-md/lg/xl`, `--shadow-1/2`, `--ease`). Read the
first 120 lines of ops.css and skim `judge.css` for page-level conventions.
Reuse `.btn`, `.btn-gold`, `.btn-outline` if present in ops.css (grep them).

The **graph stage** is deliberately dark (like a control-room map): radial
gradient `#0a1830 → #122b52` with a faint dot grid (1px dots every 26px,
rgba(255,255,255,.05)) — CSS background, canvas transparent on top. Inspector
cards are paper/surface cards. This contrast is the signature look.

## 4. Canvas rendering — the important part

You are writing a small force-directed graph engine. Target 35 nodes / 52
edges: trivial for Canvas 2D at 60fps. Deterministic: seeded PRNG (mulberry32
with `layout_seed`, default 7) for initial positions so every load/screenshot is
identical. Run the simulation off-screen to settle (or run it live with alpha
decay over ~1.5s, which looks great on first paint — settle fast then stop).

### Layout
- Convert to force simulation: repulsion (Barnes-Hut is NOT needed at 35 nodes;
  O(n²) fine), spring attraction along edges (rest length by edge type), light
  gravity to centre, collision radius per node type.
- Edge rest lengths: customer→payee 95, cohort→payee 85, payee→payee (money
  flow) 90, payee→device 46, device→payee 46.
- Pin nothing; after ~400 ticks (alpha decay 0.98→0.02) positions are stable.
- Rings should naturally cluster because their members share device nodes.
- Keep the graph inside the canvas with padding 70px; on resize re-centre & scale.

### Nodes (draw order: cohorts → customers → payees → devices → labels)
- **payee**: circle, radius 9–22 by `payers_24h` (log scale) and `degree`; fill by trust:
  - high_risk / role mule_hub / mule_shell / cashout: warm red `#e0553a` family;
    fill `#3a1620` base with stroke `#ff6b4a` 2px + soft glow when reported.
  - new / unknown: marigold `#f4c369` stroke, dark fill.
  - trusted / established / legit: green `#2f8a72` stroke, dark fill.
  - Verified merchants get a small double-ring (outer thin ring) to read "verified".
  - `reported` nodes get a tiny red notch/flag; cashout nodes get a small ₹ glyph
    (draw text '₹' centered, 10px bold) to read as cash-out.
  - Label under node: short label (max ~18 chars, ellipsis) in 10px sans,
    rgba(255,253,247,.82); show labels for all payees/customers when zoom >= 0.8,
    or always for reported/hub nodes.
- **customer**: square-ish rounded rect (20×20, r=6), fill `#122b52` stroke
  `#f4c369` 1.5px, small 'P' or person dot; label below (e.g. "Kamla Devi").
- **device**: diamond (rotated square, r≈7), stroke `#ff9d7a`, fill
  `rgba(255,157,122,.18)`, label "D-8841" in 9px mono, subtle.
- **cohort**: small dotted-outline circle cluster — draw 3 small dots in a
  triangle inside a 22px dotted ring (dashed stroke, rgba(244,195,105,.35));
  label "×129 payers" style. They are background context — dimmer (opacity .75).

### Edges (draw before nodes)
- **payment, tone legit**: solid curve (quadratic bezier with slight perpendicular
  offset by hash of edge id so parallel edges don't overlap), stroke
  `rgba(244,195,105,.38)`, width 1 + weight*2.2. Arrowhead at target.
- **payment, tone risk/warn**: stroke `rgba(255,107,74,.55)` (warn: amber). Width
  by weight. Arrowhead.
- **payment subtype cashout/layering (payee→payee)**: dashed `[5,4]`, stroke
  `#ff7a59`, width 1.2 + weight*2.4, arrowhead. These are the money-trail edges.
- **cohort→payee**: thin dotted `[1.5,3.5]`, stroke color by tone
  (mule risk: rgba(255,107,74,.38); legit: rgba(47,138,114,.35)), width 1.1.
  Add a tiny count badge at 55% along the edge: `×31` (10px mono, color by tone,
  background rgba(10,24,48,.85) rounded pill).
- **shared_device** (payee→device): solid thin line `rgba(255,157,122,.6)`, width 1.1.
  Pairs (device↔payee) are drawn as two edges to one hub diamond; render normally.
- **Focus/selection states**: non-neighbour edges & nodes dim to opacity .16;
  selected node's edges stay full + glow. Path nodes (when in case mode) get a
  pulsing gold ring + the path edges get animated marching dashes.
- **Money-flow particles**: small bright dots (r≈1.6, `#ffe2a6`) travel along
  payment edges (source→target) with per-edge speed by tone (risk edges faster),
  only for edges with `amount >= 5000` or subtype cashout, capped ~30 particles.
  Pauses when `document.hidden`; disabled when `prefers-reduced-motion`.

### Rings (drawn under edges/nodes, inside the transform)
When `rings` are visible: for each ring draw a soft radial glow behind members
(use convex hull of member positions inflated by 28px, fill with
ring color at 0.10 alpha + blurred via ctx.filter = 'blur(14px)' if supported,
fallback: multiple low-alpha strokes), plus a dashed hull outline (alpha .35) and
a pill label near the hull centroid at its top: `RING 1 · CRITICAL` + short name
(11px bold, ring color). Ring colors: ring-1 `#ff6b4a`, ring-2 `#f4c369`, ring-3
`#b48cff`. Keep glows subtle so nodes stay readable.

### Camera
- transform `{x, y, k}`. Wheel zoom to cursor (k 0.4..3.2). Drag background pans.
  Click empty = clear selection. Double-click node = focus (zoom to 2-hop
  neighbourhood, k≈1.6) and select it.
- Zoom buttons +, −, ⌂ fit-all (fit: compute bounding box, ease camera over 350ms
  with requestAnimationFrame, respects reduced motion).
- Click node = select (and if ring member, show ring context in inspector).
- Hover: cursor pointer; draw a subtle halo; show a floating glass tooltip near
  cursor (name, role, one metric line). No tooltip on touch.
- Hit test in transformed coordinates; radius = drawn radius + 6.

### Replay money flow button
Bottom-right glass button "▶ Replay money flow". On click: reset selection, ease
camera to fit; animate particles with 3× speed and draw a travelling glow pulse
along cash-out paths for ~4s (ring-1: cohort→hubs→shells→cashout.kiranashop;
ring-2/3 to quick.cash.point). Simplest robust version: temporarily boost
particle spawn rate & speed + add a gold flash on the 3 cash-out nodes. A toast
line in the canvas footer: "Money moves from 118 unrelated payers → 2 hubs →
3 collection accounts → 1 cash-out point in under an hour (synthetic)."

## 5. Interactions / selection model

State: `data` (full graph), `view` (null | {type:'node', id} | {type:'ring', id}),
`mode` ('all' | 'rings' | 'reported' | 'legit'), `focusNodes` (Set | null — from
case mode), `query`.

- Filter chips (segmented control above canvas, left side):
  - **All** — everything.
  - **Rings** — only payees in rings + devices + cohorts + cashout edges; customers hidden.
  - **Reported** — only payees with `reported` or trust_level high_risk + their devices.
  - **Legit** — merchants/relative/biller/landlord/new_account/small_business + customers + cohort-merchants.
  When a filter hides the selected node, clear selection.
- Search: input filters/highlights nodes by label or vpa substring; Enter selects
  first match and centres it; show a small dropdown of up to 6 matches. (Accessible:
  label "Search network".)
- Selecting a **payee** → inspector node file (see §6); selecting its ring's
  "Inspect ring" → ring file + camera fit to ring members.
- Selecting **customer** → node file with payments list (edges out).
- Selecting **device** → node file: owners list, "Shared handset · links N accounts".
- Selecting **cohort** → node file: total payers + payees it pays, "aggregated, unnamed payers".
- A "Clear selection" / × button in the inspector.
- URL support: read `?case=<case_id>` on mount (window.location.search — do NOT
  use useSearchParams without Suspense). If present, fetch `/api/graph/case/{id}`
  instead of `/api/graph`, merge: keep full graph nodes/edges? No — call BOTH:
  full `/api/graph` for the global context, and `/api/graph/case/{id}` for the
  focus/ring/narrative/paths. Render the FULL graph but dim everything outside
  the case neighbourhood (`focusNodes` set from case nodes + path nodes), select
  the case payee, show the case banner in the inspector: case id, amount,
  status, risk, narrative, evidence list, paths, link "Open in Trust Operations →"
  (`/` — the ops console). In case mode, fit camera to the case nodes.
  If the graph page is opened with `?vpa=<vpa>` instead, centre/select that payee.
- Keyboard: `Esc` clears selection; `f` fits view; `+`/`-` zoom. Focus ring on
  canvas (tabIndex 0, aria-label).

## 6. Right inspector (paper card, 360–400px, sticky top 74px)

### Default (nothing selected)
1. "Network view" title + "35 entities · 52 links" meta.
2. **Rings detected** — 3 cards: name, typology label, risk label pill
   ("Critical 92%") coloured (Critical=danger, High=warn, Elevated=gold), meta
   row "5 accounts · 129 payers/24h · ₹8,39,999 at risk", summary text 2 lines,
   button "Inspect ring →".
3. **Legend** — node types (Customer, Payee: trusted/new/high risk, Shared handset,
   Payer cohort) and edge types (Payment, Cash-out/layering, Shared handset, Reported payee).
   Small canvas-drawn swatches or CSS shapes; keep it scannable, 2 columns.
4. **How to read this** — 3 bullets: "Circle size = distinct payers in 24h",
   "Dashed red edges = money moving between accounts / cash-out",
   "Diamonds = handset fingerprints shared by accounts".

### Payee node file
- Header: label (serif 20px), sublabel VPA (mono 12px), trust pill (High risk /
  New / Trusted / Established), role chip (e.g. "Mule hub" only for internal —
  show human labels: mule_hub→"Mule hub", mule_shell→"Collection account",
  cashout→"Cash-out point", merchant→"Verified merchant", relative→"Family",
  biller→"Biller", landlord→"Landlord", new_account→"New account",
  small_business→"Small business", unknown→"Unknown").
- 3 stat tiles: Mule score (pct), Trust score (x/100), Age (days) — red if red flags.
- Metric rows: "Payers in 24h" (payers_24h), "Fraud reports" (fraud_reports, red if >0),
  "Money in / out (24h)" (amount_in_24h / amount_out_24h, INR formatted),
  "Verified merchant" yes/no, "Paid before" yes/no.
- Ring block if ring_id: coloured left border card with ring name, risk label, summary,
  button "Inspect ring →".
- **Why the network flags it** — bullet list built from:
  - node.reported → "N prior fraud report(s)"
  - payers_24h >= 10 → "N unrelated payers in 24h (mule pattern)"
  - age_days < 30 → "Account only N days old"
  - shared devices from edges: "Shares handset D-8841 with <other owner names>"
  - incoming/outgoing cashout edges: "Forwards ₹X to <cashout name> (cash-out)"
- **Connections** — list of up to 8: direction arrow, other node label, edge label
  (money), click to select that node.
- Actions: `<Link href={'/customer?vpa=' + encodeURIComponent(vpa)}>` "Run a
  customer check on this payee →" (opening customer page with this VPA is a nice
  bonus; only add the link, do not modify customer page) and if case mode, "Open
  in Trust Operations →".

### Ring file
- Ring name (serif), typology label, risk pill, meta grid (accounts, reported,
  payers 24h, fraud reports, value at risk, anchor account).
- Summary paragraph, evidence bullets, member list (click → select payee),
  button "Fit ring" and "← Back to network".

### Customer node file
- name, sublabel, role "Payer", total paid out 24h (INR), list of out-edges
  (payee, amount, note, tone dot), warning line if any risk-tone edge ("1 risky
  payment in the last 24h").

### Device node file
- "Handset fingerprint", label D-8841, sublabel, owners list with trust pills,
  line "Linking N accounts through one handset is the strongest ring signal."

### Cohort node file
- "Aggregated payers", total count edges out (`count` sum), total amount,
  list of payees it pays with ×count; note: "Unnamed payers in the last 24h — shown
  as a crowd so the mule pattern is visible without 118 nodes."

## 7. Data loading / error states

- On mount: fetch `/api/graph` (and `/api/graph/case/{case}` if `?case=`).
- Loading: skeleton — stage shows centred "Loading the trust network…" with a
  faint animated pulse; inspector shows 3 skeleton cards (CSS shimmer ok).
- Error: stage shows a paper-glass card: "Can't reach the Kavach API." + retry
  button + hint "Is the FastAPI server on :8000 running?" (match lib/ops.js's
  api() error style if you like; do not import server-only stuff).
- Empty graph: message.
- When data arrives, start simulation; when camera eases, use rAF.

## 8. Performance + quality bar

- Canvas sized by ResizeObserver; devicePixelRatio clamped to 2.
- One rAF loop only while simulation is hot, camera is easing, particles are on,
  or hover changed — otherwise stop (idle = no rAF; restart on interaction).
  Particles can keep a low-rate loop; if simple, keep loop running only when
  `!document.hidden && !reducedMotion` — acceptable.
- No memory leaks: cleanup rAF, listeners, ResizeObserver on unmount.
- Must look right at 1440×900 AND 1280×720 AND mobile 390×844.
- Text contrast: node labels on dark must be >= 4.5:1 for primary labels.
- Do not use emoji as icons; use text/svg/CSS.
- No console errors or hydration warnings.

## 9. Build & verify (required before you finish)

```bash
cd /home/ubuntu/hermes-work/kavach-src/web-next
export PATH=/home/ubuntu/.hermes/tools/node-26.12.1-linux-x64/bin:$PATH
export NEXT_TELEMETRY_DISABLED=1
npm run build        # must exit 0 with no type/syntax errors
```
Then start it briefly to smoke-test (FastAPI is already running on 127.0.0.1:8000):
```bash
npx next start -p 3000 &   # wait for "Ready"
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:3000/graph   # expect 200
kill %1
```
Do not leave dev/prod servers running when you finish (kill anything you start).
Report: files changed, build result, smoke result, anything you could not do.

## 10. Acceptance checklist (the parent will verify visually)

- [ ] `/graph` renders the full network on a dark indigo stage with nodes/edges colour-coded per spec.
- [ ] 3 rings visible as glowing hulls with labels; ring cards in inspector.
- [ ] Clicking a payee opens the node file with mule score, trust, metrics, "why flagged", connections.
- [ ] Clicking a ring card highlights the ring and eases the camera to it.
- [ ] Search, filter chips, zoom/pan/fit, Esc, replay money flow all work.
- [ ] `?case=<id>` mode dims non-case nodes, shows narrative/evidence/paths + "Open in Trust Operations".
- [ ] AppNav shows "Trust Graph" and it is active on /graph.
- [ ] `npm run build` passes; page returns 200 via `next start`; no hydration warnings.
- [ ] Nothing outside your owned files changed (`git status`).
