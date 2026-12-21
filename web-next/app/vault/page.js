'use client';
import { useEffect, useRef, useState } from 'react';
import Icon from '@/components/Icon';
import PageHeader from '@/components/ui/PageHeader';
import Confirm from '@/components/ui/Confirm';
import { openPracticeVault, reasonText, slug } from '@/lib/vault/session';
import './vault.css';

const KINDS = ['groceries', 'food', 'bills', 'transport', 'health', 'education', 'family'];
const START = { auto: '1000', ask: '10000', month: '30000', daily: '5', kinds: ['groceries', 'food', 'bills', 'transport', 'health'], blocked: 'gift cards, crypto exchange' };
const VERDICT = { ALLOW: ['is-ok', 'shield-check', 'Allowed'], HOLD: ['is-amber', 'clock', 'Waiting for you'], BLOCK: ['is-red', 'shield-alert', 'Blocked'] };
const inr = (paise) => '₹' + (paise / 100).toLocaleString('en-IN');
const paise = (rupees) => Math.round(Number(rupees) * 100);
const fromPolicy = (p) => ({ auto: String(p.auto_approve_cents / 100), ask: String(p.hold_limit_cents / 100), month: String(p.monthly_limit_cents / 100), daily: String(p.daily_limit || ''), kinds: p.allowed_categories, blocked: (p.blocked_merchants || []).map((m) => m.replaceAll('-', ' ')).join(', ') });

/* The contract's messages name its fields; people see the names used on this form. */
const plain = (m) => m.replace(/^invalid (policy|payment): /, '').replace('auto_approve_cents must not exceed hold_limit_cents', '“Pay without asking” cannot be more than “Most per payment”.')
  .replace(/monthly_limit_cents must be at least.*/, '“Most per month” cannot be less than “Most per payment”.').replace(/hold_limit_cents must be.*/, '“Most per payment” must be more than zero.')
  .replace(/daily_limit must be.*/, 'Payments per day must be between 1 and 1,000.').replace(/allowed_categories must.*/, 'Choose at least one kind of spending.').replace(/amount_cents must be.*/, 'Enter an amount.').replace(/merchant must be.*/, 'Enter a payee name using English letters or numbers.')
  .replace(/^auto_approve_cents.*/, '“Pay without asking” must be zero or more.');

export default function VaultPage() {
  const vault = useRef(null);
  const [form, setForm] = useState(START);
  const [status, setStatus] = useState(null);
  const [receipts, setReceipts] = useState([]);
  const [waiting, setWaiting] = useState([]);
  const [pay, setPay] = useState({ to: 'Sharma Kirana Store', amount: '480', kind: 'groceries' });
  const [last, setLast] = useState(null);
  const [note, setNote] = useState('');
  const [bad, setBad] = useState({});
  const [erasing, setErasing] = useState(null);
  const set = (k) => (e) => { setForm((f) => ({ ...f, [k]: e.target.value })); setNote(''); };

  async function refresh() {
    const s = await vault.current.status();
    setStatus(s); setReceipts([...vault.current.receipts()]);
    return s;
  }
  useEffect(() => {
    vault.current = openPracticeVault('family');
    refresh().then((s) => {
      if (s.policy) setForm(fromPolicy(s.policy));
      /* A request still waiting from an earlier visit: its newest receipt is a HOLD. */
      const newest = new Map(vault.current.receipts().map((r) => [r.payment_id, r]));
      setWaiting([...newest.values()].filter((r) => r.verdict === 'HOLD'));
    });
  }, []);

  async function save(e) {
    e.preventDefault(); setBad({});
    try {
      const blocked = [...new Set(form.blocked.split(',').map(slug).filter(Boolean))];
      await vault.current.setRules({ currency: 'INR', auto_approve_cents: paise(form.auto), hold_limit_cents: paise(form.ask), monthly_limit_cents: paise(form.month), allowed_categories: form.kinds, ...(blocked.length && { blocked_merchants: blocked }), ...(form.daily && { daily_limit: Number(form.daily) }) });
      setNote('Rules saved.'); await refresh();
    } catch (err) { setBad({ rules: plain(err.message) }); }
  }
  async function ask(e) {
    e.preventDefault(); setBad({});
    const payment = { amount_cents: paise(pay.amount), currency: 'INR', merchant: slug(pay.to), category: pay.kind, payment_id: 'pay-' + Date.now().toString(36) };
    try {
      const r = await vault.current.check(payment);
      setLast({ ...r, payment });
      if (r.verdict === 'HOLD') setWaiting((w) => [r.receipt, ...w]);
      await refresh();
    } catch (err) { setLast(null); setBad({ pay: plain(err.message) }); }
  }
  async function approve(r) {
    const { amount_cents, currency, merchant, category, payment_id } = r;
    const out = await vault.current.approve({ amount_cents, currency, merchant, category, payment_id });
    if (out.verdict !== 'HOLD') setWaiting((w) => w.filter((x) => x.payment_id !== payment_id));
    setLast({ ...out, payment: r });
    await refresh();
  }
  async function erase() { await vault.current.forget(); setForm(START); setWaiting([]); setLast(null); setNote(''); await refresh(); }

  const chain = vault.current?.verify();
  const [tone, icon, word] = last ? VERDICT[last.verdict] : [];
  return (
    <main className="v3-page">
      <PageHeader title="Family rules">Decide what may be paid without you, what needs your approval and what is never paid.</PageHeader>
      <p className="vt-mode"><Icon name="lock" /><span><strong>Practice mode.</strong> The rules run in this browser and stay on this device. They match the Kavach contract on the Terminal 3 test network, which seals them so that an agent only ever hears the answer.</span></p>
      <div className="vt-grid">
        <section className="v3-card" aria-labelledby="ru-h">
          <div className="v3-card-head"><h2 id="ru-h">Your rules</h2></div>
          <form onSubmit={save} noValidate>
            <div className="vt-pair">
              <label className="k-label">Pay without asking, up to (₹)<input className="k-input" type="number" min="0" inputMode="numeric" value={form.auto} onChange={set('auto')} /></label>
              <label className="k-label">Most per payment (₹)<input className="k-input" type="number" min="1" inputMode="numeric" value={form.ask} onChange={set('ask')} /></label>
              <label className="k-label">Most per month (₹)<input className="k-input" type="number" min="1" inputMode="numeric" value={form.month} onChange={set('month')} /></label>
              <label className="k-label">Payments per day<input className="k-input" type="number" min="1" inputMode="numeric" value={form.daily} onChange={set('daily')} placeholder="No limit" /></label>
            </div>
            <fieldset className="vt-kinds"><legend>Allowed for</legend>{KINDS.map((k) => <label key={k}><input type="checkbox" checked={form.kinds.includes(k)} onChange={() => { setNote(''); setForm((f) => ({ ...f, kinds: f.kinds.includes(k) ? f.kinds.filter((x) => x !== k) : [...f.kinds, k] })); }} /><span>{k}</span></label>)}</fieldset>
            <label className="k-label">Never pay<input className="k-input" value={form.blocked} onChange={set('blocked')} placeholder="Names, separated by commas" /></label>
            {bad.rules && <p className="vt-bad" role="alert">{bad.rules}</p>}
            <div className="vt-actions"><button type="submit" className="v3-btn v3-btn-primary">Save rules</button><span role="status">{note}</span></div>
          </form>
        </section>

        <div className="v3-col">
          <section className="v3-card" aria-labelledby="tr-h">
            <div className="v3-card-head"><div><h2 id="tr-h">Try a payment</h2><p>This is what an agent would ask. No money moves.</p></div></div>
            <form onSubmit={ask} noValidate>
              <div className="vt-pay">
                <label className="k-label">Pay to<input className="k-input" value={pay.to} onChange={(e) => setPay({ ...pay, to: e.target.value })} /></label>
                <label className="k-label">Amount (₹)<input className="k-input" type="number" min="1" inputMode="decimal" value={pay.amount} onChange={(e) => setPay({ ...pay, amount: e.target.value })} /></label>
                <label className="k-label">For<select className="k-input" value={pay.kind} onChange={(e) => setPay({ ...pay, kind: e.target.value })}>{[...KINDS, 'shopping'].map((k) => <option key={k}>{k}</option>)}</select></label>
              </div>
              {bad.pay && <p className="vt-bad" role="alert">{bad.pay}</p>}
              <button type="submit" className="v3-btn v3-btn-primary" disabled={!status?.has_policy}>Ask</button>
              {status && !status.has_policy && <span className="vt-hint">Save your rules first.</span>}
            </form>
            <div aria-live="polite">{last && <div className={'k-verdict ' + tone} data-testid="vault-verdict"><Icon name={icon} /><div><strong>{word}: {inr(last.payment.amount_cents)}</strong><p>{last.reasons.map(reasonText).join('. ')}.</p></div></div>}</div>
          </section>

          {waiting.length > 0 && (
            <section className="v3-card" aria-labelledby="wa-h">
              <div className="v3-card-head"><h2 id="wa-h">Waiting for your approval</h2></div>
              <ul className="vt-list">{waiting.map((r) => <li key={r.payment_id}><div><strong>{inr(r.amount_cents)} to {r.merchant.replaceAll('-', ' ')}</strong><em>{r.category}</em></div><button type="button" className="v3-btn v3-btn-outline" onClick={() => setWaiting((w) => w.filter((x) => x !== r))}>Dismiss</button><button type="button" className="v3-btn v3-btn-primary" onClick={() => approve(r)}>Approve</button></li>)}</ul>
            </section>
          )}

          <section className="v3-card" aria-labelledby="re-h">
            <div className="v3-card-head"><div><h2 id="re-h">Receipts</h2><p>{status?.has_policy ? `${inr(status.spent_cents)} of ${inr(status.policy.monthly_limit_cents)} spent this month` : 'Every answer leaves one.'}</p></div>{receipts.length > 0 && <span className={'v3-pill ' + (chain.ok ? 'is-ok' : 'is-red')}>{chain.ok ? 'Not altered' : 'Altered'}</span>}</div>
            {receipts.length === 0 ? <p className="k-text">No receipts yet. Try a payment and it appears here.</p>
              : <ul className="vt-list">{receipts.slice(-6).reverse().map((r) => <li key={r.seq}><div><strong>{inr(r.amount_cents)} to {r.merchant.replaceAll('-', ' ')}</strong><em>{r.reasons.map(reasonText).join('. ')}</em></div><span className={'v3-pill ' + VERDICT[r.verdict][0]}>{VERDICT[r.verdict][2]}</span></li>)}</ul>}
            {(receipts.length > 0 || status?.has_policy) && <button type="button" className="v3-btn v3-btn-outline vt-erase" onClick={() => setErasing({ title: 'Erase your rules and receipts?', body: 'This clears everything on this device. It cannot be undone.', accept: 'Erase', danger: true })}>Erase everything</button>}
          </section>
        </div>
      </div>
      <Confirm request={erasing} onSettle={(yes) => { setErasing(null); if (yes) erase(); }} />
    </main>
  );
}
