# KavachVault — TEE contract (Rust → WASM)

The Kavach Family Vault contract. A guardian stores a spending policy inside the enclave; a
delegated payment agent can only ask `check-payment` and gets back `ALLOW` / `HOLD` / `BLOCK`
plus reason codes — never a policy value. Every evaluated check extends a SHA-256 hash chain
whose head is kept in the enclave, and the chained receipt is returned to the caller for
offline verification.

Deployed on T3N testnet as `z:<tenant>:pausevault` **0.1.1** (`contract_id` 1315).
The same rules run in the browser from `web-next/lib/vault/`; `web-next/tests/engines.test.mjs`
replays 40 recorded contract answers against them. The web app calls the deployed contract from
`web-next/lib/vault/sealed.js` when an agent key is set.

`owner/seal.mjs` seals rules with the owner key. `proof/` holds the logs and receipts of all 14 test
households; `node contract/proof/verify.mjs` recomputes the chains offline.

## Layout

```
contract/
├── Cargo.toml            kavach-vault 0.1.1 (cdylib + lib)
├── wit/world.wit         package z:kavach-vault@0.1.1 · world kavach-vault · exports contracts
├── wit/deps/             vendored host:interfaces@2.4.0 + host:tenant@2.0.0
├── src/lib.rs            guest wiring: kv-store reads/writes, policy ↔ verdict ↔ chain
├── src/logic.rs          pure decision logic (validation, bands, holds, ledger, receipts)
├── src/sha256.rs         dependency-free SHA-256 (FIPS 180-4) for the receipt chain
├── tests/logic.rs        25 native tests (cargo test, no node needed)
└── examples/policy.json  the demo family policy used in the live scenario
```

## Functions

| Function | Who | Returns |
|---|---|---|
| `set-policy` | owner only (self-call) | `{policy_set: true}` |
| `check-payment` | owner or delegated agent | `{verdict, reasons, payment_id, hold, receipt}` |
| `status` | owner only | policy + monthly ledger + chain `{seq, head}` |
| `forget` | owner only | `{deleted, complete}` — erases policy, ledgers, holds, markers, chain, 0.1.0 legacy row |

`check-payment` input: `{amount_cents, currency, merchant, category, payment_id?, guardian_approved?}`.
Amounts ≤ `auto_approve_cents` → ALLOW; up to `hold_limit_cents` → HOLD until the **owner**
approves the exact same payment with `guardian_approved: true`; above → BLOCK. See
`src/logic.rs` for every reason code and the hold lifecycle.

## Build / test

```bash
cargo test                                        # 25 tests, native
cargo build --target wasm32-wasip2 --release      # → target/wasm32-wasip2/release/kavach_vault.wasm
```

The WIT world imports only `host:tenant/tenant-context@2.0.0`, `host:interfaces/logging@2.4.0`
and `host:interfaces/kv-store@2.4.0`: no HTTP capability, so vault data cannot leave the
enclave through this contract.
