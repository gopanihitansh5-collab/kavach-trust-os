use kavach_vault::logic::*;
use kavach_vault::sha256::sha256_hex;

const POLICY: &[u8] = include_bytes!("../examples/policy.json");

/// Midnight UTC on a civil date, as cluster seconds.
fn at(y: i64, m: u32, d: u32) -> u64 {
    let mut days = 0i64;
    while civil_from_days(days) < (y, m, d) {
        days += 1;
    }
    (days * 86_400) as u64
}

fn day() -> u64 {
    at(2026, 12, 17)
}

fn policy() -> Policy {
    parse_policy(POLICY).expect("example policy is valid")
}

fn policy_with(patch: &str) -> Result<Policy, VaultError> {
    let mut v: serde_json::Value = serde_json::from_slice(POLICY).unwrap();
    let p: serde_json::Value = serde_json::from_str(patch).unwrap();
    for (k, val) in p.as_object().unwrap() {
        v[k] = val.clone();
    }
    parse_policy(&serde_json::to_vec(&v).unwrap())
}

fn pay(json: &str) -> PaymentRequest {
    parse_payment(json.as_bytes()).expect("valid payment")
}

fn run(p: &Policy, l: &Ledger, h: Option<&Hold>, r: &PaymentRequest, now: u64, delegated: bool) -> Decision {
    evaluate(&Check {
        policy: p,
        ledger: l,
        hold: h,
        req: r,
        now_secs: now,
        is_delegated: delegated,
        already_executed: false,
        next_hold_seq: 0,
    })
}

fn ledger(spent: u64, day: &str, day_count: u32) -> Ledger {
    Ledger {
        spent_cents: spent,
        txn_count: 0,
        day: day.to_string(),
        day_txn_count: day_count,
    }
}

fn school_hold() -> Hold {
    Hold {
        amount_cents: 4200,
        currency: "GBP".to_string(),
        merchant: "school-fees".to_string(),
        category: "education".to_string(),
        created_at: day(),
        expires_at: day() + 86_400,
    }
}

fn school_payment(extra: &str) -> PaymentRequest {
    pay(&format!(
        r#"{{"amount_cents":4200,"currency":"GBP","merchant":"school-fees","category":"education"{extra}}}"#
    ))
}

// ---------------------------------------------------------------------------
// Policy / payment validation
// ---------------------------------------------------------------------------

#[test]
fn example_policy_is_valid() {
    let p = policy();
    assert_eq!(p.currency, "GBP");
    assert_eq!(p.auto_approve_cents, 1500);
    assert_eq!(p.hold_limit_cents, 5000);
    assert_eq!(p.monthly_limit_cents, 25000);
    assert_eq!(p.allowed_categories.len(), 4);
    assert_eq!(p.allowed_merchants.as_ref().unwrap().len(), 5);
    assert_eq!(p.blocked_merchants.len(), 2);
    assert_eq!(p.daily_limit, Some(5));
    assert_eq!(p.hold_ttl_secs, Some(86_400));
}

#[test]
fn policy_validation_rejects_bad_documents() {
    assert!(policy_with(r#"{"currency":"gbp"}"#).is_err());
    assert!(policy_with(r#"{"currency":"GBPX"}"#).is_err());
    assert!(policy_with(r#"{"auto_approve_cents":6000}"#).is_err());
    assert!(policy_with(r#"{"hold_limit_cents":30000}"#).is_err());
    assert!(policy_with(r#"{"hold_limit_cents":0}"#).is_err());
    assert!(policy_with(r#"{"allowed_categories":[]}"#).is_err());
    assert!(policy_with(r#"{"allowed_categories":["Groceries"]}"#).is_err());
    assert!(policy_with(r#"{"allowed_categories":["groceries","groceries"]}"#).is_err());
    assert!(policy_with(r#"{"allowed_merchants":[]}"#).is_err());
    assert!(policy_with(r#"{"blocked_merchants":["bet365","bet365"]}"#).is_err());
    assert!(policy_with(r#"{"blocked_merchants":["Bet 365"]}"#).is_err());
    assert!(policy_with(r#"{"daily_limit":0}"#).is_err());
    assert!(policy_with(r#"{"daily_limit":1001}"#).is_err());
    assert!(policy_with(r#"{"hold_ttl_secs":5}"#).is_err());
    assert!(policy_with(r#"{"hold_ttl_secs":9999999}"#).is_err());
    assert!(policy_with(r#"{"unexpected":true}"#).is_err());
    assert!(policy_with(r#"{"allowed_categories":["groceries"],"auto_approve_cents":0}"#).is_ok());
}

#[test]
fn policy_errors_name_the_field_not_the_value() {
    let err = policy_with(r#"{"currency":"zzz"}"#).unwrap_err().to_string();
    assert!(err.contains("currency"), "{err}");
    assert!(!err.contains("zzz"), "error must not echo the value: {err}");
    let err = parse_policy(b"{\"currency\":\"GBP\"}").unwrap_err().to_string();
    assert!(!err.contains("GBP"), "serde detail must not echo a value: {err}");
}

#[test]
fn payment_validation_rejects_bad_requests() {
    let bad = |j: &str| parse_payment(j.as_bytes()).is_err();
    assert!(bad(r#"{"amount_cents":0,"currency":"GBP","merchant":"tesco","category":"groceries"}"#));
    assert!(bad(r#"{"amount_cents":100,"currency":"gbp","merchant":"tesco","category":"groceries"}"#));
    assert!(bad(r#"{"amount_cents":100,"currency":"GBP","merchant":"Tesco","category":"groceries"}"#));
    assert!(bad(r#"{"amount_cents":100,"currency":"GBP","merchant":"bad merchant","category":"groceries"}"#));
    assert!(bad(r#"{"amount_cents":100,"currency":"GBP","merchant":"tesco","category":"groceries!"}"#));
    assert!(bad(r#"{"amount_cents":100,"currency":"GBP","merchant":"tesco","category":"groceries","payment_id":"P-1"}"#));
    assert!(bad(r#"{"amount_cents":100,"currency":"GBP","merchant":"tesco","category":"groceries","payment_id":""}"#));
    assert!(bad(r#"{"amount_cents":100,"currency":"GBP","merchant":"tesco","category":"groceries","note":"x"}"#));
    assert!(bad(r#"{"amount_cents":100,"currency":"GBP","merchant":"tesco"}"#));
    let ok = pay(r#"{"amount_cents":1250,"currency":"GBP","merchant":"tesco","category":"groceries","payment_id":"p-1","guardian_approved":false}"#);
    assert_eq!(ok.amount_cents, 1250);
    assert_eq!(ok.payment_id.as_deref(), Some("p-1"));
    assert!(!ok.guardian_approved);
}

// ---------------------------------------------------------------------------
// Bands and hard rules
// ---------------------------------------------------------------------------

#[test]
fn auto_approve_allows_and_charges_the_ledger() {
    let p = policy();
    let r = pay(r#"{"amount_cents":1250,"currency":"GBP","merchant":"tesco","category":"groceries","payment_id":"p-1"}"#);
    let d = run(&p, &Ledger::default(), None, &r, day(), false);
    assert_eq!(d.verdict, Verdict::Allow);
    assert_eq!(d.reasons, vec!["auto_approve"]);
    let l = d.ledger_after.expect("charged");
    assert_eq!(l.spent_cents, 1250);
    assert_eq!(l.txn_count, 1);
    assert_eq!(l.day, "2026-12-17");
    assert_eq!(l.day_txn_count, 1);
    assert!(d.executed);
    assert!(d.hold.is_none());
    assert_eq!(d.payment_id.as_deref(), Some("p-1"));

    // The auto-approve boundary is inclusive.
    let edge = pay(r#"{"amount_cents":1500,"currency":"GBP","merchant":"tesco","category":"groceries"}"#);
    assert_eq!(run(&p, &Ledger::default(), None, &edge, day(), false).verdict, Verdict::Allow);
    let over = pay(r#"{"amount_cents":1501,"currency":"GBP","merchant":"tesco","category":"groceries"}"#);
    assert_eq!(run(&p, &Ledger::default(), None, &over, day(), false).verdict, Verdict::Hold);
}

#[test]
fn hard_rules_block_with_reason_codes() {
    let p = policy();
    let l = Ledger::default();
    let block = |j: &str| {
        let r = pay(j);
        let d = run(&p, &l, None, &r, day(), true);
        assert_eq!(d.verdict, Verdict::Block, "{j}");
        assert!(d.ledger_after.is_none());
        assert!(!d.executed);
        d.reasons
    };
    assert_eq!(
        block(r#"{"amount_cents":500,"currency":"USD","merchant":"tesco","category":"groceries"}"#),
        vec!["currency_mismatch"]
    );
    assert_eq!(
        block(r#"{"amount_cents":500,"currency":"GBP","merchant":"bet365","category":"groceries"}"#),
        vec!["merchant_blocked"]
    );
    assert_eq!(
        block(r#"{"amount_cents":500,"currency":"GBP","merchant":"amazon","category":"groceries"}"#),
        vec!["merchant_not_allowed"]
    );
    assert_eq!(
        block(r#"{"amount_cents":500,"currency":"GBP","merchant":"tesco","category":"gambling"}"#),
        vec!["category_not_allowed"]
    );
    assert_eq!(
        block(r#"{"amount_cents":5001,"currency":"GBP","merchant":"school-fees","category":"education"}"#),
        vec!["amount_above_hold_limit"]
    );
    // 5,000 is exactly the hold limit, so it is a HOLD, not a BLOCK.
    let at_limit = pay(r#"{"amount_cents":5000,"currency":"GBP","merchant":"school-fees","category":"education"}"#);
    let d = run(&p, &l, None, &at_limit, day(), true);
    assert_eq!(d.verdict, Verdict::Hold);
    assert_eq!(d.reasons, vec!["guardian_approval_required"]);
}

#[test]
fn monthly_limit_exact_boundary_and_over() {
    let p = policy(); // monthly 25000
    let r = pay(r#"{"amount_cents":1500,"currency":"GBP","merchant":"tesco","category":"groceries"}"#);
    // 23,500 + 1,500 == 25,000 -> allowed
    let d = run(&p, &ledger(23_500, "2026-12-17", 1), None, &r, day(), true);
    assert_eq!(d.verdict, Verdict::Allow);
    // 23,501 + 1,500 == 25,001 -> blocked
    let d = run(&p, &ledger(23_501, "2026-12-17", 1), None, &r, day(), true);
    assert_eq!(d.verdict, Verdict::Block);
    assert_eq!(d.reasons, vec!["monthly_limit_exceeded"]);
}

#[test]
fn daily_limit_counts_only_today() {
    let p = policy(); // daily 5
    let r = pay(r#"{"amount_cents":500,"currency":"GBP","merchant":"tesco","category":"groceries"}"#);
    let d = run(&p, &ledger(0, "2026-12-17", 5), None, &r, day(), true);
    assert_eq!(d.verdict, Verdict::Block);
    assert_eq!(d.reasons, vec!["daily_limit_reached"]);
    let d = run(&p, &ledger(0, "2026-12-17", 4), None, &r, day(), true);
    assert_eq!(d.verdict, Verdict::Allow);
    // Yesterday's count is stale: the day rolls over and the count restarts at 1.
    let d = run(&p, &ledger(0, "2026-12-16", 5), None, &r, day(), true);
    assert_eq!(d.verdict, Verdict::Allow);
    let l = d.ledger_after.unwrap();
    assert_eq!(l.day, "2026-12-17");
    assert_eq!(l.day_txn_count, 1);
    assert_eq!(l.txn_count, 1);
}

#[test]
fn duplicate_payment_is_blocked() {
    let p = policy();
    let r = pay(r#"{"amount_cents":500,"currency":"GBP","merchant":"tesco","category":"groceries","payment_id":"p-1"}"#);
    let d = evaluate(&Check {
        policy: &p,
        ledger: &Ledger::default(),
        hold: None,
        req: &r,
        now_secs: day(),
        is_delegated: true,
        already_executed: true,
        next_hold_seq: 0,
    });
    assert_eq!(d.verdict, Verdict::Block);
    assert_eq!(d.reasons, vec!["duplicate_payment"]);
}

// ---------------------------------------------------------------------------
// Holds: create, stay pending, expire, approve, mismatch
// ---------------------------------------------------------------------------

#[test]
fn hold_band_creates_a_hold_with_a_minted_id() {
    let p = policy();
    let r = school_payment("");
    let d = run(&p, &Ledger::default(), None, &r, day(), true);
    assert_eq!(d.verdict, Verdict::Hold);
    assert_eq!(d.reasons, vec!["guardian_approval_required"]);
    assert_eq!(d.payment_id.as_deref(), Some("hold-1"));
    assert_eq!(d.next_hold_seq, 1);
    assert!(d.hold_write);
    let h = d.hold.as_ref().unwrap();
    assert_eq!(h.amount_cents, 4200);
    assert_eq!(h.created_at, day());
    assert_eq!(h.expires_at, day() + 86_400);
    assert!(d.ledger_after.is_none());
    assert!(!d.executed);
}

#[test]
fn hold_band_keeps_a_caller_supplied_payment_id() {
    let p = policy();
    let r = school_payment(r#","payment_id":"school-1""#);
    let d = run(&p, &Ledger::default(), None, &r, day(), true);
    assert_eq!(d.verdict, Verdict::Hold);
    assert_eq!(d.payment_id.as_deref(), Some("school-1"));
    assert_eq!(d.next_hold_seq, 0);
    assert!(d.hold_write);
}

#[test]
fn pending_hold_stays_pending_and_an_agent_cannot_self_approve() {
    let p = policy();
    let h = school_hold();
    let plain = school_payment(r#","payment_id":"school-1""#);
    let d = run(&p, &Ledger::default(), Some(&h), &plain, day() + 10, true);
    assert_eq!(d.verdict, Verdict::Hold);
    assert_eq!(d.reasons, vec!["guardian_approval_required"]);
    assert!(!d.hold_write, "an unchanged pending hold is not rewritten");
    assert_eq!(d.hold.as_ref().unwrap(), &h);
    assert!(d.ledger_after.is_none());

    let sneaky = school_payment(r#","payment_id":"school-1","guardian_approved":true"#);
    let d = run(&p, &Ledger::default(), Some(&h), &sneaky, day() + 10, true);
    assert_eq!(d.verdict, Verdict::Hold, "a delegated caller cannot approve its own hold");
    assert_eq!(d.reasons, vec!["guardian_approval_required", "approval_requires_owner"]);
    assert!(!d.executed);
    assert!(d.ledger_after.is_none());
}

#[test]
fn owner_approval_charges_the_payment_and_consumes_the_hold() {
    let p = policy();
    let h = school_hold();
    let approved = school_payment(r#","payment_id":"school-1","guardian_approved":true"#);
    let d = run(&p, &Ledger::default(), Some(&h), &approved, day() + 10, false);
    assert_eq!(d.verdict, Verdict::Allow);
    assert_eq!(d.reasons, vec!["guardian_approved"]);
    assert!(d.delete_hold);
    assert!(d.executed);
    let l = d.ledger_after.unwrap();
    assert_eq!(l.spent_cents, 4200);
    assert_eq!(l.txn_count, 1);
}

#[test]
fn owner_approval_requires_the_exact_same_payment() {
    let p = policy();
    let h = school_hold();
    let different_amount = pay(
        r#"{"amount_cents":4300,"currency":"GBP","merchant":"school-fees","category":"education","payment_id":"school-1","guardian_approved":true}"#,
    );
    let d = run(&p, &Ledger::default(), Some(&h), &different_amount, day() + 10, false);
    assert_eq!(d.verdict, Verdict::Block);
    assert_eq!(d.reasons, vec!["hold_mismatch"]);
    assert!(!d.delete_hold);
    assert!(d.ledger_after.is_none());

    let different_merchant = pay(
        r#"{"amount_cents":4200,"currency":"GBP","merchant":"tesco","category":"education","payment_id":"school-1","guardian_approved":true}"#,
    );
    let d = run(&p, &Ledger::default(), Some(&h), &different_merchant, day() + 10, false);
    assert_eq!(d.verdict, Verdict::Block);
    assert_eq!(d.reasons, vec!["hold_mismatch"]);
}

#[test]
fn expired_hold_is_renewed_on_the_next_check() {
    let p = policy();
    let h = school_hold(); // expires at day() + 86_400
    let r = school_payment(r#","payment_id":"school-1""#);

    // One second before expiry: still the live pending hold.
    let d = run(&p, &Ledger::default(), Some(&h), &r, h.expires_at - 1, true);
    assert_eq!(d.verdict, Verdict::Hold);
    assert_eq!(d.reasons, vec!["guardian_approval_required"]);
    assert!(!d.hold_write);

    // At expiry: HOLD again with a refreshed window.
    let d = run(&p, &Ledger::default(), Some(&h), &r, h.expires_at, true);
    assert_eq!(d.verdict, Verdict::Hold);
    assert_eq!(d.reasons, vec!["guardian_approval_required", "hold_expired"]);
    assert!(d.hold_write);
    let nh = d.hold.unwrap();
    assert_eq!(nh.created_at, h.expires_at);
    assert_eq!(nh.expires_at, h.expires_at + 86_400);
}

#[test]
fn an_approved_hold_still_checks_the_monthly_budget() {
    let p = policy(); // monthly 25000
    let h = school_hold();
    let approved = school_payment(r#","payment_id":"school-1","guardian_approved":true"#);
    let d = run(&p, &ledger(24_000, "2026-12-17", 1), Some(&h), &approved, day() + 10, false);
    assert_eq!(d.verdict, Verdict::Block);
    assert_eq!(d.reasons, vec!["monthly_limit_exceeded"]);
    assert!(!d.delete_hold);
    assert!(d.ledger_after.is_none());
}

#[test]
fn auto_band_payment_clears_a_stale_hold() {
    let p = policy();
    let h = school_hold();
    let r = pay(r#"{"amount_cents":1250,"currency":"GBP","merchant":"tesco","category":"groceries","payment_id":"school-1"}"#);
    let d = run(&p, &Ledger::default(), Some(&h), &r, day(), true);
    assert_eq!(d.verdict, Verdict::Allow);
    assert!(d.delete_hold);
}

// ---------------------------------------------------------------------------
// Caller rules, keys, time, chain
// ---------------------------------------------------------------------------

#[test]
fn caller_rules_are_enforced_by_the_helpers() {
    let user = [0x11u8; 20];
    assert_eq!(self_only_did(Some(&user), true), Err(VaultError::DelegatedCallerNotAllowed));
    assert_eq!(self_only_did(None, false), Err(VaultError::NoCallingUser));
    assert_eq!(self_only_did(Some(&user), false), Ok("11".repeat(20)));
    assert_eq!(subject_did(Some(&user)), Ok("11".repeat(20)));
    assert_eq!(subject_did(None), Err(VaultError::NoCallingUser));
}

#[test]
fn keys_are_scoped_by_the_subject_did() {
    let did = "aa".repeat(20);
    assert_eq!(policy_key(&did), format!("p:{did}"));
    assert_eq!(chain_key(&did), format!("c:{did}"));
    assert_eq!(ledger_key(&did, "2026-12"), format!("l:{did}:2026-12"));
    assert_eq!(hold_key(&did, "school-1"), format!("h:{did}:school-1"));
    assert_eq!(executed_key(&did, "school-1"), format!("e:{did}:school-1"));
    assert_eq!(subject_prefix(LEDGER_PREFIX, &did), format!("l:{did}:"));
    assert_eq!(prefix_end(&format!("l:{did}:")), format!("l:{did};").into_bytes());
    assert_eq!(prefix_end("p:"), b"p;".to_vec());
}

#[test]
fn day_and_month_boundaries_are_utc() {
    let last_2026 = at(2026, 12, 31) + 86_399;
    assert_eq!(day_string(last_2026), "2026-12-31");
    assert_eq!(month_string(last_2026), "2026-12");
    let first_2027 = last_2026 + 1;
    assert_eq!(first_2027, 1_798_761_600);
    assert_eq!(day_string(first_2027), "2027-01-01");
    assert_eq!(month_string(first_2027), "2027-01");
    assert_eq!(day_string(day()), "2026-12-17");
    assert_eq!(month_string(day()), "2026-12");
}

#[test]
fn sha256_matches_fips_test_vectors() {
    assert_eq!(sha256_hex(b""), "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
    assert_eq!(sha256_hex(b"abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    assert_eq!(
        sha256_hex(b"abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq"),
        "248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1"
    );
    // 56-byte input crosses the padding block boundary.
    assert_eq!(sha256_hex(b"a".repeat(56).as_slice()), "b35439a4ac6f0948b6d6f9e3c6af0f5f590ce20f1bde7090ef7970686ec6738a");
}

#[test]
fn receipts_seal_and_chain() {
    let r1 = seal(CHAIN_GENESIS, 1, 1000, Verdict::Allow, 1250, "GBP", "tesco", "groceries", "p-1");
    assert_eq!(r1.prev_head, CHAIN_GENESIS);
    assert_eq!(
        r1.canonical_body(),
        r#"{"seq":1,"at":1000,"verdict":"ALLOW","amount_cents":1250,"currency":"GBP","merchant":"tesco","category":"groceries","payment_id":"p-1"}"#
    );
    assert_eq!(
        r1.head,
        sha256_hex(format!("{}{}", CHAIN_GENESIS, r1.canonical_body()).as_bytes())
    );

    let r2 = seal(&r1.head, 2, 1010, Verdict::Hold, 4200, "GBP", "school-fees", "education", "school-1");
    assert_eq!(r2.prev_head, r1.head);
    assert_eq!(
        r2.head,
        sha256_hex(format!("{}{}", r1.head, r2.canonical_body()).as_bytes())
    );
    assert_ne!(r1.head, r2.head);

    // Tampering with any field changes the canonical body, so the head no longer matches.
    let mut tampered = r1.clone();
    tampered.amount_cents = 1251;
    assert_ne!(tampered.canonical_body(), r1.canonical_body());
    assert_ne!(
        sha256_hex(format!("{}{}", CHAIN_GENESIS, tampered.canonical_body()).as_bytes()),
        r1.head
    );
}

#[test]
fn empty_payment_id_serialises_as_empty_string_in_the_body() {
    let r = seal(CHAIN_GENESIS, 3, 5, Verdict::Block, 500, "GBP", "bet365", "groceries", "");
    assert!(r.canonical_body().ends_with(r#""payment_id":""}"#), "{}", r.canonical_body());
}

#[test]
fn stored_state_parsers_reject_corruption() {
    let p = policy();
    let bytes = serde_json::to_vec(&p).unwrap();
    assert_eq!(load_policy(&bytes).unwrap(), p);
    assert_eq!(load_policy(b"not json"), Err(VaultError::CorruptPolicy));

    let meta = Meta::default();
    assert_eq!(meta.head, CHAIN_GENESIS);
    let mb = serde_json::to_vec(&meta).unwrap();
    assert_eq!(parse_meta(&mb).unwrap(), meta);
    assert_eq!(parse_meta(br#"{"seq":1,"head":"abc","next_hold_seq":0}"#), Err(VaultError::CorruptState));

    let l = Ledger { spent_cents: 10, txn_count: 1, day: "2026-12-17".to_string(), day_txn_count: 1 };
    assert_eq!(parse_ledger(&serde_json::to_vec(&l).unwrap()).unwrap(), l);
    assert_eq!(parse_ledger(b"{}"), Err(VaultError::CorruptState));
}

#[test]
fn decisions_never_carry_policy_values() {
    let p = policy();
    let r = pay(r#"{"amount_cents":9999,"currency":"GBP","merchant":"tesco","category":"groceries"}"#);
    let d = run(&p, &Ledger::default(), None, &r, day(), true);
    let text = format!("{:?}", d.reasons);
    for value in ["1500", "5000", "25000", "GBP"] {
        assert!(!text.contains(value), "{value} leaked into reasons {text}");
    }
    assert_eq!(d.reasons, vec!["amount_above_hold_limit"]);
}
