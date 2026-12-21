//! Simulator for the KavachVault contract logic — the Rust side of the
//! cross-language parity check with the TypeScript mock (`app/src/mockVault.ts`).
//!
//! Usage:  cargo run --example simulate -- <scenario.json> [output.json]
//!
//! The scenario is `{ "steps": [ { "call": "set-policy", "caller": "owner"|"agent",
//! "now": <unix secs>, "input": { … } }, … ] }`. Each step mirrors one contract
//! invocation; the output is a JSON array of `{ "ok": true, "result": <contract
//! reply> }` or `{ "ok": false, "error": { "code": …, "message": … } }`.
//!
//! This reuses the exact `logic` module compiled into the WASM contract, and
//! re-implements only the guest's key layout / persistence from `src/lib.rs`.

use std::collections::{BTreeMap, BTreeSet};
use std::env;
use std::fs;

use kavach_vault::logic::*;
use serde_json::{json, Value};

#[derive(Default)]
struct State {
    policy: Option<Policy>,
    meta: Option<Meta>,
    ledgers: BTreeMap<String, Ledger>,
    holds: BTreeMap<String, Hold>,
    executed: BTreeSet<String>,
    legacy_row: bool,
}

impl State {
    fn meta_or_default(&self) -> Meta {
        self.meta.clone().unwrap_or_default()
    }

    fn forget(&mut self) -> (u32, bool) {
        let mut deleted = 0u32;
        if self.policy.is_some() {
            deleted += 1;
        }
        if self.meta.is_some() {
            deleted += 1;
        }
        if self.legacy_row {
            deleted += 1;
        }
        deleted += self.ledgers.len() as u32;
        deleted += self.holds.len() as u32;
        deleted += self.executed.len() as u32;
        *self = State::default();
        (deleted, true)
    }
}

fn error(code: &str, message: &str) -> Value {
    json!({ "ok": false, "error": { "code": code, "message": message } })
}

fn vault_error(e: VaultError) -> Value {
    let code = match &e {
        VaultError::NoCallingUser => "no_calling_user",
        VaultError::DelegatedCallerNotAllowed => "owner_only",
        VaultError::InvalidPolicy(_) => "invalid_policy",
        VaultError::InvalidPayment(_) => "invalid_payment",
        VaultError::CorruptPolicy => "corrupt_policy",
        VaultError::CorruptState => "corrupt_state",
    };
    error(code, &e.to_string())
}

fn ok(result: Value) -> Value {
    json!({ "ok": true, "result": result })
}

fn receipt_json(r: &Receipt) -> Value {
    json!({
        "seq": r.seq,
        "at": r.at,
        "verdict": r.verdict.as_str(),
        "amount_cents": r.amount_cents,
        "currency": r.currency,
        "merchant": r.merchant,
        "category": r.category,
        "payment_id": r.payment_id,
        "prev_head": r.prev_head,
        "head": r.head,
    })
}

fn run_step(state: &mut State, step: &Value) -> Value {
    let call = step["call"].as_str().unwrap_or("");
    let caller = step["caller"].as_str().unwrap_or("owner");
    let now = step["now"].as_u64().unwrap_or(0);
    let input = step.get("input").cloned().unwrap_or_else(|| json!({}));

    if caller == "agent" && call != "check-payment" {
        return error(
            "function_not_delegated",
            "function_not_delegated: agent may only call check-payment",
        );
    }

    match call {
        "set-policy" => {
            let bytes = match serde_json::to_vec(&input) {
                Ok(b) => b,
                Err(e) => return error("invalid_policy", &e.to_string()),
            };
            match parse_policy(&bytes) {
                Ok(policy) => {
                    state.policy = Some(policy);
                    ok(json!({ "policy_set": true, "custom": { "vault_op": "set-policy" } }))
                }
                Err(e) => vault_error(e),
            }
        }
        "status" => {
            let month = month_string(now);
            let ledger = state.ledgers.get(&month).cloned().unwrap_or_default();
            let meta = state.meta_or_default();
            let policy = state.policy.clone();
            let remaining = policy
                .as_ref()
                .map(|p| p.monthly_limit_cents.saturating_sub(ledger.spent_cents));
            ok(json!({
                "has_policy": policy.is_some(),
                "policy": policy,
                "month": month,
                "spent_cents": ledger.spent_cents,
                "txn_count": ledger.txn_count,
                "day": ledger.day,
                "day_txn_count": ledger.day_txn_count,
                "monthly_remaining_cents": remaining,
                "chain": { "seq": meta.seq, "head": meta.head },
                "custom": { "vault_op": "status" },
            }))
        }
        "forget" => {
            let (deleted, complete) = state.forget();
            ok(json!({ "deleted": deleted, "complete": complete, "custom": { "vault_op": "forget" } }))
        }
        "check-payment" => {
            let bytes = match serde_json::to_vec(&input) {
                Ok(b) => b,
                Err(e) => return error("invalid_payment", &e.to_string()),
            };
            let payment = match parse_payment(&bytes) {
                Ok(p) => p,
                Err(e) => return vault_error(e),
            };

            let policy = match &state.policy {
                Some(p) => p.clone(),
                None => {
                    return ok(json!({
                        "verdict": "BLOCK",
                        "reasons": ["no_policy"],
                        "payment_id": payment.payment_id,
                        "hold": Value::Null,
                        "receipt": Value::Null,
                        "custom": {
                            "vault_op": "check-payment",
                            "verdict": "BLOCK",
                            "reason": "no_policy",
                        },
                    }));
                }
            };

            let month = month_string(now);
            let ledger = state.ledgers.get(&month).cloned().unwrap_or_default();
            let meta = state.meta_or_default();
            let (hold, already_executed) = match &payment.payment_id {
                Some(pid) => (
                    state.holds.get(pid).cloned(),
                    state.executed.contains(pid),
                ),
                None => (None, false),
            };

            let decision = evaluate(&Check {
                policy: &policy,
                ledger: &ledger,
                hold: hold.as_ref(),
                req: &payment,
                now_secs: now,
                is_delegated: caller == "agent",
                already_executed,
                next_hold_seq: meta.next_hold_seq,
            });
            let resolved_pid = decision.payment_id.clone().unwrap_or_default();

            let receipt = seal(
                &meta.head,
                meta.seq.saturating_add(1),
                now,
                decision.verdict,
                payment.amount_cents,
                &payment.currency,
                &payment.merchant,
                &payment.category,
                &resolved_pid,
            );
            state.meta = Some(Meta {
                seq: receipt.seq,
                head: receipt.head.clone(),
                next_hold_seq: decision.next_hold_seq,
            });
            if let Some(ledger_after) = &decision.ledger_after {
                state.ledgers.insert(month.clone(), ledger_after.clone());
            }
            if decision.hold_write {
                if let Some(h) = &decision.hold {
                    state.holds.insert(resolved_pid.clone(), h.clone());
                }
            }
            if decision.delete_hold && !resolved_pid.is_empty() {
                state.holds.remove(&resolved_pid);
            }
            if decision.executed && !resolved_pid.is_empty() {
                state.executed.insert(resolved_pid.clone());
            }

            let payment_id = if resolved_pid.is_empty() {
                Value::Null
            } else {
                json!(resolved_pid)
            };
            let hold_json = match (&decision.hold, decision.verdict) {
                (Some(h), Verdict::Hold) => json!({
                    "amount_cents": h.amount_cents,
                    "expires_at": h.expires_at,
                    "merchant": h.merchant,
                    "category": h.category,
                }),
                _ => Value::Null,
            };
            ok(json!({
                "verdict": decision.verdict.as_str(),
                "reasons": decision.reasons,
                "payment_id": payment_id,
                "hold": hold_json,
                "receipt": receipt_json(&receipt),
                "custom": {
                    "vault_op": "check-payment",
                    "verdict": decision.verdict.as_str(),
                    "reason": decision.reasons.first().copied().unwrap_or("none"),
                },
            }))
        }
        other => error("unknown_function", &format!("unknown function: {other}")),
    }
}

fn main() {
    let args: Vec<String> = env::args().collect();
    let Some(path) = args.get(1) else {
        eprintln!("usage: simulate <scenario.json> [output.json]");
        std::process::exit(2);
    };
    let raw = fs::read_to_string(path).expect("read scenario");
    let scenario: Value = serde_json::from_str(&raw).expect("parse scenario");
    let steps = scenario["steps"].as_array().expect("scenario.steps array");

    let mut state = State::default();
    let mut outputs: Vec<Value> = Vec::with_capacity(steps.len());
    for step in steps {
        outputs.push(run_step(&mut state, step));
    }
    let text = serde_json::to_string_pretty(&outputs).expect("serialize outputs") + "\n";
    if let Some(out_path) = args.get(2) {
        fs::write(out_path, text).expect("write output");
    } else {
        print!("{text}");
    }
}
