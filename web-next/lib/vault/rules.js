/* The family vault's rules, for practice mode, tests and the rule tester.
   A JavaScript port of the Rust contract `pausevault` 0.1.1 (kavach-vault, contract/src/logic.rs).
   tests/vault.test.mjs replays a scenario recorded from the Rust code and compares every reply.
   This is not a security boundary: in live mode the contract inside the Terminal 3 enclave decides. */
import { GENESIS, computeHead } from './receipts.js';
import { VaultError } from './errors.js';
export const DEFAULT_HOLD_TTL_SECS = 86_400;
export const MIN_HOLD_TTL_SECS = 60;
export const MAX_HOLD_TTL_SECS = 7 * 86_400;
export const MAX_AMOUNT_CENTS = 1_000_000_000_000;
export const MAX_MERCHANTS = 32;
export const MAX_CATEGORIES = 16;
export const MAX_DAILY_LIMIT = 1_000;
export const MAX_MERCHANT_LEN = 64;
export const MAX_CATEGORY_LEN = 32;
export const MAX_PAYMENT_ID_LEN = 64;
const POLICY_FIELDS = new Set([
    "currency",
    "auto_approve_cents",
    "hold_limit_cents",
    "monthly_limit_cents",
    "allowed_categories",
    "allowed_merchants",
    "blocked_merchants",
    "daily_limit",
    "hold_ttl_secs",
]);
const PAYMENT_FIELDS = new Set([
    "amount_cents",
    "currency",
    "merchant",
    "category",
    "payment_id",
    "guardian_approved",
]);
// ---------------------------------------------------------------------------
// Validation (ported 1:1 from contract/src/logic.rs)
// ---------------------------------------------------------------------------
function isCurrency(s) {
    return typeof s === "string" && /^[A-Z]{3}$/.test(s);
}
function isMerchant(s) {
    return slugOk(s, MAX_MERCHANT_LEN, true);
}
function isCategory(s) {
    return slugOk(s, MAX_CATEGORY_LEN, false);
}
function isPaymentId(s) {
    return slugOk(s, MAX_PAYMENT_ID_LEN, false);
}
function slugOk(s, max, allowDot) {
    if (typeof s !== "string" || s.length === 0 || s.length > max)
        return false;
    if (!/^[a-z0-9]/.test(s))
        return false;
    return (allowDot ? /^[a-z0-9._-]+$/ : /^[a-z0-9_-]+$/).test(s);
}
function invalidPolicy(why) {
    return new VaultError("invalid_policy", `invalid policy: ${why}`);
}
function invalidPayment(why) {
    return new VaultError("invalid_payment", `invalid payment: ${why}`);
}
function isUint(v) {
    return typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= Number.MAX_SAFE_INTEGER;
}
function unknownFields(raw, allowed) {
    return Object.keys(raw).filter((k) => !allowed.has(k));
}
/** Validate + normalize a policy exactly like the Rust `parse_policy`/`validate_policy`. */
export function parsePolicy(input) {
    if (input === null || typeof input !== "object" || Array.isArray(input)) {
        throw invalidPolicy("not a policy document");
    }
    const raw = input;
    const extra = unknownFields(raw, POLICY_FIELDS);
    if (extra.length > 0)
        throw invalidPolicy(`not a policy document (unknown field \`${extra[0]}\`)`);
    const currency = raw.currency;
    if (!isCurrency(currency)) {
        throw invalidPolicy("currency must be a three-letter uppercase ISO 4217 code, e.g. GBP");
    }
    const holdLimit = raw.hold_limit_cents;
    if (!isUint(holdLimit) || holdLimit === 0 || holdLimit > MAX_AMOUNT_CENTS) {
        throw invalidPolicy("hold_limit_cents must be between 1 and 1000000000000");
    }
    const autoApprove = raw.auto_approve_cents;
    if (!isUint(autoApprove)) {
        throw invalidPolicy("auto_approve_cents must be an unsigned integer");
    }
    if (autoApprove > holdLimit) {
        throw invalidPolicy("auto_approve_cents must not exceed hold_limit_cents");
    }
    const monthlyLimit = raw.monthly_limit_cents;
    if (!isUint(monthlyLimit) || monthlyLimit < holdLimit || monthlyLimit > MAX_AMOUNT_CENTS) {
        throw invalidPolicy("monthly_limit_cents must be at least hold_limit_cents and at most 1000000000000");
    }
    const cats = raw.allowed_categories;
    if (!Array.isArray(cats) || cats.length === 0 || cats.length > MAX_CATEGORIES) {
        throw invalidPolicy("allowed_categories must list between 1 and 16 categories");
    }
    if (new Set(cats).size !== cats.length) {
        throw invalidPolicy("allowed_categories must not repeat a category");
    }
    if (!cats.every((c) => isCategory(c))) {
        throw invalidPolicy("each category must be a lowercase slug such as groceries");
    }
    let allowedMerchants;
    if (raw.allowed_merchants !== undefined) {
        const list = raw.allowed_merchants;
        if (!Array.isArray(list) || list.length === 0 || list.length > MAX_MERCHANTS) {
            throw invalidPolicy("allowed_merchants must list between 1 and 32 merchants");
        }
        if (new Set(list).size !== list.length) {
            throw invalidPolicy("allowed_merchants must not repeat a merchant");
        }
        if (!list.every((m) => isMerchant(m))) {
            throw invalidPolicy("each merchant must be a lowercase slug such as tesco");
        }
        allowedMerchants = [...list];
    }
    let blockedMerchants = [];
    if (raw.blocked_merchants !== undefined) {
        const list = raw.blocked_merchants;
        if (!Array.isArray(list) || list.length > MAX_MERCHANTS) {
            throw invalidPolicy("blocked_merchants may list at most 32 merchants");
        }
        if (new Set(list).size !== list.length) {
            throw invalidPolicy("blocked_merchants must not repeat a merchant");
        }
        if (!list.every((m) => isMerchant(m))) {
            throw invalidPolicy("each blocked merchant must be a lowercase slug such as bet365");
        }
        blockedMerchants = [...list];
    }
    let dailyLimit;
    if (raw.daily_limit !== undefined) {
        const d = raw.daily_limit;
        if (!isUint(d) || d === 0 || d > MAX_DAILY_LIMIT) {
            throw invalidPolicy("daily_limit must be between 1 and 1000");
        }
        dailyLimit = d;
    }
    let holdTtl;
    if (raw.hold_ttl_secs !== undefined) {
        const t = raw.hold_ttl_secs;
        if (!isUint(t) || t < MIN_HOLD_TTL_SECS || t > MAX_HOLD_TTL_SECS) {
            throw invalidPolicy("hold_ttl_secs must be between 60 and 604800");
        }
        holdTtl = t;
    }
    const policy = {
        currency,
        auto_approve_cents: autoApprove,
        hold_limit_cents: holdLimit,
        monthly_limit_cents: monthlyLimit,
        allowed_categories: [...cats],
    };
    if (allowedMerchants !== undefined)
        policy.allowed_merchants = allowedMerchants;
    if (blockedMerchants.length > 0)
        policy.blocked_merchants = blockedMerchants;
    if (dailyLimit !== undefined)
        policy.daily_limit = dailyLimit;
    if (holdTtl !== undefined)
        policy.hold_ttl_secs = holdTtl;
    return policy;
}
export function parsePayment(input) {
    if (input === null || typeof input !== "object" || Array.isArray(input)) {
        throw invalidPayment("not a payment request");
    }
    const raw = input;
    const extra = unknownFields(raw, PAYMENT_FIELDS);
    if (extra.length > 0)
        throw invalidPayment(`not a payment request (unknown field \`${extra[0]}\`)`);
    const amount = raw.amount_cents;
    if (!isUint(amount) || amount === 0 || amount > MAX_AMOUNT_CENTS) {
        throw invalidPayment("amount_cents must be between 1 and 1000000000000");
    }
    if (!isCurrency(raw.currency)) {
        throw invalidPayment("currency must be a three-letter uppercase ISO 4217 code, e.g. GBP");
    }
    if (!isMerchant(raw.merchant)) {
        throw invalidPayment("merchant must be a lowercase slug such as tesco");
    }
    if (!isCategory(raw.category)) {
        throw invalidPayment("category must be a lowercase slug such as groceries");
    }
    if (raw.payment_id !== undefined && !isPaymentId(raw.payment_id)) {
        throw invalidPayment("payment_id must be a lowercase slug of 1 to 64 characters");
    }
    if (raw.guardian_approved !== undefined && typeof raw.guardian_approved !== "boolean") {
        throw invalidPayment("guardian_approved must be a boolean");
    }
    const payment = {
        amount_cents: amount,
        currency: raw.currency,
        merchant: raw.merchant,
        category: raw.category,
    };
    if (raw.payment_id !== undefined)
        payment.payment_id = raw.payment_id;
    if (raw.guardian_approved === true)
        payment.guardian_approved = true;
    return payment;
}
function freshMeta() {
    return { seq: 0, head: GENESIS, next_hold_seq: 0 };
}
function freshLedger() {
    return { spent_cents: 0, txn_count: 0, day: "", day_txn_count: 0 };
}
function blocked(reason, paymentId, nextHoldSeq) {
    return {
        verdict: "BLOCK",
        reasons: [reason],
        payment_id: paymentId,
        hold: null,
        hold_write: false,
        delete_hold: false,
        ledger_after: null,
        executed: false,
        next_hold_seq: nextHoldSeq,
    };
}
function charged(ledger, amountCents, today) {
    const sameDay = ledger.day === today;
    return {
        spent_cents: ledger.spent_cents + amountCents,
        txn_count: ledger.txn_count + 1,
        day: sameDay ? ledger.day : today,
        day_txn_count: sameDay ? ledger.day_txn_count + 1 : 1,
    };
}
function holdMatches(h, r) {
    return (h.amount_cents === r.amount_cents &&
        h.currency === r.currency &&
        h.merchant === r.merchant &&
        h.category === r.category);
}
/** Port of `logic::evaluate`. Order of rules is part of the contract. */
function evaluate(c) {
    const p = c.policy;
    const r = c.req;
    const today = dayString(c.now);
    const ttl = p.hold_ttl_secs ?? DEFAULT_HOLD_TTL_SECS;
    const pid = r.payment_id ?? null;
    if (r.currency !== p.currency)
        return blocked("currency_mismatch", pid, c.next_hold_seq);
    if ((p.blocked_merchants ?? []).includes(r.merchant))
        return blocked("merchant_blocked", pid, c.next_hold_seq);
    if (p.allowed_merchants !== undefined && !p.allowed_merchants.includes(r.merchant)) {
        return blocked("merchant_not_allowed", pid, c.next_hold_seq);
    }
    if (!p.allowed_categories.includes(r.category))
        return blocked("category_not_allowed", pid, c.next_hold_seq);
    if (c.already_executed)
        return blocked("duplicate_payment", pid, c.next_hold_seq);
    if (r.amount_cents > p.hold_limit_cents)
        return blocked("amount_above_hold_limit", pid, c.next_hold_seq);
    if (c.ledger.spent_cents + r.amount_cents > p.monthly_limit_cents) {
        return blocked("monthly_limit_exceeded", pid, c.next_hold_seq);
    }
    if (p.daily_limit !== undefined && c.ledger.day === today && c.ledger.day_txn_count >= p.daily_limit) {
        return blocked("daily_limit_reached", pid, c.next_hold_seq);
    }
    // Auto-approve band.
    if (r.amount_cents <= p.auto_approve_cents) {
        return {
            verdict: "ALLOW",
            reasons: ["auto_approve"],
            payment_id: pid,
            hold: null,
            hold_write: false,
            delete_hold: c.hold !== null,
            ledger_after: charged(c.ledger, r.amount_cents, today),
            executed: true,
            next_hold_seq: c.next_hold_seq,
        };
    }
    // HOLD band: auto_approve_cents < amount <= hold_limit_cents.
    if (c.hold !== null) {
        const h = c.hold;
        if (!holdMatches(h, r))
            return blocked("hold_mismatch", pid, c.next_hold_seq);
        if (h.expires_at <= c.now) {
            const renewed = {
                amount_cents: r.amount_cents,
                currency: r.currency,
                merchant: r.merchant,
                category: r.category,
                created_at: c.now,
                expires_at: c.now + ttl,
            };
            return {
                verdict: "HOLD",
                reasons: ["guardian_approval_required", "hold_expired"],
                payment_id: pid,
                hold: renewed,
                hold_write: true,
                delete_hold: false,
                ledger_after: null,
                executed: false,
                next_hold_seq: c.next_hold_seq,
            };
        }
        if (r.guardian_approved && !c.is_delegated) {
            return {
                verdict: "ALLOW",
                reasons: ["guardian_approved"],
                payment_id: pid,
                hold: null,
                hold_write: false,
                delete_hold: true,
                ledger_after: charged(c.ledger, r.amount_cents, today),
                executed: true,
                next_hold_seq: c.next_hold_seq,
            };
        }
        const reasons = ["guardian_approval_required"];
        if (r.guardian_approved && c.is_delegated)
            reasons.push("approval_requires_owner");
        return {
            verdict: "HOLD",
            reasons,
            payment_id: pid,
            hold: h,
            hold_write: false,
            delete_hold: false,
            ledger_after: null,
            executed: false,
            next_hold_seq: c.next_hold_seq,
        };
    }
    // No hold yet: create a pending one for this exact payment.
    let resolved;
    let nextSeq = c.next_hold_seq;
    if (r.payment_id !== undefined) {
        resolved = r.payment_id;
    }
    else {
        nextSeq = c.next_hold_seq + 1;
        resolved = `hold-${nextSeq}`;
    }
    const created = {
        amount_cents: r.amount_cents,
        currency: r.currency,
        merchant: r.merchant,
        category: r.category,
        created_at: c.now,
        expires_at: c.now + ttl,
    };
    return {
        verdict: "HOLD",
        reasons: ["guardian_approval_required"],
        payment_id: resolved,
        hold: created,
        hold_write: true,
        delete_hold: false,
        ledger_after: null,
        executed: false,
        next_hold_seq: nextSeq,
    };
}
function seal(prevHead, seq, at, verdict, amountCents, currency, merchant, category, paymentId) {
    const r = {
        seq,
        at,
        verdict,
        amount_cents: amountCents,
        currency,
        merchant,
        category,
        payment_id: paymentId,
        prev_head: prevHead,
        head: "",
    };
    r.head = computeHead(prevHead, r);
    return r;
}
// ---------------------------------------------------------------------------
// Time helpers (UTC, matching logic.rs)
// ---------------------------------------------------------------------------
export function dayString(secs) {
    return new Date(secs * 1000).toISOString().slice(0, 10);
}
export function monthString(secs) {
    return new Date(secs * 1000).toISOString().slice(0, 7);
}
export class MockVaultWorld {
    clock;
    members = new Map();
    constructor(opts = {}) {
        this.clock = opts.clock ?? (() => Math.floor(Date.now() / 1000));
    }
    /** The guardian's own view (self-calls: set-policy, status, forget, approve). */
    owner(memberId = "household") {
        return new MockVaultInvoker(this, memberId, "owner");
    }
    /** The delegated payment agent's view (check-payment only). */
    agent(memberId = "household") {
        return new MockVaultInvoker(this, memberId, "agent");
    }
    /** @internal */
    member(memberId) {
        let m = this.members.get(memberId);
        if (!m) {
            m = {
                meta: freshMeta(),
                metaWritten: false,
                ledgers: new Map(),
                holds: new Map(),
                executed: new Set(),
                legacyRow: false,
            };
            this.members.set(memberId, m);
        }
        return m;
    }
    /** @internal — seed the 0.1.0 legacy row to test `forget` cleanup. */
    seedLegacyRow(memberId = "household") {
        this.member(memberId).legacyRow = true;
    }
}
class MockVaultInvoker {
    world;
    memberId;
    role;
    constructor(world, memberId, role) {
        this.world = world;
        this.memberId = memberId;
        this.role = role;
    }
    async invoke(fn, input) {
        if (this.role === "agent" && fn !== "check-payment") {
            throw new VaultError("function_not_delegated", "function_not_delegated: agent may only call check-payment");
        }
        switch (fn) {
            case "set-policy":
                return this.setPolicy(input);
            case "check-payment":
                return this.checkPayment(input);
            case "status":
                return this.status();
            case "forget":
                return this.forget();
            default:
                throw new VaultError("unknown_function", `unknown function: ${String(fn)}`);
        }
    }
    setPolicy(input) {
        const policy = parsePolicy(input);
        this.world.member(this.memberId).policy = policy;
        return { policy_set: true, custom: { vault_op: "set-policy" } };
    }
    checkPayment(input) {
        const state = this.world.member(this.memberId);
        const now = this.world.clock();
        const payment = parsePayment(input);
        if (state.policy === undefined) {
            return {
                verdict: "BLOCK",
                reasons: ["no_policy"],
                payment_id: payment.payment_id ?? null,
                hold: null,
                receipt: null,
                custom: { vault_op: "check-payment", verdict: "BLOCK", reason: "no_policy" },
            };
        }
        const policy = state.policy;
        const month = monthString(now);
        const ledger = state.ledgers.get(month) ?? freshLedger();
        const meta = state.meta;
        const hold = payment.payment_id !== undefined ? state.holds.get(payment.payment_id) ?? null : null;
        const alreadyExecuted = payment.payment_id !== undefined ? state.executed.has(payment.payment_id) : false;
        const decision = evaluate({
            policy,
            ledger,
            hold,
            req: payment,
            now,
            is_delegated: this.role === "agent",
            already_executed: alreadyExecuted,
            next_hold_seq: meta.next_hold_seq,
        });
        const resolvedPid = decision.payment_id ?? "";
        const receipt = seal(meta.head, meta.seq + 1, now, decision.verdict, payment.amount_cents, payment.currency, payment.merchant, payment.category, resolvedPid);
        state.meta = { seq: receipt.seq, head: receipt.head, next_hold_seq: decision.next_hold_seq };
        state.metaWritten = true;
        if (decision.ledger_after !== null)
            state.ledgers.set(month, decision.ledger_after);
        if (decision.hold_write && decision.hold !== null)
            state.holds.set(resolvedPid, decision.hold);
        if (decision.delete_hold && resolvedPid !== "")
            state.holds.delete(resolvedPid);
        if (decision.executed && resolvedPid !== "")
            state.executed.add(resolvedPid);
        const holdJson = decision.verdict === "HOLD" && decision.hold !== null
            ? {
                amount_cents: decision.hold.amount_cents,
                expires_at: decision.hold.expires_at,
                merchant: decision.hold.merchant,
                category: decision.hold.category,
            }
            : null;
        return {
            verdict: decision.verdict,
            reasons: decision.reasons,
            payment_id: resolvedPid === "" ? null : resolvedPid,
            hold: holdJson,
            receipt: receiptJson(receipt),
            custom: {
                vault_op: "check-payment",
                verdict: decision.verdict,
                reason: decision.reasons[0] ?? "none",
            },
        };
    }
    status() {
        const state = this.world.member(this.memberId);
        const now = this.world.clock();
        const month = monthString(now);
        const ledger = state.ledgers.get(month) ?? freshLedger();
        const policy = state.policy ?? null;
        const remaining = policy === null ? null : Math.max(0, policy.monthly_limit_cents - ledger.spent_cents);
        return {
            has_policy: policy !== null,
            policy,
            month,
            spent_cents: ledger.spent_cents,
            txn_count: ledger.txn_count,
            day: ledger.day,
            day_txn_count: ledger.day_txn_count,
            monthly_remaining_cents: remaining,
            chain: { seq: state.meta.seq, head: state.meta.head },
            custom: { vault_op: "status" },
        };
    }
    forget() {
        const state = this.world.member(this.memberId);
        let deleted = 0;
        if (state.policy !== undefined)
            deleted += 1;
        if (state.metaWritten)
            deleted += 1;
        if (state.legacyRow)
            deleted += 1;
        deleted += state.ledgers.size;
        deleted += state.holds.size;
        deleted += state.executed.size;
        state.policy = undefined;
        state.meta = freshMeta();
        state.metaWritten = false;
        state.ledgers.clear();
        state.holds.clear();
        state.executed.clear();
        state.legacyRow = false;
        return { deleted, complete: true, custom: { vault_op: "forget" } };
    }
}
/** Strip the internal created_at/currency so receipts look exactly like the contract reply. */
function receiptJson(r) {
    return {
        seq: r.seq,
        at: r.at,
        verdict: r.verdict,
        amount_cents: r.amount_cents,
        currency: r.currency,
        merchant: r.merchant,
        category: r.category,
        payment_id: r.payment_id,
        prev_head: r.prev_head,
        head: r.head,
    };
}
