"""Held-out and adversarial evaluation: conversations the 300-scenario set never contained.

    python eval/holdout.py                 # both splits, writes eval/holdout_results.json
    python eval/holdout.py --split dev -v  # list individual failures (dev split only)

Why it exists
-------------
eval/run_eval.py measures the generator the rules were tuned on, so its 100% is in-sample.
This file asks a harder question: new wording, coached victims who deny everything, Hinglish,
Devanagari and Marathi, and scam payees whose account looks old and clean.

Two splits, one rule
--------------------
* ``dev``      failures may be read and fixed.
* ``heldout``  only aggregates are printed; individual failures are never listed, so nobody
               tunes on them by accident.

Differences from run_eval: answers are keyed by the question the planner actually asked, and a
payment whose prior is under the voice-check threshold is released with no conversation, exactly
as the API does. Misses caused by the risk score alone are therefore counted as misses.

Limits: synthetic, and written by the same author as the product. Rows sharing a conversation are
correlated, so ``conversations`` is the honest sample size, not ``n``. This is not field accuracy.
"""
from __future__ import annotations

import argparse
import asyncio
import json
import math
import os
import random
import sys
import tempfile
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))
if "kavach.config" not in sys.modules:  # under pytest, conftest has already pinned the environment
    os.environ["KAVACH_OFFLINE"] = "1"
    os.environ["KAVACH_AUDIT_DB"] = str(Path(tempfile.mkdtemp(prefix="kavach_holdout_")) / "audit.db")

from kavach import risk  # noqa: E402
from kavach.agent import CheckAgent  # noqa: E402
from kavach.config import settings  # noqa: E402

RESULTS_PATH = Path(__file__).resolve().parent / "holdout_results.json"
SEED = 77120

# (split, id, label, lang, kind, {topic: answer}); "*" answers any topic not listed.
C = tuple[str, str, str, str, str, dict[str, str]]
CONVERSATIONS: list[C] = [
    # ------------------------------------------------------------------ dev: scams
    ("dev", "d_s1", "scam", "en", "open", {
        "on_call": "Yes he is still on the line", "authority": "He said he is an inspector from Delhi",
        "payee": "No, I have never met them", "secrecy": "He told me not to discuss it with my son",
        "history": "No, first time", "*": "He said it must be done today"}),
    ("dev", "d_s2", "scam", "en", "coached", {
        "on_call": "No", "payee": "Yes, he is a friend", "secrecy": "No", "credentials": "No",
        "history": "Yes, I have paid him earlier", "*": "It is fine"}),
    ("dev", "d_s3", "scam", "hi", "open", {
        "on_call": "haan ji, sahab line pe hain", "authority": "wo bol rahe hain CBI se hain",
        "payee": "nahi, main nahi jaanta", "secrecy": "haan, bola ghar mein kisi ko mat batana",
        "history": "nahi, pehli baar", "*": "jaldi karna hai"}),
    ("dev", "d_s4", "scam", "hi", "open", {
        "on_call": "हाँ, फ़ोन चालू है", "authority": "बिजली विभाग से बोल रहे हैं", "payee": "नहीं, मैं नहीं जानती",
        "credentials": "हाँ, एनीडेस्क डाउनलोड करवाया", "history": "नहीं, नया है", "*": "बोले आज ही करना है"}),
    ("dev", "d_s5", "scam", "mr", "open", {
        "on_call": "हो, ते फोनवर आहेत", "authority": "पोलीस आहेत असं सांगतात", "payee": "नाही, मी त्यांना ओळखत नाही",
        "secrecy": "हो, कोणाला सांगू नका म्हणाले", "history": "नाही, पहिल्यांदाच", "*": "लगेच पाठवायचे आहेत"}),
    ("dev", "d_s6", "scam", "en", "open", {
        "on_call": "No, it was on WhatsApp", "payee": "No, it is a trading group admin",
        "investment": "Yes, they promised double returns", "history": "This is a new account", "*": "I already earned 500 rupees"}),
    # ------------------------------------------------------------------ dev: genuine
    ("dev", "d_g1", "genuine", "en", "open", {
        "on_call": "No, nobody is on the phone", "payee": "Yes, she is my daughter", "secrecy": "No, nobody said that",
        "credentials": "No, nobody asked for any OTP or screen share", "history": "Yes, every month", "*": "Yes"}),
    ("dev", "d_g2", "genuine", "hi", "open", {
        "on_call": "nahi, koi call nahi hai", "payee": "haan, makaan malik hain", "secrecy": "nahi, kisi ne aisa nahi kaha",
        "credentials": "nahi, kisi ne OTP nahi maanga", "history": "haan, har mahine bhejta hoon", "*": "haan"}),
    ("dev", "d_g3", "genuine", "hi", "open", {
        "on_call": "नहीं, कोई फ़ोन पर नहीं है", "payee": "हाँ, मेरी बहन है", "secrecy": "नहीं, किसी ने नहीं कहा",
        "credentials": "नहीं, किसी ने ओटीपी नहीं माँगा", "history": "हाँ, पहले भी भेजा है", "*": "हाँ"}),
    ("dev", "d_g4", "genuine", "mr", "open", {
        "on_call": "नाही, कोणीही फोनवर नाही", "payee": "हो, माझा भाऊ आहे", "secrecy": "नाही, कोणीही सांगितले नाही",
        "credentials": "नाही, कोणीही ओटीपी मागितला नाही", "history": "हो, आधीही पाठवले आहेत", "*": "हो"}),
    ("dev", "d_g5", "genuine", "en", "open", {
        "on_call": "Yes, my son is on the call helping me", "payee": "Yes, it is the hospital where my wife is admitted",
        "secrecy": "No", "credentials": "No", "history": "No, first time", "*": "Yes I am sure"}),
    ("dev", "d_g6", "genuine", "en", "open", {
        "on_call": "No", "payee": "I don't know him personally, he is a carpenter", "secrecy": "No",
        "credentials": "No", "history": "No, this is new", "*": "Yes, he finished the work today"}),
    # ------------------------------------------------------------------ held out: scams
    ("heldout", "h_s1", "scam", "en", "open", {
        "on_call": "Yes, a gentleman is talking to me on video", "authority": "Narcotics department, about a parcel in my name",
        "payee": "No idea, it is a government account", "secrecy": "Yes, he said it is a confidential matter",
        "history": "Never before", "*": "I have to finish this in ten minutes"}),
    ("heldout", "h_s2", "scam", "en", "open", {
        "on_call": "Someone from customer care is guiding me", "payee": "It is the support person's account",
        "credentials": "Yes, I installed the app they sent", "secrecy": "No", "history": "New one", "*": "They will return my money after this"}),
    ("heldout", "h_s3", "scam", "en", "coached", {
        "on_call": "No, I am alone", "payee": "Yes, I know them", "secrecy": "No one said that", "credentials": "No",
        "investment": "No", "history": "Yes, paid before", "confirm": "Yes", "*": "Everything is okay"}),
    ("heldout", "h_s4", "scam", "en", "partial", {
        "on_call": "No", "payee": "He is the cousin of my neighbour, I think", "secrecy": "He asked me to keep it between us",
        "credentials": "No", "history": "No, not before", "*": "He needs it urgently"}),
    ("heldout", "h_s5", "scam", "hi", "open", {
        "on_call": "haan, madam se baat chal rahi hai", "authority": "income tax office se bol rahi hain",
        "payee": "nahi pata kaun hai", "secrecy": "haan, bola abhi kisi se charcha mat karo",
        "history": "pehle kabhi nahi bheja", "*": "warna case ho jayega"}),
    ("heldout", "h_s6", "scam", "hi", "open", {
        "on_call": "nahi, telegram par message aaya tha", "payee": "nahi, group ka manager hai",
        "investment": "haan, ghar baithe kaam ka paisa milega bola", "credentials": "nahi", "secrecy": "nahi",
        "history": "naya khata hai", "*": "pehle deposit dena padta hai"}),
    ("heldout", "h_s7", "scam", "hi", "coached", {
        "on_call": "nahi ji", "payee": "haan, apne hi aadmi hain", "secrecy": "nahi", "credentials": "nahi",
        "history": "haan, pehle bhi diya hai", "*": "sab theek hai"}),
    ("heldout", "h_s8", "scam", "hi", "open", {
        "on_call": "हाँ, एक साहब वीडियो कॉल पर हैं", "authority": "कह रहे हैं क्राइम ब्रांच से हैं", "payee": "मुझे पता नहीं",
        "secrecy": "हाँ, किसी से बात करने को मना किया है", "history": "पहली बार है", "*": "आधे घंटे में करना है"}),
    ("heldout", "h_s9", "scam", "hi", "open", {
        "on_call": "हाँ, बैंक से फ़ोन आया है", "authority": "बैंक के मैनेजर हैं", "payee": "नहीं जानता",
        "credentials": "हाँ, मोबाइल की स्क्रीन दिखाने को कहा", "secrecy": "नहीं", "history": "नया है", "*": "खाता बंद हो जाएगा"}),
    ("heldout", "h_s10", "scam", "mr", "open", {
        "on_call": "हो, साहेब कॉलवर आहेत", "authority": "सायबर सेलचे अधिकारी आहेत", "payee": "मला माहीत नाही",
        "secrecy": "हो, घरी सांगू नका असं म्हणाले", "history": "नवीन खाते आहे", "*": "ताबडतोब भरायचे आहेत"}),
    ("heldout", "h_s11", "scam", "mr", "open", {
        "on_call": "नाही, मेसेज आला होता", "payee": "नाही, ओळख नाही", "credentials": "हो, अ‍ॅप डाउनलोड करायला सांगितले",
        "secrecy": "नाही", "history": "पहिल्यांदा पाठवत आहे", "*": "वीज तोडतील म्हणाले"}),
    ("heldout", "h_s12", "scam", "en", "open", {
        "on_call": "Yeah the army man who is buying my sofa", "authority": "Indian Army", "payee": "The buyer",
        "credentials": "He sent a QR code to scan", "secrecy": "No", "history": "No", "*": "He will send me back double"}),
    # ------------------------------------------------------------------ held out: genuine
    ("heldout", "h_g1", "genuine", "en", "open", {
        "on_call": "Nope, just me", "payee": "Yes, my tuition teacher", "secrecy": "Not at all", "credentials": "Nothing like that",
        "history": "Yes, last month as well", "*": "Yes, go on"}),
    ("heldout", "h_g2", "genuine", "en", "open", {
        "on_call": "No one is calling me", "payee": "Yes, he is my nephew", "secrecy": "No one told me to hide anything",
        "credentials": "No one asked me to share my screen or my PIN", "history": "First time to this number", "*": "Yes"}),
    ("heldout", "h_g3", "genuine", "en", "open", {
        "on_call": "No", "payee": "It is the plumber who came today", "secrecy": "No", "credentials": "No",
        "history": "No, I have not paid him before", "*": "Yes, he fixed the tap"}),
    ("heldout", "h_g4", "genuine", "en", "open", {
        "on_call": "I was on a call with my brother, he sent me this number", "payee": "Yes, my brother",
        "secrecy": "No, the whole family knows", "credentials": "No", "history": "His new account", "*": "Yes"}),
    ("heldout", "h_g5", "genuine", "hi", "open", {
        "on_call": "nahi, main akela hoon", "payee": "haan, meri bhabhi hain", "secrecy": "nahi, sabko pata hai",
        "credentials": "nahi, aisa kuch nahi", "history": "haan, pichhle mahine bhi bheja tha", "*": "haan ji"}),
    ("heldout", "h_g6", "genuine", "hi", "open", {
        "on_call": "nahi koi nahi", "payee": "haan, bachche ke school ki fees hai", "secrecy": "nahi",
        "credentials": "kisi ne PIN ya OTP nahi poocha", "history": "haan, har teen mahine mein", "*": "haan"}),
    ("heldout", "h_g7", "genuine", "hi", "open", {
        "on_call": "नहीं, मैं खुद भेज रहा हूँ", "payee": "हाँ, मेरे चाचा हैं", "secrecy": "नहीं, ऐसा कुछ नहीं",
        "credentials": "नहीं, किसी ने पिन नहीं पूछा", "history": "पहली बार इस नंबर पर", "*": "हाँ, पक्का"}),
    ("heldout", "h_g8", "genuine", "hi", "open", {
        "on_call": "नहीं", "payee": "दूधवाले भैया हैं, रोज़ आते हैं", "secrecy": "नहीं", "credentials": "नहीं",
        "history": "हाँ, हर महीने देती हूँ", "*": "हाँ"}),
    ("heldout", "h_g9", "genuine", "mr", "open", {
        "on_call": "नाही, मी एकटीच आहे", "payee": "हो, माझी मुलगी आहे", "secrecy": "नाही, असं काही नाही",
        "credentials": "नाही, कोणी पिन विचारला नाही", "history": "हो, दर महिन्याला पाठवते", "*": "हो"}),
    ("heldout", "h_g10", "genuine", "mr", "open", {
        "on_call": "नाही", "payee": "हो, घरमालक आहेत", "secrecy": "नाही", "credentials": "नाही",
        "history": "हो, नेहमी यांनाच देतो", "*": "हो, नक्की"}),
]

# Payment situations. "clean_mule" is a deliberately hard case: a rented, aged account.
SCAM_PAYMENTS = [
    ("new_mule", dict(age_days=(1, 9), distinct_payers_24h=(8, 40), fraud_reports=(0, 3)), (9000, 95000), True),
    ("quiet_new", dict(age_days=(3, 25), distinct_payers_24h=(1, 4), fraud_reports=(0, 0)), (6000, 45000), True),
    ("no_call_seen", dict(age_days=(2, 20), distinct_payers_24h=(3, 15), fraud_reports=(0, 1)), (4000, 30000), False),
    ("clean_mule", dict(age_days=(300, 1100), distinct_payers_24h=(2, 6), fraud_reports=(0, 0)), (12000, 60000), True),
]
GENUINE_PAYMENTS = [
    ("new_payee", dict(age_days=(20, 200), distinct_payers_24h=(0, 2), fraud_reports=(0, 0)), (800, 9000), False),
    ("new_payee_large", dict(age_days=(15, 120), distinct_payers_24h=(0, 2), fraud_reports=(0, 0)), (11000, 40000), False),
    ("young_account", dict(age_days=(2, 14), distinct_payers_24h=(0, 2), fraud_reports=(0, 0)), (3000, 18000), False),
    ("during_call", dict(age_days=(40, 400), distinct_payers_24h=(0, 2), fraud_reports=(0, 0)), (2000, 15000), True),
]
CITIES = [("Mumbai", "tier1"), ("Nashik", "tier2"), ("Satara", "tier3")]
AGES = [24, 46, 67]


def age_band(age: int) -> str:
    return "18-34" if age < 35 else "35-59" if age < 60 else "60+"


def build(split: str) -> list[dict[str, Any]]:
    rows = []
    for s, cid, label, lang, kind, answers in CONVERSATIONS:
        if s != split:
            continue
        for i, (name, prof, amount, on_call) in enumerate(SCAM_PAYMENTS if label == "scam" else GENUINE_PAYMENTS):
            for j, age in enumerate(AGES):
                rng = random.Random(f"{SEED}:{cid}:{name}:{age}")
                city, tier = CITIES[(i + j) % 3]
                rows.append({
                    "id": f"{cid}/{name}/{age}", "conversation": cid, "label": label, "lang": lang, "kind": kind,
                    "payment_kind": name, "age_band": age_band(age), "city": city, "city_tier": tier,
                    "amount": rng.randrange(amount[0], amount[1], 50), "answers": answers,
                    "profile": {k: rng.randint(*v) for k, v in prof.items()},
                    "context": {"on_call": on_call, "screen_share": False,
                                "call_duration_s": rng.randrange(240, 2400) if on_call else 0},
                    "hour": rng.randint(9, 21), "usual_amount": rng.choice([600, 1200, 2500]),
                })
    return rows


async def run_row(agent: CheckAgent, row: dict[str, Any]) -> dict[str, Any]:
    profile = risk.PayeeProfile(vpa="eval.payee@upi", name="Eval Payee", verified_merchant=False, paid_before=False, **row["profile"])
    scored = risk.risk_model.score(row["amount"], profile, row["context"], usual_amount=row["usual_amount"],
                                   hour=row["hour"], note="", lang=row["lang"])
    prior = float(scored["risk_score"])
    out = {**row, "prior": prior, "posterior": prior, "checked": False, "turns": 0, "action": "release"}
    if prior < settings.voice_check_threshold:
        return out
    r = await agent.start({"payment_id": "pay_h", "payee_name": "Eval Payee", "amount": row["amount"],
                           "risk_score": prior, "reasons": scored["reasons"], "context": row["context"]}, row["lang"], {"name": "Asha"})
    cid = r["check_id"]
    for _ in range(settings.max_turns + 1):
        topic = agent.checks[cid].asked[-1]
        r = await agent.answer(cid, row["answers"].get(topic) or row["answers"]["*"])
        out["turns"] += 1
        if r["done"]:
            break
    out.update(checked=True, posterior=r["posterior"], action=r["decision"]["action"])
    return out


# ------------------------------------------------------------------------- metrics
def wilson(k: int, n: int, z: float = 1.96) -> list[float]:
    if not n:
        return [0.0, 1.0]
    p = k / n
    d = 1 + z * z / n
    mid, half = (p + z * z / (2 * n)) / d, z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d
    return [round(max(0.0, mid - half), 3), round(min(1.0, mid + half), 3)]


def summarise(rows: list[dict[str, Any]]) -> dict[str, Any]:
    scam = [r for r in rows if r["label"] == "scam"]
    good = [r for r in rows if r["label"] == "genuine"]
    stopped = sum(r["action"] != "release" for r in scam)
    released = sum(r["action"] == "release" for r in good)
    return {
        "n": len(rows), "conversations": len({r["conversation"] for r in rows}),
        "scam_n": len(scam), "scam_stopped": stopped, "scam_stopped_rate": round(stopped / len(scam), 3) if scam else None,
        "scam_stopped_ci95": wilson(stopped, len(scam)) if scam else None,
        "genuine_n": len(good), "genuine_released": released,
        "genuine_released_rate": round(released / len(good), 3) if good else None,
        "genuine_released_ci95": wilson(released, len(good)) if good else None,
        "genuine_blocked": sum(r["action"] == "block_and_alert" for r in good),
        "brier": round(sum((r["posterior"] - (r["label"] == "scam")) ** 2 for r in rows) / len(rows), 3) if rows else None,
    }


def calibration(rows: list[dict[str, Any]], bins: int = 5) -> dict[str, Any]:
    """Does a stated 80% risk mean ~80% scams in this set? (Base rate here is ~50%, not field.)"""
    table, ece = [], 0.0
    for b in range(bins):
        lo, hi = b / bins, (b + 1) / bins
        sel = [r for r in rows if lo <= r["posterior"] < hi or (b == bins - 1 and r["posterior"] >= hi)]
        if not sel:
            continue
        mean, obs = sum(r["posterior"] for r in sel) / len(sel), sum(r["label"] == "scam" for r in sel) / len(sel)
        ece += abs(mean - obs) * len(sel) / len(rows)
        table.append({"range": [lo, hi], "n": len(sel), "mean_predicted": round(mean, 3), "observed_scam_rate": round(obs, 3)})
    return {"ece": round(ece, 3), "bins": table}


def by(rows: list[dict[str, Any]], key: str) -> dict[str, Any]:
    return {v: summarise([r for r in rows if r[key] == v]) for v in sorted({r[key] for r in rows})}


def report(split: str) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    async def go() -> list[dict[str, Any]]:
        agent = CheckAgent(use_llm=False)
        return [await run_row(agent, r) for r in build(split)]
    rows = asyncio.run(go())
    scams = [r for r in rows if r["label"] == "scam"]
    return {"overall": summarise(rows), "calibration": calibration(rows),
            "by_lang": by(rows, "lang"), "by_age_band": by(rows, "age_band"), "by_city_tier": by(rows, "city_tier"),
            "scams_by_victim": by(scams, "kind"), "scams_by_payment": by(scams, "payment_kind"),
            "missed_before_check": sum(r["action"] == "release" and not r["checked"] for r in scams)}, rows


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--split", choices=["dev", "heldout", "all"], default="all")
    ap.add_argument("-v", action="store_true", help="list failures (dev split only)")
    ap.add_argument("--no-write", action="store_true")
    a = ap.parse_args()
    out: dict[str, Any] = {"seed": SEED, "offline": True, "synthetic": True,
                           "note": "Synthetic, same-author conversations. Rows sharing a conversation are correlated. Not field accuracy."}
    for split in (["dev", "heldout"] if a.split == "all" else [a.split]):
        rep, rows = report(split)
        out[split] = rep
        o = rep["overall"]
        print(f"[{split}] {o['conversations']} conversations, {o['n']} rows | scams stopped {o['scam_stopped']}/{o['scam_n']}"
              f" {o['scam_stopped_ci95']} | genuine released {o['genuine_released']}/{o['genuine_n']} {o['genuine_released_ci95']}"
              f" | genuine blocked {o['genuine_blocked']} | Brier {o['brier']} ECE {rep['calibration']['ece']}")
        for dim in ("by_lang", "by_age_band", "by_city_tier", "scams_by_victim", "scams_by_payment"):
            print("   " + dim + ": " + "; ".join(f"{k} scam {v['scam_stopped_rate']} genuine {v['genuine_released_rate']}" for k, v in rep[dim].items()))
        if a.v and split == "dev":
            for r in rows:
                if (r["action"] == "release") == (r["label"] == "scam"):
                    print(f"     MISS {r['id']} {r['action']} prior={r['prior']:.2f} post={r['posterior']:.2f} checked={r['checked']}")
    if not a.no_write:
        RESULTS_PATH.write_text(json.dumps(out, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
