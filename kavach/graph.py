"""Trust Graph: the payer-payee network behind every payment.

The risk model scores one payment in isolation.  Fraud is not isolated: a mule
account receives from dozens of unrelated payers, shares a handset with two
other accounts, forwards the money to a cash-out point, and that cash-out point
serves a second ring.  This module makes that network explicit, deterministic
and explainable.

Everything here is **synthetic** — a small, hand-built UPI graph designed to
match the demo payee directory (`kavach.risk.PAYEES`).  In production the same
interface would be fed by the PSP / NPCI payee graph: beneficiary links,
device fingerprints, complaint records and payment flows.

Public surface
--------------
    full_graph()                 -> dict  (GET /api/graph)
    neighbourhood(vpa)           -> dict  (GET /api/graph/neighbourhood)
    case_neighbourhood(case)     -> dict  (GET /api/graph/case/{case_id})
    network_summary(vpa)         -> dict  (compact block embedded in case trust)

Graph vocabulary
----------------
nodes: customer | payee | device | cohort
edges: payment (customer -> payee, payee -> payee cash-out) | shared_device

Rings are curated clusters, cross-checked against connected components of the
shared-device graph at import time so a stale ring definition cannot silently
drift from the network it claims to describe.
"""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Iterable

import networkx as nx

from .risk import PAYEES, PayeeProfile

VERSION = "1.0"
LAYOUT_SEED = 7
SYNTHETIC = True

# --------------------------------------------------------------------------- customers
# Six synthetic payers.  u_kamla is the demo user from the rest of Kavach.
CUSTOMERS: list[dict[str, Any]] = [
    {"id": "u_kamla", "label": "Kamla Devi", "sublabel": "67 · Nashik · demo user", "trusted_contact": "Rohit (son)"},
    {"id": "u_ramesh", "label": "Ramesh Iyer", "sublabel": "41 · Pune"},
    {"id": "u_sunita", "label": "Sunita Patil", "sublabel": "35 · Thane"},
    {"id": "u_arjun", "label": "Arjun Mehta", "sublabel": "26 · Mumbai"},
    {"id": "u_farida", "label": "Farida Shaikh", "sublabel": "52 · Aurangabad"},
    {"id": "u_devi", "label": "Devi Prasad", "sublabel": "44 · Nagpur"},
]

# --------------------------------------------------------------------------- payees
# Every payee in PAYEES gets a role; accounts that exist only as network
# evidence (shells, cash-out points) are part of the demo directory as well so
# the customer check can score them through the real pipeline.
PAYEE_ROLES: dict[str, dict[str, Any]] = {
    # Legitimate relationships
    "sharmakirana@ptys": {"role": "merchant", "ring": None, "note": "Neighbourhood kirana · 1,460 days old · verified merchant"},
    "rohit.sharma@oksbi": {"role": "relative", "ring": None, "note": "Son's account · paid 4× a month"},
    "msedcl.bill@ptybl": {"role": "biller", "ring": None, "note": "Electricity biller · high incoming volume is normal"},
    "landlord.patil@okhdfc": {"role": "landlord", "ring": None, "note": "Landlord · monthly rent"},
    "rohit.k.new@okhdfc": {"role": "new_account", "ring": None, "note": "New account · first transfer · cleared after check"},
    "anita.tuition@okicici": {"role": "small_business", "ring": None, "note": "Tuition classes · small regular inflow"},
    "mahila.bachat@okicici": {"role": "small_business", "ring": None, "note": "Community savings group · 300 days old"},
    "city.cab.payments@paytm": {"role": "merchant", "ring": None, "note": "Verified cab payments merchant"},
    # Ring 1 — digital-arrest / KYC cash-out
    "rbi.safe.acct9@okaxis": {"role": "mule_hub", "ring": "ring-1", "note": "Hub · 'Safe Custody Account' · 3 reports"},
    "kyc.update.help@ybl": {"role": "mule_hub", "ring": "ring-1", "note": "Hub · 'KYC Update Desk' · 6 reports"},
    "safe.custody.collect@okhdfc": {"role": "mule_shell", "ring": "ring-1", "note": "Collection account · shares a handset with the hub"},
    "verify.refund.desk@ybl": {"role": "mule_shell", "ring": "ring-1", "note": "Layer-2 account · receives from two hubs"},
    "cashout.kiranashop@okaxis": {"role": "cashout", "ring": "ring-1", "note": "Cash-out point · receives from collection accounts"},
    # Ring 2 — task-reward payouts
    "task.rewards77@ibl": {"role": "mule_hub", "ring": "ring-2", "note": "Hub · 'Daily Task Rewards' · 140 payers in 24h"},
    "lucky.task.payout@okaxis": {"role": "mule_shell", "ring": "ring-2", "note": "Payout wallet · shares a handset with the hub"},
    "reward.claim.hub@paytm": {"role": "mule_shell", "ring": "ring-2", "note": "Claim hub · 61 payers in 24h"},
    "quick.cash.point@ybl": {"role": "cashout", "ring": "ring-2", "note": "Cash-out point · serves ring 2 and ring 3"},
    # Ring 3 — marketplace impersonation
    "olx.buyer.army@paytm": {"role": "mule_hub", "ring": "ring-3", "note": "Hub · 'Army Officer Buyer' · 1 report"},
    "army.buyer.id@okhdfc": {"role": "mule_shell", "ring": "ring-3", "note": "Unreported shell · found only through a shared handset"},
}

# --------------------------------------------------------------------------- devices
DEVICES: list[dict[str, Any]] = [
    {"id": "dev-d8841", "label": "D-8841", "sublabel": "Redmi 12 · Nashik", "owners": ["rbi.safe.acct9@okaxis", "safe.custody.collect@okhdfc"]},
    {"id": "dev-d9177", "label": "D-9177", "sublabel": "Realme C55 · Nashik", "owners": ["safe.custody.collect@okhdfc", "verify.refund.desk@ybl", "cashout.kiranashop@okaxis"]},
    {"id": "dev-d9021", "label": "D-9021", "sublabel": "Vivo Y27 · Pune", "owners": ["kyc.update.help@ybl", "verify.refund.desk@ybl"]},
    {"id": "dev-d7760", "label": "D-7760", "sublabel": "Redmi Note 13 · Thane", "owners": ["task.rewards77@ibl", "lucky.task.payout@okaxis"]},
    {"id": "dev-d7761", "label": "D-7761", "sublabel": "Poco M6 · Thane", "owners": ["lucky.task.payout@okaxis", "reward.claim.hub@paytm", "quick.cash.point@ybl"]},
    {"id": "dev-d6630", "label": "D-6630", "sublabel": "Samsung M14 · Mumbai", "owners": ["olx.buyer.army@paytm", "army.buyer.id@okhdfc"]},
]

# --------------------------------------------------------------------------- cohorts
# Aggregated, unnamed payers.  A cohort -> payee edge carries the count of
# distinct payers seen in the last 24h (the mule pattern made visible).
COHORTS: list[dict[str, Any]] = [
    {"id": "cohort-ring-1", "label": "Unrelated payers", "sublabel": "ring 1 · last 24h", "ring": "ring-1"},
    {"id": "cohort-ring-2", "label": "Unrelated payers", "sublabel": "ring 2 · last 24h", "ring": "ring-2"},
    {"id": "cohort-ring-3", "label": "Unrelated payers", "sublabel": "ring 3 · last 24h", "ring": "ring-3"},
    {"id": "cohort-merchants", "label": "Verified merchant payers", "sublabel": "legitimate · last 24h", "ring": None},
]

COHORT_EDGES: list[dict[str, Any]] = [
    {"source": "cohort-ring-1", "target": "rbi.safe.acct9@okaxis", "count": 31, "amount": 184000},
    {"source": "cohort-ring-1", "target": "kyc.update.help@ybl", "count": 57, "amount": 391000},
    {"source": "cohort-ring-1", "target": "safe.custody.collect@okhdfc", "count": 22, "amount": 96000},
    {"source": "cohort-ring-1", "target": "verify.refund.desk@ybl", "count": 19, "amount": 74000},
    {"source": "cohort-ring-2", "target": "task.rewards77@ibl", "count": 140, "amount": 210000},
    {"source": "cohort-ring-2", "target": "lucky.task.payout@okaxis", "count": 48, "amount": 96000},
    {"source": "cohort-ring-2", "target": "reward.claim.hub@paytm", "count": 61, "amount": 122000},
    {"source": "cohort-ring-3", "target": "olx.buyer.army@paytm", "count": 12, "amount": 51000},
    {"source": "cohort-ring-3", "target": "army.buyer.id@okhdfc", "count": 9, "amount": 38000},
    {"source": "cohort-merchants", "target": "sharmakirana@ptys", "count": 38, "amount": 41000},
    {"source": "cohort-merchants", "target": "msedcl.bill@ptybl", "count": 900, "amount": 4200000},
    {"source": "cohort-merchants", "target": "city.cab.payments@paytm", "count": 90, "amount": 88000},
    {"source": "cohort-merchants", "target": "mahila.bachat@okicici", "count": 12, "amount": 18000},
]

# --------------------------------------------------------------------------- named payments
# (source, target, amount, count, note, tone)
CUSTOMER_PAYMENTS: list[dict[str, Any]] = [
    {"source": "u_kamla", "target": "sharmakirana@ptys", "amount": 480, "count": 3, "note": "groceries", "tone": "legit"},
    {"source": "u_kamla", "target": "msedcl.bill@ptybl", "amount": 1240, "count": 2, "note": "electricity bill", "tone": "legit"},
    {"source": "u_kamla", "target": "rohit.sharma@oksbi", "amount": 20000, "count": 4, "note": "monthly support", "tone": "legit"},
    {"source": "u_kamla", "target": "rohit.k.new@okhdfc", "amount": 15000, "count": 1, "note": "son's new account", "tone": "warn"},
    {"source": "u_kamla", "target": "rbi.safe.acct9@okaxis", "amount": 48000, "count": 1, "note": "'CBI officer' verification", "tone": "risk"},
    {"source": "u_ramesh", "target": "landlord.patil@okhdfc", "amount": 12000, "count": 1, "note": "rent", "tone": "legit"},
    {"source": "u_ramesh", "target": "rbi.safe.acct9@okaxis", "amount": 22000, "count": 1, "note": "'courier' clearance", "tone": "risk"},
    {"source": "u_sunita", "target": "anita.tuition@okicici", "amount": 2500, "count": 1, "note": "tuition fee", "tone": "legit"},
    {"source": "u_sunita", "target": "rbi.safe.acct9@okaxis", "amount": 15000, "count": 1, "note": "police verification", "tone": "risk"},
    {"source": "u_sunita", "target": "lucky.task.payout@okaxis", "amount": 5000, "count": 1, "note": "task deposit", "tone": "risk"},
    {"source": "u_farida", "target": "mahila.bachat@okicici", "amount": 2000, "count": 2, "note": "savings", "tone": "legit"},
    {"source": "u_farida", "target": "kyc.update.help@ybl", "amount": 9999, "count": 1, "note": "KYC refund", "tone": "risk"},
    {"source": "u_arjun", "target": "task.rewards77@ibl", "amount": 8000, "count": 4, "note": "task rewards", "tone": "risk"},
    {"source": "u_arjun", "target": "reward.claim.hub@paytm", "amount": 3500, "count": 1, "note": "reward claim fee", "tone": "risk"},
    {"source": "u_devi", "target": "city.cab.payments@paytm", "amount": 620, "count": 3, "note": "cab fares", "tone": "legit"},
    {"source": "u_devi", "target": "olx.buyer.army@paytm", "amount": 18500, "count": 1, "note": "advance for bike", "tone": "risk"},
]

# Money moving between accounts: hub -> shell (layering) and shell -> cash-out.
PAYEE_TRANSFERS: list[dict[str, Any]] = [
    {"source": "rbi.safe.acct9@okaxis", "target": "cashout.kiranashop@okaxis", "amount": 145000, "count": 6, "note": "cash-out", "tone": "mule"},
    {"source": "safe.custody.collect@okhdfc", "target": "cashout.kiranashop@okaxis", "amount": 88000, "count": 4, "note": "cash-out", "tone": "mule"},
    {"source": "safe.custody.collect@okhdfc", "target": "verify.refund.desk@ybl", "amount": 42000, "count": 2, "note": "layering", "tone": "mule"},
    {"source": "kyc.update.help@ybl", "target": "verify.refund.desk@ybl", "amount": 120000, "count": 5, "note": "layering", "tone": "mule"},
    {"source": "verify.refund.desk@ybl", "target": "quick.cash.point@ybl", "amount": 61000, "count": 3, "note": "cash-out", "tone": "mule"},
    {"source": "task.rewards77@ibl", "target": "lucky.task.payout@okaxis", "amount": 74000, "count": 9, "note": "payout", "tone": "mule"},
    {"source": "reward.claim.hub@paytm", "target": "quick.cash.point@ybl", "amount": 52000, "count": 4, "note": "cash-out", "tone": "mule"},
    {"source": "olx.buyer.army@paytm", "target": "army.buyer.id@okhdfc", "amount": 38000, "count": 3, "note": "layering", "tone": "mule"},
    {"source": "army.buyer.id@okhdfc", "target": "quick.cash.point@ybl", "amount": 21000, "count": 2, "note": "cash-out", "tone": "mule"},
]

# --------------------------------------------------------------------------- rings
RINGS: list[dict[str, Any]] = [
    {
        "id": "ring-1",
        "name": "Digital-arrest & KYC cash-out ring",
        "typology": "digital_arrest",
        "typology_label": "Digital arrest / authority impersonation",
        "anchor_vpa": "rbi.safe.acct9@okaxis",
        "members": ["rbi.safe.acct9@okaxis", "kyc.update.help@ybl", "safe.custody.collect@okhdfc", "verify.refund.desk@ybl", "cashout.kiranashop@okaxis"],
        "summary": "Two 'officer' hubs share handsets with three collection accounts and a cash-out point.",
        "evidence": [
            "Handset D-8841 is used by Safe Custody Account and Custody Collection A/C.",
            "Handset D-9177 is used by three accounts: Custody Collection, Verification Refund Desk and the cash-out point.",
            "14 fraud reports across the five accounts; 129 unrelated payers in 24 hours.",
        ],
    },
    {
        "id": "ring-2",
        "name": "Task-reward payout ring",
        "typology": "task_reward",
        "typology_label": "Task / reward scam",
        "anchor_vpa": "task.rewards77@ibl",
        "members": ["task.rewards77@ibl", "lucky.task.payout@okaxis", "reward.claim.hub@paytm", "quick.cash.point@ybl"],
        "summary": "A task-reward hub splits payouts across two wallets into one cash-out point.",
        "evidence": [
            "Handset D-7760 is used by Daily Task Rewards and Task Payout Wallet.",
            "Handset D-7761 is used by Payout Wallet, Reward Claim Hub and Quick Cash Point.",
            "249 unrelated payers in 24 hours; 8 fraud reports.",
        ],
    },
    {
        "id": "ring-3",
        "name": "Marketplace 'Army buyer' ring",
        "typology": "impersonation",
        "typology_label": "Marketplace / impersonation",
        "anchor_vpa": "olx.buyer.army@paytm",
        "members": ["olx.buyer.army@paytm", "army.buyer.id@okhdfc"],
        "summary": "A fake 'Army officer buyer' hub and an unreported shell share a handset — the shell shows up only in the graph.",
        "evidence": [
            "Handset D-6630 is used by Army Officer Buyer and Army Buyer ID Verify.",
            "Army Buyer ID Verify has zero reports — it is surfaced only by the shared-device link.",
            "It forwards to Quick Cash Point, which also serves ring 2.",
        ],
    },
]

# --------------------------------------------------------------------------- helpers
def _now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


def _node_id(kind: str, key: str) -> str:
    return kind + ":" + key


def _trust_level(p: PayeeProfile) -> str:
    if p.fraud_reports > 0:
        return "high_risk"
    if p.paid_before and p.age_days >= 90 and p.distinct_payers_24h < 10:
        return "trusted"
    if p.paid_before and p.age_days >= 30:
        return "established"
    if p.age_days < 30 or not p.paid_before:
        return "new"
    return "unknown"


def _trust_score(p: PayeeProfile) -> int:
    if p.fraud_reports > 0:
        return max(0, 20 - min(p.fraud_reports, 5) * 3)
    if p.paid_before and p.age_days >= 90 and p.distinct_payers_24h < 10:
        return 88 if p.verified_merchant else 78
    if p.paid_before and p.age_days >= 30:
        return 68
    if p.age_days < 30 or not p.paid_before:
        return 34 if p.age_days < 30 else 42
    return 48


def _mule_score(p: PayeeProfile) -> float:
    """Same transparent formula as kavach.trust.graph_intel (kept local to avoid a cycle)."""
    raw = 0.0
    if not p.verified_merchant:
        raw += min(p.distinct_payers_24h, 120) / 120.0 * 0.45
    if p.age_days < 30:
        raw += (1.0 - p.age_days / 30.0) * 0.25
    if p.fraud_reports:
        raw += min(p.fraud_reports, 5) / 5.0 * 0.30
    return round(max(0.0, min(1.0, raw)), 2)


def _ring_of(vpa: str) -> str | None:
    return (PAYEE_ROLES.get(vpa) or {}).get("ring")


def _profile(vpa: str) -> PayeeProfile:
    return PAYEES[vpa]


# --------------------------------------------------------------------------- graph build
def _build() -> nx.DiGraph:
    G = nx.DiGraph()

    for c in CUSTOMERS:
        G.add_node(_node_id("customer", c["id"]), kind="customer", label=c["label"], sublabel=c["sublabel"])

    for vpa, p in PAYEES.items():
        role = PAYEE_ROLES.get(vpa) or {}
        G.add_node(
            _node_id("payee", vpa), kind="payee", label=p.name, sublabel=vpa, vpa=vpa,
            role=role.get("role", "unknown"), ring=_ring_of(vpa),
            trust_level=_trust_level(p), trust_score=_trust_score(p),
            mule_score=_mule_score(p), age_days=p.age_days, payers_24h=p.distinct_payers_24h,
            fraud_reports=p.fraud_reports, verified_merchant=p.verified_merchant,
            paid_before=p.paid_before, reported=p.fraud_reports > 0,
        )

    for d in DEVICES:
        G.add_node(_node_id("device", d["id"]), kind="device", label=d["label"], sublabel=d["sublabel"],
                   owners=list(d["owners"]))
        for vpa in d["owners"]:
            G.add_edge(_node_id("payee", vpa), _node_id("device", d["id"]), kind="shared_device",
                       tone="mule", count=1, amount=0.0)

    for c in COHORTS:
        G.add_node(_node_id("cohort", c["id"]), kind="cohort", label=c["label"], sublabel=c["sublabel"], ring=c.get("ring"))

    for e in COHORT_EDGES:
        tone = "legit" if e["source"] == "cohort-merchants" else "risk"
        G.add_edge(_node_id("cohort", e["source"]), _node_id("payee", e["target"]), kind="payment",
                   tone=tone, count=int(e["count"]), amount=float(e["amount"]), note="aggregated payers")

    for e in CUSTOMER_PAYMENTS:
        G.add_edge(_node_id("customer", e["source"]), _node_id("payee", e["target"]), kind="payment",
                   tone=e["tone"], count=int(e["count"]), amount=float(e["amount"]), note=e.get("note", ""))

    for e in PAYEE_TRANSFERS:
        G.add_edge(_node_id("payee", e["source"]), _node_id("payee", e["target"]), kind="payment",
                   tone=e.get("tone", "mule"), count=int(e["count"]), amount=float(e["amount"]),
                   note=e.get("note", ""), subtype="cashout" if e.get("note") == "cash-out" else "layering")

    return G


GRAPH: nx.DiGraph = _build()


def _payee_projection(G: nx.DiGraph | None = None) -> nx.Graph:
    """Payee-to-payee graph: an edge means two accounts share a handset."""
    G = G or GRAPH
    PG = nx.Graph()
    for vpa in PAYEES:
        PG.add_node(vpa)
    for d in DEVICES:
        owners = d["owners"]
        for i in range(len(owners)):
            for j in range(i + 1, len(owners)):
                if PG.has_edge(owners[i], owners[j]):
                    PG[owners[i]][owners[j]]["devices"].append(d["id"])
                else:
                    PG.add_edge(owners[i], owners[j], devices=[d["id"]])
    return PG


PROJECTION: nx.Graph = _payee_projection()


def _components() -> list[dict[str, Any]]:
    out = []
    for comp in nx.connected_components(PROJECTION):
        if len(comp) < 2:
            continue
        reported = [v for v in comp if _profile(v).fraud_reports > 0]
        out.append({
            "members": sorted(comp),
            "reported": sorted(reported),
            "risk": round(max(_mule_score(_profile(v)) for v in comp), 2),
        })
    out.sort(key=lambda c: (-len(c["members"]), -c["risk"], c["members"][0]))
    return out


COMPONENTS: list[dict[str, Any]] = _components()


def _ring_meta(ring: dict[str, Any]) -> dict[str, Any]:
    members = list(ring["members"])
    profiles = [_profile(v) for v in members]
    # A cash-out point's own payer count is not "unrelated payers pushed to the ring".
    payers = sum(p.distinct_payers_24h for v, p in zip(members, profiles) if (PAYEE_ROLES.get(v) or {}).get("role") != "cashout")
    reports = sum(p.fraud_reports for p in profiles)
    incoming = sum(
        float(d.get("amount", 0.0))
        for _, t, d in GRAPH.in_edges(_node_id("payee", ring["anchor_vpa"]), data=True)
    )
    member_nodes = {_node_id("payee", v) for v in members}
    # Money moving between rings was already counted when a victim first paid it in.
    ring_nodes = {_node_id("payee", v) for r in RINGS for v in r["members"]}
    value_at_risk = 0.0
    for u, v, d in GRAPH.in_edges(data=True):
        if d.get("kind") != "payment":
            continue
        if v in member_nodes and u not in ring_nodes:
            value_at_risk += float(d.get("amount", 0.0))
    # Ring risk blends the strongest member's mule score with the share of
    # reported accounts and a floor for a validated shared-handset cluster.
    max_mule = max(_mule_score(p) for p in profiles)
    reported_ratio = sum(1 for p in profiles if p.fraud_reports > 0) / max(1, len(profiles))
    risk = round(min(0.99, 0.35 + 0.65 * max_mule + 0.10 * reported_ratio), 2)
    anchor = _profile(ring["anchor_vpa"])
    return {
        "id": ring["id"],
        "name": ring["name"],
        "typology": ring["typology"],
        "typology_label": ring["typology_label"],
        "risk": risk,
        "risk_label": "Critical" if risk >= 0.8 else "High" if risk >= 0.5 else "Elevated",
        "member_ids": [_node_id("payee", v) for v in members],
        "member_vpas": members,
        "anchor_id": _node_id("payee", ring["anchor_vpa"]),
        "anchor_label": anchor.name,
        "accounts": len(members),
        "reported_accounts": sum(1 for p in profiles if p.fraud_reports > 0),
        "payers_24h": payers,
        "fraud_reports": reports,
        "value_at_risk": round(value_at_risk, 2),
        "anchor_inflow_24h": round(incoming, 2),
        "summary": ring["summary"],
        "evidence": list(ring["evidence"]),
    }


def _evidence_paths(vpa: str) -> list[dict[str, Any]]:
    """Shortest shared-device path from a payee to the nearest reported account."""
    if vpa not in PROJECTION:
        return []
    me = _profile(vpa)
    if me.fraud_reports > 0:
        return []
    lengths = nx.single_source_shortest_path_length(PROJECTION, vpa)
    reported = [v for v, d in lengths.items() if d > 0 and _profile(v).fraud_reports > 0]
    if not reported:
        return []
    reported.sort(key=lambda v: (lengths[v], -_profile(v).fraud_reports, v))
    out: list[dict[str, Any]] = []
    for target in reported[:2]:
        path = nx.shortest_path(PROJECTION, vpa, target)
        # Expand the payee path into the bipartite payee -> device -> payee walk.
        nodes: list[str] = []
        edges: list[dict[str, Any]] = []
        for i, a in enumerate(path):
            nodes.append(_node_id("payee", a))
            if i + 1 < len(path):
                b = path[i + 1]
                devices = PROJECTION[a][b]["devices"]
                dev = devices[0]
                nodes.append(_node_id("device", dev))
                edges.append({"source": _node_id("payee", a), "target": _node_id("device", dev), "type": "shared_device", "label": "shared handset " + dev.upper()})
                edges.append({"source": _node_id("device", dev), "target": _node_id("payee", b), "type": "shared_device", "label": "shared handset " + dev.upper()})
        target_name = _profile(target).name
        out.append({
            "from": vpa,
            "to": target,
            "to_label": target_name,
            "hops": len(path) - 1,
            "via": sorted({e["label"] for e in edges}),
            "nodes": nodes,
            "edges": edges,
            "label": f"{len(path) - 1} hop(s) to {target_name} via " + ", ".join(sorted({e['label'] for e in edges})),
        })
    return out


def _payee_view(vpa: str) -> dict[str, Any]:
    """Public node shape for one payee (also used for neighbourhood focus)."""
    p = _profile(vpa)
    role = PAYEE_ROLES.get(vpa) or {}
    node_id = _node_id("payee", vpa)
    amount_in = sum(float(d.get("amount", 0.0)) for _, _, d in GRAPH.in_edges(node_id, data=True) if d.get("kind") == "payment")
    amount_out = sum(float(d.get("amount", 0.0)) for _, _, d in GRAPH.out_edges(node_id, data=True) if d.get("kind") == "payment")
    ring = _ring_of(vpa)
    return {
        "id": node_id,
        "type": "payee",
        "label": p.name,
        "sublabel": vpa,
        "vpa": vpa,
        "role": role.get("role", "unknown"),
        "role_note": role.get("note", ""),
        "trust_level": _trust_level(p),
        "trust_score": _trust_score(p),
        "mule_score": _mule_score(p),
        "age_days": p.age_days,
        "payers_24h": p.distinct_payers_24h,
        "fraud_reports": p.fraud_reports,
        "verified_merchant": p.verified_merchant,
        "paid_before": p.paid_before,
        "reported": p.fraud_reports > 0,
        "ring_id": ring,
        "ring_ids": [r["id"] for r in RINGS if vpa in r["members"]],
        "amount_in_24h": round(amount_in, 2),
        "amount_out_24h": round(amount_out, 2),
        "degree": int(GRAPH.degree(node_id)),
    }


def _nodes() -> list[dict[str, Any]]:
    """Deterministic node list: customers, payees, devices, cohorts."""
    out: list[dict[str, Any]] = []
    for c in CUSTOMERS:
        n = GRAPH.nodes[_node_id("customer", c["id"])]
        nid = _node_id("customer", c["id"])
        paid = sum(float(d.get("amount", 0.0)) for _, _, d in GRAPH.out_edges(nid, data=True) if d.get("kind") == "payment")
        out.append({
            "id": nid, "type": "customer", "label": n["label"], "sublabel": n["sublabel"],
            "role": "payer" if any(d.get("kind") == "payment" and d.get("tone") == "risk" for _, _, d in GRAPH.out_edges(nid, data=True)) else "customer",
            "reported": False, "ring_id": None, "ring_ids": [],
            "amount_out_24h": round(paid, 2), "degree": int(GRAPH.degree(nid)),
        })
    for vpa in PAYEES:
        out.append(_payee_view(vpa))
    for d in DEVICES:
        nid = _node_id("device", d["id"])
        out.append({
            "id": nid, "type": "device", "label": d["label"], "sublabel": d["sublabel"],
            "role": "device", "reported": False, "ring_id": _ring_of(d["owners"][0]) if d["owners"] else None,
            "ring_ids": sorted({r["id"] for r in RINGS if set(d["owners"]) & set(r["members"])}),
            "owners": d["owners"], "degree": int(GRAPH.degree(nid)),
        })
    for c in COHORTS:
        nid = _node_id("cohort", c["id"])
        inbound = sum(float(d2.get("amount", 0.0)) for _, _, d2 in GRAPH.out_edges(nid, data=True) if d2.get("kind") == "payment")
        out.append({
            "id": nid, "type": "cohort", "label": c["label"], "sublabel": c["sublabel"],
            "role": "cohort", "reported": False, "ring_id": c.get("ring"), "ring_ids": [c["ring"]] if c.get("ring") else [],
            "amount_out_24h": round(inbound, 2), "degree": int(GRAPH.degree(nid)),
        })
    return out


def _edges() -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    for i, (u, v, d) in enumerate(GRAPH.edges(data=True)):
        kind = d.get("kind")
        src_kind = GRAPH.nodes[u]["kind"]
        dst_kind = GRAPH.nodes[v]["kind"]
        amount = float(d.get("amount") or 0.0)
        count = int(d.get("count") or 1)
        if kind == "shared_device":
            label = "shared handset"
        elif src_kind == "cohort":
            label = f"{count} payers · ₹{amount:,.0f}"
        elif dst_kind == "payee" and src_kind == "payee":
            label = f"₹{amount:,.0f} · {d.get('note', 'transfer')}"
        else:
            label = f"₹{amount:,.0f} · {d.get('note', 'payment')}"
        out.append({
            "id": f"e{i:03d}",
            "source": u,
            "target": v,
            "type": kind,
            "subtype": d.get("subtype"),
            "label": label,
            "amount": round(amount, 2) if amount else None,
            "count": count,
            "weight": round(min(1.0, (amount / 150000.0) ** 0.5 if amount else 0.25), 3),
            "tone": d.get("tone") or ("mule" if kind == "shared_device" else "legit"),
            "note": d.get("note", ""),
        })
    return out


def _insights(rings: list[dict[str, Any]]) -> list[dict[str, Any]]:
    biggest = max(rings, key=lambda r: r["value_at_risk"]) if rings else None
    unreported = 0
    for r in RINGS:
        for v in r["members"]:
            if _profile(v).fraud_reports == 0 and _ring_of(v):
                unreported += 1
    shared = []
    for v, role in PAYEE_ROLES.items():
        if role.get("role") == "cashout":
            rs = [r["id"] for r in RINGS if v in r["members"]]
            if len(rs) > 1:
                shared.append((v, rs))
    out: list[dict[str, Any]] = []
    if biggest:
        out.append({
            "tone": "risk",
            "title": "Largest ring: " + biggest["name"],
            "text": f"{biggest['accounts']} accounts, {biggest['payers_24h']} unrelated payers in 24h, ₹{biggest['value_at_risk']:,.0f} in incoming flow, {biggest['reported_accounts']} reported.",
        })
    out.append({
        "tone": "warn",
        "title": "Shared handsets are the tell",
        "text": f"{len(DEVICES)} handsets link {sum(len(d['owners']) for d in DEVICES) - len(DEVICES)} account relationships across {len(RINGS)} rings — including {unreported} accounts that have never been reported.",
    })
    if shared:
        v, rs = shared[0]
        out.append({
            "tone": "info",
            "title": "One cash-out point serves two rings",
            "text": f"{_profile(v).name} ({v}) receives from {', '.join(rs)} — taking it down breaks both rings at once.",
        })
    out.append({
        "tone": "ok",
        "title": "High volume is not fraud by itself",
        "text": "MSEDCL Electricity has 900 payers in 24h and is clean; a verified merchant's crowd looks nothing like a mule's crowd once the network is drawn.",
    })
    return out


# --------------------------------------------------------------------------- public API
def full_graph() -> dict[str, Any]:
    rings = [_ring_meta(r) for r in RINGS]
    nodes = _nodes()
    edges = _edges()
    payees = [n for n in nodes if n["type"] == "payee"]
    stats = {
        "nodes": len(nodes),
        "edges": len(edges),
        "payees": len(payees),
        "customers": sum(1 for n in nodes if n["type"] == "customer"),
        "devices": sum(1 for n in nodes if n["type"] == "device"),
        "cohorts": sum(1 for n in nodes if n["type"] == "cohort"),
        "rings": len(rings),
        "reported_payees": sum(1 for n in payees if n["reported"]),
        "unreported_in_rings": sum(1 for n in payees if n["role"] in ("mule_hub", "mule_shell", "cashout") and not n["reported"]),
        "value_at_risk": round(sum(r["value_at_risk"] for r in rings), 2),
        "value_flow_24h": round(sum(float(n.get("amount_out_24h") or 0) for n in nodes if n["type"] == "cohort"), 2),
    }
    return {
        "version": VERSION,
        "synthetic": SYNTHETIC,
        "generated_at": _now(),
        "layout_seed": LAYOUT_SEED,
        "stats": stats,
        "nodes": nodes,
        "edges": edges,
        "rings": rings,
        "insights": _insights(rings),
    }


def _node_map() -> dict[str, dict[str, Any]]:
    return {n["id"]: n for n in _nodes()}


def _edge_map() -> list[dict[str, Any]]:
    return _edges()


def _neighbourhood_for_vpa(vpa: str, *, hops: int = 1) -> dict[str, Any]:
    """Focused subgraph: the payee, its ring, devices, counterparts and paths."""
    if vpa not in PAYEES:
        return {}
    node_id = _node_id("payee", vpa)
    rings = [_ring_meta(r) for r in RINGS]
    ring = next((r for r in rings if node_id in r["member_ids"]), None)
    nodes_all = _node_map()
    edges_all = _edge_map()

    keep: set[str] = {node_id}
    if ring:
        keep.update(ring["member_ids"])
    # direct neighbours of the focus and of every ring member
    for nid in list(keep):
        for e in edges_all:
            if e["source"] == nid or e["target"] == nid:
                other = e["target"] if e["source"] == nid else e["source"]
                kind = nodes_all.get(other, {}).get("type")
                # include devices, counterpart customers and cohorts; skip unrelated payees unless ring member
                if kind in ("device", "customer", "cohort") or other in keep:
                    keep.add(other)
    if ring:
        for mid in ring["member_ids"]:
            for e in edges_all:
                if e["source"] == mid or e["target"] == mid:
                    other = e["target"] if e["source"] == mid else e["source"]
                    kind = nodes_all.get(other, {}).get("type")
                    if kind == "device":
                        keep.add(other)
    # Money leaving the ring: include the payee it is forwarded to (e.g. a shared
    # cash-out point) but do not expand that payee's other neighbours.
    for nid in list(keep):
        if nodes_all.get(nid, {}).get("type") != "payee":
            continue
        for e in edges_all:
            if e["source"] == nid and e["type"] == "payment" and nodes_all.get(e["target"], {}).get("type") == "payee":
                keep.add(e["target"])

    node_list = [nodes_all[n] for n in nodes_all if n in keep]
    edge_ids = set()
    edge_list = []
    for e in edges_all:
        if e["source"] in keep and e["target"] in keep:
            edge_list.append(e)
            edge_ids.add(e["id"])
    # Highlight edges on the evidence path(s)
    paths = _evidence_paths(vpa)
    path_edge_ids: set[str] = set()
    path_node_ids: set[str] = {node_id}
    for p in paths:
        path_node_ids.update(p["nodes"])
        for pe in p["edges"]:
            for e in edge_list:
                if e["type"] == "shared_device" and e["source"] == pe["source"] and e["target"] == pe["target"]:
                    path_edge_ids.add(e["id"])

    p = _profile(vpa)
    evidence = list(ring["evidence"]) if ring else []
    if p.fraud_reports:
        evidence.insert(0, f"{p.fraud_reports} prior fraud report(s) on this account.")
    if p.distinct_payers_24h >= 10:
        evidence.insert(0, f"{p.distinct_payers_24h} unrelated payers in the last 24 hours.")
    if p.age_days < 30:
        evidence.insert(0, f"Account is only {p.age_days} day(s) old.")
    for path in paths:
        evidence.append(f"{path['label']}.")
    if ring:
        narrative = f"{p.name} sits in the “{ring['name']}”: {ring['accounts']} accounts, {ring['reported_accounts']} reported, ₹{ring['value_at_risk']:,.0f} of incoming flow in 24h."
    elif p.fraud_reports:
        narrative = f"{p.name} has {p.fraud_reports} fraud reports but no confirmed shared-handset link to another reported account."
    else:
        narrative = f"{p.name} has no shared-handset link to a reported account. Volume alone is not a reason to flag it."

    return {
        "focus_id": node_id,
        "focus_vpa": vpa,
        "focus": nodes_all.get(node_id),
        "ring": ring,
        "rings": rings,
        "nodes": node_list,
        "edges": edge_list,
        "path_edge_ids": sorted(path_edge_ids),
        "path_node_ids": sorted(path_node_ids),
        "paths": paths,
        "evidence": evidence,
        "narrative": narrative,
        "neighbours": int(GRAPH.degree(node_id)),
        "components": [c for c in COMPONENTS if vpa in c["members"]],
    }


def neighbourhood(vpa: str) -> dict[str, Any]:
    return _neighbourhood_for_vpa(vpa)


def case_neighbourhood(case: dict[str, Any]) -> dict[str, Any]:
    """Neighbourhood for the payee of a stored case (GET /api/graph/case/{case_id})."""
    vpa = str(case.get("payee_vpa") or "")
    data = _neighbourhood_for_vpa(vpa)
    if not data:
        # Unknown payees (outside the demo directory) still get a minimal graph
        # so the Trust Graph never breaks on a fresh payment.
        p = PAYEES.get(vpa)
        data = {
            "focus_id": _node_id("payee", vpa), "focus_vpa": vpa,
            "focus": {"id": _node_id("payee", vpa), "type": "payee", "label": case.get("payee_name") or vpa,
                      "sublabel": vpa, "vpa": vpa, "role": "unknown", "reported": False, "ring_id": None, "ring_ids": []},
            "ring": None, "rings": [_ring_meta(r) for r in RINGS],
            "nodes": [], "edges": [], "path_edge_ids": [], "path_node_ids": [], "paths": [], "evidence": [],
            "narrative": f"{case.get('payee_name') or vpa} is not part of the synthetic demo graph. In production this payee's own link neighbourhood would be shown.",
            "neighbours": 0, "components": [],
        }
    data["case_id"] = case.get("case_id")
    data["case"] = {
        "case_id": case.get("case_id"),
        "status": case.get("status"),
        "amount": case.get("amount"),
        "payee_vpa": case.get("payee_vpa"),
        "payee_name": case.get("payee_name"),
        "risk_score": (case.get("risk") or {}).get("score", case.get("risk_score")),
    }
    return data


def network_summary(vpa: str) -> dict[str, Any]:
    """Compact network block embedded in trust.graph (additive, small)."""
    data = _neighbourhood_for_vpa(vpa)
    if not data:
        return {}
    ring = data.get("ring")
    paths = data.get("paths") or []
    return {
        "ring_id": ring["id"] if ring else None,
        "ring_name": ring["name"] if ring else None,
        "ring_risk": ring["risk"] if ring else None,
        "ring_accounts": ring["accounts"] if ring else 0,
        "shared_devices": _device_ids_for(vpa),
        "linked_accounts": _linked_accounts(vpa),
        "hops_to_reported": paths[0]["hops"] if paths else (0 if _profile(vpa).fraud_reports else None),
        "evidence_path": paths[0]["label"] if paths else None,
        "evidence": data.get("evidence") or [],
    }


def _device_ids_for(vpa: str) -> list[str]:
    return sorted(d["id"] for d in DEVICES if vpa in d["owners"])


def _linked_accounts(vpa: str) -> list[str]:
    if vpa not in PROJECTION:
        return []
    return sorted({n for n in PROJECTION.neighbors(vpa)})


def ensure_payees_registered() -> None:
    """Back-compat no-op: graph payees now live in kavach.risk.PAYEES directly."""
    return None


# Cross-check rings against the computed shared-device components at import so
# a ring can never claim a link the graph does not actually contain.
def _validate() -> None:
    for ring in RINGS:
        members = set(ring["members"])
        comps = [set(c["members"]) for c in COMPONENTS]
        if not any(members <= comp for comp in comps):
            raise RuntimeError("ring " + ring["id"] + " is not a subset of one shared-device component")
        if ring["anchor_vpa"] not in PAYEES:
            raise RuntimeError("ring " + ring["id"] + " anchor missing from PAYEES")


_validate()
