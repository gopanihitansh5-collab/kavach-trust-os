# Kavach Trust OS — 3-minute demo script (Trust Graph cut)

_Hackathon: Paytm Build for India AI Hackathon, Mumbai, 20 December 2026._
_Format: screen capture, synthetic data only, no keys on screen._

**Recorded version:** `demo/kavach-trust-graph-demo.mp4` — 2:20, 1440×900, 30 fps
(scene list + seconds in `demo/recording.json`; recorder `demo/record_trust_graph.mjs`).
It follows the beats below but folds the customer/ops walkthrough into a single
case-file visit; use the table as the spoken-track / live-demo script.

**The one-line pitch.** Kavach checks the *why* of a UPI payment before the money
leaves — and the new **Trust Graph** shows the network a single transaction
cannot: one unreported mule shell caught through a shared handset, one cash-out
point that serves two rings, 129 unrelated payers pushed into a "safe custody"
account in 24 hours.

| # | Time | Scene | On screen |
|---|---|---|---|
| 1 | 0:00–0:12 | Title card | **Kavach · Trust OS** — "AI that checks the why before the money leaves." Synthetic demo. |
| 2 | 0:12–0:40 | The problem | "A CBI officer says she is under digital arrest. Her PIN is right. Her OTP is right. Her device is hers. Every check passes — because she is the one approving the payment." + ₹805 cr UPI fraud figure. |
| 3 | 0:40–1:00 | Customer check → block | `/customer`: pick "CBI officer on call", ₹48,000 → risk 93% → adaptive question ("Is someone telling you not to hang up?") → **Blocked** + trusted contact alert (Rohit). |
| 4 | 1:00–1:25 | Trust Operations | `/`: seeded portfolio, 6 KPI cards, case list; open the blocked case → Trust Council trace (Risk, Graph, Pattern, Conversation, Guardian, Case). |
| 5 | 1:25–2:05 | **Trust Graph** | `/graph`: full network; hover a hub; click **Inspect ring** on ring 1 → cluster glows; click `rbi.safe.acct9@okaxis` → inspector: mule score 53%, 31 payers/24h, 3 reports, "Shares handset D-8841 with Custody Collection A/C"; **Replay money flow** — cohort ×129 → 2 hubs → 3 collection accounts → cash-out point. |
| 6 | 2:05–2:25 | The network catches what reports miss | Click `army.buyer.id@okhdfc` (0 reports) → "1 hop to Army Officer Buyer via shared handset D-6630"; click `quick.cash.point@ybl` → serves ring 2 **and** ring 3. |
| 7 | 2:25–2:40 | Proof | `/judge`: five live checks (health, seed, audit chain valid, ops KPIs, red-team G1 blocked) → 189 tests, 3 rings, evidence paths. |
| 8 | 2:40–2:55 | Close | "Kavach doesn't slow down every payment. It asks the one question that matters — and reads the network behind it." Synthetic data only. |

## Recording checklist

- Reset the demo first: `POST /api/demo/reset` then `POST /api/demo/seed` (6 cases).
- Start: FastAPI `:8000`, Next.js `:3000` (production build preferred, no HMR).
- Clean state: `/graph` (no selection), then rehearse clicks so the camera is on the right node.
- Say "synthetic data" once on camera. No `.env`, no tokens, no terminal with keys.
- Offline fallback: `KAVACH_OFFLINE=1` — every scene still works (templates only).
