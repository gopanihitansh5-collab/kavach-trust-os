//! Kavach Family Vault — TEE contract (z:<tenant>:pausevault, 0.1.1).
//!
//! Map (private, contract-only): `z:<tenant>:vault`.
//! Keys are scoped by `hex(calling_user_did)` — never by a DID from the input:
//!   p:<did>                 policy JSON (the guardian's rulebook)
//!   c:<did>                 audit-chain meta: seq, head, next_hold_seq
//!   l:<did>:<YYYY-MM>       monthly ledger: spent_cents, txn_count, day, day_txn_count
//!   h:<did>:<payment_id>    pending hold for one exact payment
//!   e:<did>:<payment_id>    executed marker (idempotency)
//!
//! Imports tenant-base only (who is calling, logging, kv-store): no HTTP, so a
//! policy in the vault can never leave the enclave through this contract.

extern crate alloc;

pub mod logic;
pub mod sha256;

#[cfg(target_arch = "wasm32")]
mod guest {
    use alloc::format;
    use alloc::string::{String, ToString};
    use alloc::vec::Vec;

    use serde_json::{json, Value};

    use super::logic;

    wit_bindgen::generate!({
        world: "kavach-vault",
        path: "wit",
        generate_all,
    });

    use exports::z::kavach_vault::contracts::{GenericInput, Guest};
    use host::interfaces::{kv_store, logging};
    use host::tenant::tenant_context;

    fn map_name() -> String {
        format!("z:{}:{}", hex::encode(tenant_context::tenant_did()), logic::VAULT_MAP_TAIL)
    }

    fn input(req: &GenericInput) -> Result<&[u8], String> {
        req.input.as_deref().ok_or_else(|| "missing input".to_string())
    }

    fn reply(value: Value) -> Result<Vec<u8>, String> {
        serde_json::to_vec(&value).map_err(|e| e.to_string())
    }

    fn to_json<T: serde::Serialize>(value: &T) -> Result<Vec<u8>, String> {
        serde_json::to_vec(value).map_err(|e| e.to_string())
    }

    fn kv_get(key: &str) -> Result<Option<Vec<u8>>, String> {
        kv_store::get(&map_name(), key.as_bytes())
    }

    fn kv_put(key: &str, value: &[u8]) -> Result<(), String> {
        kv_store::put(&map_name(), key.as_bytes(), value)
    }

    fn kv_del(key: &str) -> Result<bool, String> {
        kv_store::delete(&map_name(), key.as_bytes())
    }

    /// The caller acting for themselves (owner). Refuses delegated callers.
    fn self_did() -> Result<String, String> {
        logic::self_only_did(tenant_context::calling_user_did().as_deref(), tenant_context::is_delegated())
            .map_err(|e| e.to_string())
    }

    /// Whoever is being acted for: the member on both self and delegated calls.
    fn subject_did() -> Result<String, String> {
        logic::subject_did(tenant_context::calling_user_did().as_deref()).map_err(|e| e.to_string())
    }

    fn receipt_json(r: &logic::Receipt) -> Value {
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

    /// Delete every key in `[prefix, prefix_end)` (bounded, paged by key order).
    fn sweep_prefix(map: &str, prefix: &str) -> Result<u32, String> {
        let mut start = prefix.as_bytes().to_vec();
        let end = logic::prefix_end(prefix);
        let mut deleted = 0u32;
        for _ in 0..16 {
            let rows = kv_store::scan(map, &start, &end, 128)?;
            if rows.is_empty() {
                break;
            }
            let n = rows.len();
            for (key, _value) in &rows {
                if kv_store::delete(map, key)? {
                    deleted += 1;
                }
            }
            if n < 128 {
                break;
            }
            let mut next = rows[rows.len() - 1].0.clone();
            next.push(0u8);
            if next >= end {
                break;
            }
            start = next;
        }
        Ok(deleted)
    }

    struct Component;

    impl Guest for Component {
        fn set_policy(req: GenericInput) -> Result<Vec<u8>, String> {
            let did = self_did()?;
            let policy = logic::parse_policy(input(&req)?).map_err(|e| e.to_string())?;
            let bytes = to_json(&policy)?;
            kv_put(&logic::policy_key(&did), &bytes)?;
            logging::info("set-policy: policy stored")?;
            reply(json!({
                "policy_set": true,
                "custom": { "vault_op": "set-policy" },
            }))
        }

        fn check_payment(req: GenericInput) -> Result<Vec<u8>, String> {
            let did = subject_did()?;
            let now = tenant_context::cluster_timestamp_secs();
            let payment = logic::parse_payment(input(&req)?).map_err(|e| e.to_string())?;

            let policy_bytes = match kv_get(&logic::policy_key(&did))? {
                Some(b) => b,
                None => {
                    logging::info("check-payment: blocked, no policy")?;
                    return reply(json!({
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
            let policy = logic::load_policy(&policy_bytes).map_err(|e| e.to_string())?;

            let month = logic::month_string(now);
            let ledger = match kv_get(&logic::ledger_key(&did, &month))? {
                Some(b) => logic::parse_ledger(&b).map_err(|e| e.to_string())?,
                None => logic::Ledger::default(),
            };
            let meta = match kv_get(&logic::chain_key(&did))? {
                Some(b) => logic::parse_meta(&b).map_err(|e| e.to_string())?,
                None => logic::Meta::default(),
            };
            let (hold, already_executed) = match &payment.payment_id {
                Some(pid) => {
                    let h = match kv_get(&logic::hold_key(&did, pid))? {
                        Some(b) => Some(logic::parse_hold(&b).map_err(|e| e.to_string())?),
                        None => None,
                    };
                    let e = kv_get(&logic::executed_key(&did, pid))?.is_some();
                    (h, e)
                }
                None => (None, false),
            };

            let check = logic::Check {
                policy: &policy,
                ledger: &ledger,
                hold: hold.as_ref(),
                req: &payment,
                now_secs: now,
                is_delegated: tenant_context::is_delegated(),
                already_executed,
                next_hold_seq: meta.next_hold_seq,
            };
            let decision = logic::evaluate(&check);
            let resolved_pid = decision.payment_id.clone().unwrap_or_default();

            // Every evaluated check lands on the hash chain, whatever the verdict.
            let receipt = logic::seal(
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

            let new_meta = logic::Meta {
                seq: receipt.seq,
                head: receipt.head.clone(),
                next_hold_seq: decision.next_hold_seq,
            };
            kv_put(&logic::chain_key(&did), &to_json(&new_meta)?)?;
            if let Ok(digest) = hex::decode(&receipt.head) {
                // Best-effort anchor: the host puts the 32-byte digest in the
                // tx Merkle leaf when this runtime supports claims digests.
                let _ = kv_store::set_claims_digest(&digest);
            }

            if let Some(ledger_after) = &decision.ledger_after {
                kv_put(&logic::ledger_key(&did, &month), &to_json(ledger_after)?)?;
            }
            if decision.hold_write {
                if let Some(h) = &decision.hold {
                    kv_put(&logic::hold_key(&did, &resolved_pid), &to_json(h)?)?;
                }
            }
            if decision.delete_hold && !resolved_pid.is_empty() {
                kv_del(&logic::hold_key(&did, &resolved_pid))?;
            }
            if decision.executed && !resolved_pid.is_empty() {
                kv_put(&logic::executed_key(&did, &resolved_pid), b"1")?;
            }

            logging::info("check-payment: evaluated")?;
            let payment_id = if resolved_pid.is_empty() { Value::Null } else { json!(resolved_pid) };
            let hold_json = match (&decision.hold, decision.verdict) {
                (Some(h), logic::Verdict::Hold) => json!({
                    "amount_cents": h.amount_cents,
                    "expires_at": h.expires_at,
                    "merchant": h.merchant,
                    "category": h.category,
                }),
                _ => Value::Null,
            };
            reply(json!({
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

        fn status(_req: GenericInput) -> Result<Vec<u8>, String> {
            let did = self_did()?;
            let now = tenant_context::cluster_timestamp_secs();
            let month = logic::month_string(now);

            let policy = match kv_get(&logic::policy_key(&did))? {
                Some(b) => Some(logic::load_policy(&b).map_err(|e| e.to_string())?),
                None => None,
            };
            let ledger = match kv_get(&logic::ledger_key(&did, &month))? {
                Some(b) => logic::parse_ledger(&b).map_err(|e| e.to_string())?,
                None => logic::Ledger::default(),
            };
            let meta = match kv_get(&logic::chain_key(&did))? {
                Some(b) => logic::parse_meta(&b).map_err(|e| e.to_string())?,
                None => logic::Meta::default(),
            };
            let has_policy = policy.is_some();
            let monthly_remaining_cents = policy
                .as_ref()
                .map(|p| p.monthly_limit_cents.saturating_sub(ledger.spent_cents));

            reply(json!({
                "has_policy": has_policy,
                "policy": policy,
                "month": month,
                "spent_cents": ledger.spent_cents,
                "txn_count": ledger.txn_count,
                "day": ledger.day,
                "day_txn_count": ledger.day_txn_count,
                "monthly_remaining_cents": monthly_remaining_cents,
                "chain": { "seq": meta.seq, "head": meta.head },
                "custom": { "vault_op": "status" },
            }))
        }

        fn forget(_req: GenericInput) -> Result<Vec<u8>, String> {
            let did = self_did()?;
            let map = map_name();
            let mut deleted: u32 = 0;
            let mut complete = true;

            // Exact keys: policy, chain meta, and the row the 0.1.0 build stored
            // under the bare hex DID (legacy cleanup).
            for key in [logic::policy_key(&did), logic::chain_key(&did), did.clone()] {
                if kv_store::delete(&map, key.as_bytes())? {
                    deleted += 1;
                }
            }
            // Suffixed keys: monthly ledgers, holds, executed markers.
            for prefix in [
                logic::subject_prefix(logic::LEDGER_PREFIX, &did),
                logic::subject_prefix(logic::HOLD_PREFIX, &did),
                logic::subject_prefix(logic::EXECUTED_PREFIX, &did),
            ] {
                match sweep_prefix(&map, &prefix) {
                    Ok(n) => deleted += n,
                    Err(_) => complete = false,
                }
            }

            logging::info("forget: vault data deleted")?;
            reply(json!({
                "deleted": deleted,
                "complete": complete,
                "custom": { "vault_op": "forget" },
            }))
        }
    }

    export!(Component);
}
