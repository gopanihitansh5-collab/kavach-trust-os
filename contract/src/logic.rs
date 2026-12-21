//! Pure logic for the Kavach Family Vault: policy and payment validation, the
//! ALLOW / HOLD / BLOCK decision, the monthly ledger, holds, and the audit
//! hash chain. Nothing here touches the host, so it all runs under `cargo test`.

use alloc::format;
use alloc::string::{String, ToString};
use alloc::vec;
use alloc::vec::Vec;
use core::fmt;

use serde::{Deserialize, Serialize};

/// Map tail: the private `z:<tenant>:vault` map (shared with the 0.1.0 build).
pub const VAULT_MAP_TAIL: &str = "vault";

/// Genesis hash for a member's audit chain: 32 zero bytes as 64 hex chars.
pub const CHAIN_GENESIS: &str = "0000000000000000000000000000000000000000000000000000000000000000";

pub const DEFAULT_HOLD_TTL_SECS: u64 = 86_400;
pub const MIN_HOLD_TTL_SECS: u64 = 60;
pub const MAX_HOLD_TTL_SECS: u64 = 7 * 86_400;
pub const MAX_AMOUNT_CENTS: u64 = 1_000_000_000_000;
pub const MAX_MERCHANTS: usize = 32;
pub const MAX_CATEGORIES: usize = 16;
pub const MAX_DAILY_LIMIT: u32 = 1_000;
pub const MAX_MERCHANT_LEN: usize = 64;
pub const MAX_CATEGORY_LEN: usize = 32;
pub const MAX_PAYMENT_ID_LEN: usize = 64;

/// Key prefixes inside the vault map. Every key for a member is scoped by the
/// hex of their DID (`calling_user_did`, never a DID from the input).
///   p:<did>                 policy JSON
///   c:<did>                 audit-chain meta: seq, head, next_hold_seq
///   l:<did>:<YYYY-MM>       monthly ledger: spent_cents, txn_count, day, day_txn_count
///   h:<did>:<payment_id>    pending hold: amount, merchant, category, expiry
///   e:<did>:<payment_id>    executed marker (idempotency): "1"
pub const POLICY_PREFIX: &str = "p:";
pub const CHAIN_PREFIX: &str = "c:";
pub const LEDGER_PREFIX: &str = "l:";
pub const HOLD_PREFIX: &str = "h:";
pub const EXECUTED_PREFIX: &str = "e:";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Verdict {
    Allow,
    Hold,
    Block,
}

impl Verdict {
    pub fn as_str(self) -> &'static str {
        match self {
            Verdict::Allow => "ALLOW",
            Verdict::Hold => "HOLD",
            Verdict::Block => "BLOCK",
        }
    }
}

/// The guardian's spending policy. `auto_approve_cents <= hold_limit_cents <=
/// monthly_limit_cents`. Amounts at or below `auto_approve_cents` are ALLOWed
/// automatically; above it up to `hold_limit_cents` they are HOLD until the
/// guardian themselves approves; above that they are BLOCKed.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Policy {
    pub currency: String,
    pub auto_approve_cents: u64,
    pub hold_limit_cents: u64,
    pub monthly_limit_cents: u64,
    pub allowed_categories: Vec<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub allowed_merchants: Option<Vec<String>>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub blocked_merchants: Vec<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub daily_limit: Option<u32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub hold_ttl_secs: Option<u64>,
}

/// One payment the agent (or the guardian) asks about. `payment_id` is the
/// caller's idempotency / hold handle; when omitted and the payment lands in
/// the HOLD band the contract mints `hold-<n>` and returns it.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct PaymentRequest {
    pub amount_cents: u64,
    pub currency: String,
    pub merchant: String,
    pub category: String,
    #[serde(default)]
    pub payment_id: Option<String>,
    #[serde(default)]
    pub guardian_approved: bool,
}

/// Spend ledger for one member in one calendar month (UTC).
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Ledger {
    pub spent_cents: u64,
    pub txn_count: u32,
    pub day: String,
    pub day_txn_count: u32,
}

/// Per-member audit-chain head and counters, stored under `c:<did>`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Meta {
    pub seq: u64,
    pub head: String,
    pub next_hold_seq: u64,
}

impl Default for Meta {
    fn default() -> Self {
        Meta {
            seq: 0,
            head: CHAIN_GENESIS.to_string(),
            next_hold_seq: 0,
        }
    }
}

/// A pending hold: the guardian must approve this exact payment before it can
/// be charged.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Hold {
    pub amount_cents: u64,
    pub currency: String,
    pub merchant: String,
    pub category: String,
    pub created_at: u64,
    pub expires_at: u64,
}

impl Hold {
    fn matches(&self, r: &PaymentRequest) -> bool {
        self.amount_cents == r.amount_cents
            && self.currency == r.currency
            && self.merchant == r.merchant
            && self.category == r.category
    }
}

/// One hash-chained receipt. `canonical_body()` is the exact byte string the
/// chain hashes (fixed field order, no spaces):
///
/// `{"seq":N,"at":SECS,"verdict":"ALLOW|HOLD|BLOCK","amount_cents":N,"currency":"XXX","merchant":"slug","category":"slug","payment_id":"id"}`
///
/// `head = SHA-256(prev_head_hex_ascii + canonical_body)` as lowercase hex.
/// `payment_id` is `""` when the caller supplied none.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Receipt {
    pub seq: u64,
    pub at: u64,
    pub verdict: Verdict,
    pub amount_cents: u64,
    pub currency: String,
    pub merchant: String,
    pub category: String,
    pub payment_id: String,
    pub prev_head: String,
    pub head: String,
}

impl Receipt {
    pub fn canonical_body(&self) -> String {
        format!(
            "{{\"seq\":{},\"at\":{},\"verdict\":\"{}\",\"amount_cents\":{},\"currency\":\"{}\",\"merchant\":\"{}\",\"category\":\"{}\",\"payment_id\":\"{}\"}}",
            self.seq,
            self.at,
            self.verdict.as_str(),
            self.amount_cents,
            self.currency,
            self.merchant,
            self.category,
            self.payment_id
        )
    }
}

/// Seal the next receipt onto the chain: `head = sha256(prev_head + body)`.
#[allow(clippy::too_many_arguments)]
pub fn seal(
    prev_head: &str,
    seq: u64,
    at: u64,
    verdict: Verdict,
    amount_cents: u64,
    currency: &str,
    merchant: &str,
    category: &str,
    payment_id: &str,
) -> Receipt {
    let mut r = Receipt {
        seq,
        at,
        verdict,
        amount_cents,
        currency: currency.to_string(),
        merchant: merchant.to_string(),
        category: category.to_string(),
        payment_id: payment_id.to_string(),
        prev_head: prev_head.to_string(),
        head: String::new(),
    };
    let body = r.canonical_body();
    let mut input = Vec::with_capacity(prev_head.len() + body.len());
    input.extend_from_slice(prev_head.as_bytes());
    input.extend_from_slice(body.as_bytes());
    r.head = crate::sha256::sha256_hex(&input);
    r
}

/// Everything `evaluate` needs. All state comes from the vault map for the
/// subject in `calling_user_did`; nothing is taken from the payment input.
pub struct Check<'a> {
    pub policy: &'a Policy,
    pub ledger: &'a Ledger,
    pub hold: Option<&'a Hold>,
    pub req: &'a PaymentRequest,
    pub now_secs: u64,
    pub is_delegated: bool,
    pub already_executed: bool,
    pub next_hold_seq: u64,
}

/// What the contract should do after evaluating one payment.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Decision {
    pub verdict: Verdict,
    pub reasons: Vec<&'static str>,
    /// Resolved payment id: the caller's, or the minted `hold-<n>`.
    pub payment_id: Option<String>,
    /// Effective hold for a HOLD verdict (created, renewed, or the live one).
    pub hold: Option<Hold>,
    /// True when `hold` must be written to the vault.
    pub hold_write: bool,
    /// True when the stored hold (if any) must be deleted.
    pub delete_hold: bool,
    /// Some(ledger) when the payment was charged and the ledger advanced.
    pub ledger_after: Option<Ledger>,
    /// True when the payment was charged (sets the idempotency marker).
    pub executed: bool,
    pub next_hold_seq: u64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum VaultError {
    NoCallingUser,
    DelegatedCallerNotAllowed,
    InvalidPolicy(String),
    InvalidPayment(String),
    CorruptPolicy,
    CorruptState,
}

impl fmt::Display for VaultError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::NoCallingUser => f.write_str("no calling user: call this contract through an authenticated T3N session"),
            Self::DelegatedCallerNotAllowed => f.write_str("only the vault owner can do this for themselves; an agent cannot"),
            Self::InvalidPolicy(e) => write!(f, "invalid policy: {e}"),
            Self::InvalidPayment(e) => write!(f, "invalid payment: {e}"),
            Self::CorruptPolicy => f.write_str("stored policy could not be read"),
            Self::CorruptState => f.write_str("stored vault state could not be read"),
        }
    }
}

/// Caller helpers. `set-policy`, `status` and `forget` are self-only; `check-payment`
/// addresses the record of whoever is being acted for (`calling_user_did`, which
/// on a delegated call is the member, never the agent).
pub fn self_only_did(calling_user: Option<&[u8]>, is_delegated: bool) -> Result<String, VaultError> {
    let user = calling_user.ok_or(VaultError::NoCallingUser)?;
    if is_delegated {
        return Err(VaultError::DelegatedCallerNotAllowed);
    }
    Ok(hex::encode(user))
}

pub fn subject_did(calling_user: Option<&[u8]>) -> Result<String, VaultError> {
    calling_user.map(hex::encode).ok_or(VaultError::NoCallingUser)
}

pub fn policy_key(did_hex: &str) -> String {
    format!("{POLICY_PREFIX}{did_hex}")
}

pub fn chain_key(did_hex: &str) -> String {
    format!("{CHAIN_PREFIX}{did_hex}")
}

pub fn ledger_key(did_hex: &str, month: &str) -> String {
    format!("{LEDGER_PREFIX}{did_hex}:{month}")
}

pub fn hold_key(did_hex: &str, payment_id: &str) -> String {
    format!("{HOLD_PREFIX}{did_hex}:{payment_id}")
}

pub fn executed_key(did_hex: &str, payment_id: &str) -> String {
    format!("{EXECUTED_PREFIX}{did_hex}:{payment_id}")
}

pub fn subject_prefix(prefix: &str, did_hex: &str) -> String {
    format!("{prefix}{did_hex}:")
}

/// Exclusive upper bound for a `scan` over every key starting with `prefix`
/// (the last byte incremented, e.g. a trailing `:` becomes `;`).
pub fn prefix_end(prefix: &str) -> Vec<u8> {
    let mut b = prefix.as_bytes().to_vec();
    if let Some(last) = b.last_mut() {
        *last = last.saturating_add(1);
    }
    b
}

// ---------------------------------------------------------------------------
// Parsing / validation
// ---------------------------------------------------------------------------

pub fn parse_policy(bytes: &[u8]) -> Result<Policy, VaultError> {
    let p: Policy = serde_json::from_slice(bytes).map_err(|e| {
        VaultError::InvalidPolicy(format!("not a policy document (line {}, column {})", e.line(), e.column()))
    })?;
    validate_policy(&p)?;
    Ok(p)
}

/// Decode a policy read back from the vault map. A failure is a storage
/// problem, not an input problem, so it gets its own message.
pub fn load_policy(bytes: &[u8]) -> Result<Policy, VaultError> {
    serde_json::from_slice(bytes).map_err(|_| VaultError::CorruptPolicy)
}

pub fn validate_policy(p: &Policy) -> Result<(), VaultError> {
    let bad = |why: &str| Err(VaultError::InvalidPolicy(why.to_string()));
    if !is_currency(&p.currency) {
        return bad("currency must be a three-letter uppercase ISO 4217 code, e.g. GBP");
    }
    if p.hold_limit_cents == 0 || p.hold_limit_cents > MAX_AMOUNT_CENTS {
        return bad("hold_limit_cents must be between 1 and 1000000000000");
    }
    if p.auto_approve_cents > p.hold_limit_cents {
        return bad("auto_approve_cents must not exceed hold_limit_cents");
    }
    if p.monthly_limit_cents < p.hold_limit_cents || p.monthly_limit_cents > MAX_AMOUNT_CENTS {
        return bad("monthly_limit_cents must be at least hold_limit_cents and at most 1000000000000");
    }
    if p.allowed_categories.is_empty() || p.allowed_categories.len() > MAX_CATEGORIES {
        return bad("allowed_categories must list between 1 and 16 categories");
    }
    if !all_unique(&p.allowed_categories) {
        return bad("allowed_categories must not repeat a category");
    }
    if !p.allowed_categories.iter().all(|c| is_category(c)) {
        return bad("each category must be a lowercase slug such as groceries");
    }
    if let Some(list) = &p.allowed_merchants {
        if list.is_empty() || list.len() > MAX_MERCHANTS {
            return bad("allowed_merchants must list between 1 and 32 merchants");
        }
        if !all_unique(list) {
            return bad("allowed_merchants must not repeat a merchant");
        }
        if !list.iter().all(|m| is_merchant(m)) {
            return bad("each merchant must be a lowercase slug such as tesco");
        }
    }
    if p.blocked_merchants.len() > MAX_MERCHANTS {
        return bad("blocked_merchants may list at most 32 merchants");
    }
    if !all_unique(&p.blocked_merchants) {
        return bad("blocked_merchants must not repeat a merchant");
    }
    if !p.blocked_merchants.iter().all(|m| is_merchant(m)) {
        return bad("each blocked merchant must be a lowercase slug such as bet365");
    }
    if let Some(d) = p.daily_limit {
        if d == 0 || d > MAX_DAILY_LIMIT {
            return bad("daily_limit must be between 1 and 1000");
        }
    }
    if let Some(t) = p.hold_ttl_secs {
        if !(MIN_HOLD_TTL_SECS..=MAX_HOLD_TTL_SECS).contains(&t) {
            return bad("hold_ttl_secs must be between 60 and 604800");
        }
    }
    Ok(())
}

pub fn parse_payment(bytes: &[u8]) -> Result<PaymentRequest, VaultError> {
    let r: PaymentRequest = serde_json::from_slice(bytes).map_err(|e| {
        VaultError::InvalidPayment(format!("not a payment request (line {}, column {})", e.line(), e.column()))
    })?;
    validate_payment(&r)?;
    Ok(r)
}

pub fn validate_payment(r: &PaymentRequest) -> Result<(), VaultError> {
    let bad = |why: &str| Err(VaultError::InvalidPayment(why.to_string()));
    if r.amount_cents == 0 || r.amount_cents > MAX_AMOUNT_CENTS {
        return bad("amount_cents must be between 1 and 1000000000000");
    }
    if !is_currency(&r.currency) {
        return bad("currency must be a three-letter uppercase ISO 4217 code, e.g. GBP");
    }
    if !is_merchant(&r.merchant) {
        return bad("merchant must be a lowercase slug such as tesco");
    }
    if !is_category(&r.category) {
        return bad("category must be a lowercase slug such as groceries");
    }
    if let Some(id) = &r.payment_id {
        if !is_payment_id(id) {
            return bad("payment_id must be a lowercase slug of 1 to 64 characters");
        }
    }
    Ok(())
}

pub fn parse_ledger(bytes: &[u8]) -> Result<Ledger, VaultError> {
    serde_json::from_slice(bytes).map_err(|_| VaultError::CorruptState)
}

pub fn parse_meta(bytes: &[u8]) -> Result<Meta, VaultError> {
    let m: Meta = serde_json::from_slice(bytes).map_err(|_| VaultError::CorruptState)?;
    if m.head.len() != 64 || !m.head.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Err(VaultError::CorruptState);
    }
    Ok(m)
}

pub fn parse_hold(bytes: &[u8]) -> Result<Hold, VaultError> {
    serde_json::from_slice(bytes).map_err(|_| VaultError::CorruptState)
}

pub fn is_currency(s: &str) -> bool {
    s.len() == 3 && s.bytes().all(|b| b.is_ascii_uppercase())
}

pub fn is_merchant(s: &str) -> bool {
    slug_ok(s, MAX_MERCHANT_LEN, true)
}

pub fn is_category(s: &str) -> bool {
    slug_ok(s, MAX_CATEGORY_LEN, false)
}

pub fn is_payment_id(s: &str) -> bool {
    slug_ok(s, MAX_PAYMENT_ID_LEN, false)
}

fn slug_ok(s: &str, max: usize, allow_dot: bool) -> bool {
    let b = s.as_bytes();
    if b.is_empty() || b.len() > max {
        return false;
    }
    if !(b[0].is_ascii_lowercase() || b[0].is_ascii_digit()) {
        return false;
    }
    b.iter().all(|&c| {
        c.is_ascii_lowercase() || c.is_ascii_digit() || c == b'-' || c == b'_' || (allow_dot && c == b'.')
    })
}

fn all_unique(list: &[String]) -> bool {
    for (i, a) in list.iter().enumerate() {
        for b in &list[i + 1..] {
            if a == b {
                return false;
            }
        }
    }
    true
}

// ---------------------------------------------------------------------------
// The decision
// ---------------------------------------------------------------------------

fn blocked(reason: &'static str, payment_id: Option<String>, next_hold_seq: u64) -> Decision {
    Decision {
        verdict: Verdict::Block,
        reasons: vec![reason],
        payment_id,
        hold: None,
        hold_write: false,
        delete_hold: false,
        ledger_after: None,
        executed: false,
        next_hold_seq,
    }
}

fn charged(ledger: &Ledger, amount_cents: u64, today: &str) -> Ledger {
    let (day, day_txn_count) = if ledger.day == today {
        (ledger.day.clone(), ledger.day_txn_count.saturating_add(1))
    } else {
        (today.to_string(), 1)
    };
    Ledger {
        spent_cents: ledger.spent_cents.saturating_add(amount_cents),
        txn_count: ledger.txn_count.saturating_add(1),
        day,
        day_txn_count,
    }
}

/// Decide one payment. Hard policy rules first (each has its own reason code),
/// then the amount bands:
///
/// * `amount <= auto_approve_cents` -> ALLOW (`auto_approve`), ledger charged.
/// * `auto_approve_cents < amount <= hold_limit_cents`:
///     - no hold yet -> HOLD (`guardian_approval_required`), a pending hold is
///       created for this exact payment (expires after `hold_ttl_secs`).
///     - pending hold, live -> HOLD (`guardian_approval_required`); if a
///       delegated caller set `guardian_approved` the reason adds
///       `approval_requires_owner` and the verdict stays HOLD.
///     - pending hold, expired -> HOLD (`guardian_approval_required`,
///       `hold_expired`) with a refreshed expiry.
///     - the owner (non-delegated self-call) approves with `guardian_approved:
///       true` and the exact same details -> ALLOW (`guardian_approved`), the
///       ledger is charged and the hold consumed.
///     - a request whose details differ from the stored hold -> BLOCK
///       (`hold_mismatch`).
/// * `amount > hold_limit_cents` -> BLOCK (`amount_above_hold_limit`).
pub fn evaluate(c: &Check<'_>) -> Decision {
    let p = c.policy;
    let r = c.req;
    let today = day_string(c.now_secs);
    let ttl = p.hold_ttl_secs.unwrap_or(DEFAULT_HOLD_TTL_SECS);

    if r.currency != p.currency {
        return blocked("currency_mismatch", r.payment_id.clone(), c.next_hold_seq);
    }
    if p.blocked_merchants.iter().any(|m| m == &r.merchant) {
        return blocked("merchant_blocked", r.payment_id.clone(), c.next_hold_seq);
    }
    if let Some(list) = &p.allowed_merchants {
        if !list.iter().any(|m| m == &r.merchant) {
            return blocked("merchant_not_allowed", r.payment_id.clone(), c.next_hold_seq);
        }
    }
    if !p.allowed_categories.iter().any(|k| k == &r.category) {
        return blocked("category_not_allowed", r.payment_id.clone(), c.next_hold_seq);
    }
    if c.already_executed {
        return blocked("duplicate_payment", r.payment_id.clone(), c.next_hold_seq);
    }
    if r.amount_cents > p.hold_limit_cents {
        return blocked("amount_above_hold_limit", r.payment_id.clone(), c.next_hold_seq);
    }
    if c.ledger.spent_cents.saturating_add(r.amount_cents) > p.monthly_limit_cents {
        return blocked("monthly_limit_exceeded", r.payment_id.clone(), c.next_hold_seq);
    }
    if let Some(dl) = p.daily_limit {
        if c.ledger.day == today && c.ledger.day_txn_count >= dl {
            return blocked("daily_limit_reached", r.payment_id.clone(), c.next_hold_seq);
        }
    }

    // Auto-approve band.
    if r.amount_cents <= p.auto_approve_cents {
        return Decision {
            verdict: Verdict::Allow,
            reasons: vec!["auto_approve"],
            payment_id: r.payment_id.clone(),
            hold: None,
            hold_write: false,
            delete_hold: c.hold.is_some(),
            ledger_after: Some(charged(c.ledger, r.amount_cents, &today)),
            executed: true,
            next_hold_seq: c.next_hold_seq,
        };
    }

    // HOLD band: auto_approve_cents < amount <= hold_limit_cents.
    if let Some(h) = c.hold {
        if !h.matches(r) {
            return blocked("hold_mismatch", r.payment_id.clone(), c.next_hold_seq);
        }
        if h.expires_at <= c.now_secs {
            let renewed = Hold {
                amount_cents: r.amount_cents,
                currency: r.currency.clone(),
                merchant: r.merchant.clone(),
                category: r.category.clone(),
                created_at: c.now_secs,
                expires_at: c.now_secs.saturating_add(ttl),
            };
            return Decision {
                verdict: Verdict::Hold,
                reasons: vec!["guardian_approval_required", "hold_expired"],
                payment_id: r.payment_id.clone(),
                hold: Some(renewed),
                hold_write: true,
                delete_hold: false,
                ledger_after: None,
                executed: false,
                next_hold_seq: c.next_hold_seq,
            };
        }
        if r.guardian_approved && !c.is_delegated {
            return Decision {
                verdict: Verdict::Allow,
                reasons: vec!["guardian_approved"],
                payment_id: r.payment_id.clone(),
                hold: None,
                hold_write: false,
                delete_hold: true,
                ledger_after: Some(charged(c.ledger, r.amount_cents, &today)),
                executed: true,
                next_hold_seq: c.next_hold_seq,
            };
        }
        let mut reasons = vec!["guardian_approval_required"];
        if r.guardian_approved && c.is_delegated {
            reasons.push("approval_requires_owner");
        }
        return Decision {
            verdict: Verdict::Hold,
            reasons,
            payment_id: r.payment_id.clone(),
            hold: Some(h.clone()),
            hold_write: false,
            delete_hold: false,
            ledger_after: None,
            executed: false,
            next_hold_seq: c.next_hold_seq,
        };
    }

    // No hold yet: create a pending one for this exact payment.
    let (resolved, next_seq) = match &r.payment_id {
        Some(id) => (id.clone(), c.next_hold_seq),
        None => {
            let n = c.next_hold_seq.saturating_add(1);
            (format!("hold-{n}"), n)
        }
    };
    let hold = Hold {
        amount_cents: r.amount_cents,
        currency: r.currency.clone(),
        merchant: r.merchant.clone(),
        category: r.category.clone(),
        created_at: c.now_secs,
        expires_at: c.now_secs.saturating_add(ttl),
    };
    Decision {
        verdict: Verdict::Hold,
        reasons: vec!["guardian_approval_required"],
        payment_id: Some(resolved),
        hold: Some(hold),
        hold_write: true,
        delete_hold: false,
        ledger_after: None,
        executed: false,
        next_hold_seq: next_seq,
    }
}

// ---------------------------------------------------------------------------
// Time helpers (UTC, cluster timestamp seconds)
// ---------------------------------------------------------------------------

/// Civil date from days since 1970-01-01 (Howard Hinnant's algorithm).
pub fn civil_from_days(z: i64) -> (i64, u32, u32) {
    let z = z + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z.rem_euclid(146_097);
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = (doy - (153 * mp + 2) / 5 + 1) as u32;
    let m = if mp < 10 { mp + 3 } else { mp - 9 } as u32;
    let y = yoe + era * 400 + i64::from(m <= 2);
    (y, m, d)
}

pub fn day_string(secs: u64) -> String {
    let (y, m, d) = civil_from_days((secs / 86_400) as i64);
    format!("{y:04}-{m:02}-{d:02}")
}

pub fn month_string(secs: u64) -> String {
    let (y, m, _) = civil_from_days((secs / 86_400) as i64);
    format!("{y:04}-{m:02}")
}
