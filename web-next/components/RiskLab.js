'use client';
import { useEffect, useRef, useState } from 'react';
import Icon from '@/components/Icon';
import { call } from '@/lib/api';
import { inr } from '@/lib/ops';

const USUAL = 900, CALL_MIN = 30;
const PRESETS = [
  ['A local shop', { amount: 480, age: 1460, payers: 38, reports: 0, first: false, merchant: true }],
  ['A new account', { amount: 15000, age: 4, payers: 1, reports: 0, first: true }],
  ['A digital arrest scam', { amount: 48000, age: 2, payers: 31, reports: 3, first: true, name: true, call: true }],
];
const BLANK = { call: false, screen: false, name: false, biller: false, night: false, merchant: false };

/* Same inputs the server builds before it scores a payment. */
const toFeatures = (v) => ({
  log_payee_age_days: Math.log1p(v.age),
  first_time_payee: +v.first,
  payee_distinct_payers_24h: (v.merchant ? 0 : Math.log1p(v.payers)) * (v.biller ? 0.25 : 1),
  payee_fraud_reports: Math.min(v.reports, 10),
  log_amount_ratio: Math.log(Math.max(v.amount / USUAL, 0.01)),
  amount_over_10k: +(v.amount > 10000),
  live_call: v.call ? Math.log1p(CALL_MIN) : 0,
  screen_share: +v.screen, impersonation_text: +v.name, known_biller: +v.biller, night_time: +v.night, verified_merchant: +v.merchant,
});

/* [id, name, why it matters, an example value in the model's own units, that example in words] */
const GROUPS = [
  ['The payee', [
    ['payee_fraud_reports', 'Fraud reports', 'Other people have already reported this account.', 1, 'Each report'],
    ['payee_distinct_payers_24h', 'Payments from strangers', 'Mule accounts collect from many unrelated people in a day. Not counted for a verified merchant.', Math.log1p(31), '31 payers in a day'],
    ['impersonation_text', 'Official-sounding name', 'Words such as RBI, police, KYC or refund in the name or note.', 1, 'If present'],
    ['log_payee_age_days', 'Account age', 'Scam accounts are opened, used and dropped quickly.', Math.log1p(2), '2 days old'],
    ['first_time_payee', 'First payment to them', 'There is no history between the two people.', 1, 'If first time'],
    ['known_biller', 'Looks like a utility or biller', 'Scammers borrow these names. It also cuts the strangers signal to a quarter, as real billers have many payers.', 1, 'If present'],
    ['verified_merchant', 'Verified merchant', 'A checked business is slightly safer.', 0, 'If not verified'],
  ]],
  ['The amount', [
    ['log_amount_ratio', 'Compared with usual', 'Scammers ask for far more than the person normally sends.', Math.log(10), '10 times usual'],
    ['amount_over_10k', 'Above ₹10,000', 'The same line the RBI’s 2026 proposal draws.', 1, 'If above'],
  ]],
  ['The moment', [
    ['screen_share', 'Screen sharing is on', 'Someone else may be watching or guiding the phone.', 1, 'If on'],
    ['night_time', 'Between 11 pm and 6 am', 'An unusual time for most payments.', 1, 'If at night'],
    ['live_call', 'On a phone call', 'Scammers stay on the line. Longer calls count for more.', Math.log1p(CALL_MIN), '30-minute call'],
  ]],
];
const NAMES = Object.fromEntries(GROUPS.flatMap(([, rows]) => rows.map((r) => [r[0], r[1]])));
const ANSWERS = {
  on_call_instructed: 'Is someone on a call telling you to pay?',
  authority_claim: 'Do they say they are police, CBI or RBI?',
  urgency_pressure: 'Are they rushing you?',
  secrecy_requested: 'Were you told to keep it secret?',
  knows_payee_personally: 'Do you know this person yourself?',
  third_party_claims_family: 'Does a caller claim to know your family?',
  reward_or_refund_promise: 'Were you promised a reward or refund?',
  credential_or_app_request: 'Did they ask for an OTP, PIN or app install?',
  known_beneficiary: 'Have you paid this account before?',
  investment_or_job_offer: 'Is this for an investment or job offer?',
};
const DISCOUNTED = ['on_call_instructed', 'knows_payee_personally', 'known_beneficiary'];
const sigmoid = (x) => 1 / (1 + Math.exp(-x));
const pts = (n) => (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n).toFixed(1);
const pct = (p) => (p < 0.01 ? '<1%' : p > 0.99 && p < 1 ? '>99%' : Math.round(p * 100) + '%');

/* Mirrors the order and limits the agent applies to answers. */
function applyAnswers(m, logit, prior, answers, onCall) {
  let used = 0, told = false;
  for (const a of m.answers) {
    if (!(a.id in answers)) continue;
    let w = answers[a.id] ? a.yes : a.no;
    if (a.id === 'on_call_instructed') told = answers[a.id];
    if (w < 0) {
      if ((a.id === 'knows_payee_personally' && told) || (onCall && DISCOUNTED.includes(a.id))) w *= m.live_call_discount;
      w = -Math.min(-w, m.max_lowering - used);
      used -= w;
    }
    logit += w;
  }
  const p = sigmoid(logit);
  return prior >= m.policy.block_from ? Math.max(p, m.policy.block_from) : p;
}

export default function RiskLab() {
  const [m, setM] = useState(null);
  const [error, setError] = useState('');
  const [pick, setPick] = useState(0);
  const [v, setV] = useState({ ...BLANK, ...PRESETS[0][1] });
  const [answers, setAnswers] = useState({});
  const [auto, setAuto] = useState(true);
  const box = useRef(null);

  useEffect(() => { call('/api/risk/model').then(setM, (e) => setError(e.message)); }, []);
  const choose = (i) => { setPick(i); setV({ ...BLANK, ...PRESETS[i][1] }); setAnswers({}); };
  /* steps through the three examples until someone takes over */
  useEffect(() => {
    if (!auto || !m || matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    let seen = false;
    const io = new IntersectionObserver(([e]) => { seen = e.isIntersecting; }, { threshold: 0.3 });
    io.observe(box.current);
    const id = setInterval(() => { if (seen && !document.hidden) choose((pick + 1) % PRESETS.length); }, 4500);
    return () => { clearInterval(id); io.disconnect(); };
  }, [auto, m, pick]);

  const set = (k, x) => { setAuto(false); setPick(-1); setV((o) => ({ ...o, [k]: x })); };
  if (error) return <div className="v3-error" role="alert"><Icon name="alert" /><span>{error}</span></div>;
  if (!m) return <div className="v3-skel" style={{ height: 620, marginTop: 52 }} aria-busy="true" />;

  const x = toFeatures(v), P = m.policy;
  const parts = m.features.map((f) => ({ id: f.id, n: f.weight * (x[f.id] - f.typical) }));
  const logit = m.base + parts.reduce((a, b) => a + b.n, 0);
  const prior = sigmoid(logit), asks = prior >= P.ask_from;
  const answered = asks && Object.keys(answers).length > 0;
  const risk = answered ? applyAnswers(m, logit, prior, answers, v.call) : prior;
  const result = !asks ? ['ok', 'Goes straight through', 'Too low to ask about.']
    : !answered ? ['amber', 'Kavach asks a question', 'The payment waits for the customer’s answers.']
      : risk < P.release_below ? ['ok', 'Let through', 'The answers made sense.']
        : risk < P.block_from ? ['amber', `Held for ${P.hold_minutes} minutes`, 'Time to check with someone they trust.']
          : ['red', 'Blocked', 'The trusted contact is told.'];
  const shown = parts.filter((p) => Math.abs(p.n) >= 0.15).sort((a, b) => b.n - a.n);
  const top = Math.max(3, ...shown.map((p) => Math.abs(p.n)));

  const range = (id, label, text, min, max, step, value, onValue) => (
    <div className="rk-range"><label htmlFor={'rk-' + id}>{label}<output htmlFor={'rk-' + id}>{text}</output></label>
      <input id={'rk-' + id} type="range" min={min} max={max} step={step} value={value} aria-valuetext={text} onChange={(e) => onValue(Number(e.target.value))} style={{ '--at': ((value - min) / (max - min)) * 100 + '%' }} /></div>
  );
  const flag = (k, label) => <label key={k} className="rk-flag"><input type="checkbox" checked={!!v[k]} onChange={(e) => set(k, e.target.checked)} /><span>{label}</span></label>;

  return (
    <>
      <section aria-labelledby="lab-h" ref={box}>
        <div className="rk-head"><div><h2 id="lab-h">See a score being made</h2><p className="k-text">Change anything. This uses the same weights as the live model, for someone who usually pays {inr(USUAL)}.</p></div>
          <button type="button" className="v3-btn v3-btn-outline" onClick={() => setAuto(!auto)}><Icon name={auto ? 'pause' : 'play'} />{auto ? 'Pause examples' : 'Play examples'}</button></div>
        <div className="v3-card rk-lab">
          <div className="rk-in">
            <div className="k-seg" role="group" aria-label="Example payments">{PRESETS.map(([name], i) => <button key={name} type="button" aria-pressed={pick === i} onClick={() => { setAuto(false); choose(i); }}>{name}</button>)}</div>
            {range('amount', 'Amount', inr(v.amount), 4.6, 11.6, 0.01, Math.log(v.amount), (n) => { const a = Math.exp(n); const s = a < 1000 ? 10 : a < 10000 ? 100 : 1000; set('amount', Math.round(a / s) * s); })}
            {range('age', 'Payee account age', v.age === 1 ? '1 day' : v.age < 365 ? v.age + ' days' : (v.age / 365).toFixed(1).replace('.0', '') + (v.age === 365 ? ' year' : ' years'), 0.69, 8.3, 0.01, Math.log1p(v.age), (n) => set('age', Math.max(1, Math.round(Math.expm1(n)))))}
            {range('payers', 'People who paid it today', String(v.payers), 0, 200, 1, v.payers, (n) => set('payers', n))}
            {range('reports', 'Fraud reports', String(v.reports), 0, 6, 1, v.reports, (n) => set('reports', n))}
            <div className="rk-flags">{flag('first', 'First payment to them')}{flag('merchant', 'Verified merchant')}{flag('name', 'Official-sounding name')}{flag('biller', 'Looks like a biller')}{flag('call', `On a ${CALL_MIN}-minute call`)}{flag('screen', 'Sharing their screen')}{flag('night', 'Late at night')}</div>
          </div>
          <div className={'rk-out is-' + result[0]}>
            <div className="rk-total"><strong data-testid="risk-score">{pct(risk)}</strong><span>risk{answered && <> after answers, was {pct(prior)}</>}</span></div>
            <div className="rk-scale" role="img" aria-label={'Risk ' + pct(risk)}><i style={{ left: risk * 100 + '%' }} /></div>
            <div className="rk-ticks" aria-hidden="true"><span style={{ left: '30%' }}>30%</span><span style={{ left: '75%' }}>75%</span></div>
            <p className="rk-result" data-testid="risk-result"><strong>{result[1]}</strong>{result[2]}</p>
            <h3>What moved it</h3>
            <ul className="rk-bars">{shown.map((p) => <li key={p.id}><span>{NAMES[p.id]}</span><b className={p.n > 0 ? 'is-up' : 'is-down'}><i style={{ width: Math.max(3, (Math.abs(p.n) / top) * 100) + '%' }} /></b><em>{pts(p.n)}</em></li>)}{!shown.length && <li className="is-none">Nothing unusual about this payment.</li>}</ul>
            <p className="rk-foot">Points, compared with a typical genuine payment</p>
          </div>
        </div>
      </section>

      <section aria-labelledby="par-h"><h2 id="par-h">The 12 parameters</h2>
        <div className="rk-groups">{GROUPS.map(([g, rows]) => (
          <div key={g} className="v3-card"><h3>{g}</h3><ul>{rows.map(([id, name, why, at, words]) => {
            const f = m.features.find((q) => q.id === id), n = f.weight * (at - f.typical);
            return <li key={id}><div><strong>{name}</strong><p>{why}</p></div><div className="rk-pts"><b>{pts(n)}</b><span>{words}</span></div></li>;
          })}</ul></div>
        ))}</div>
      </section>

      <section aria-labelledby="ans-h"><h2 id="ans-h">How answers move the score</h2>
        <p className="k-text">{asks ? 'Pick answers to change the score above.' : 'Asked only when the first score is 35% or more. Choose “A new account” above to try these.'} An unclear answer changes nothing.</p>
        <div className="v3-card rk-answers">
          <ul>{m.answers.map((a) => (
            <li key={a.id} role="group" aria-label={ANSWERS[a.id]}><span>{ANSWERS[a.id]}</span>
              {[[true, 'Yes', a.yes], [false, 'No', a.no]].map(([val, word, n]) => n == null ? <span key={word} className="rk-nil">No: 0</span> : (
                <button key={word} type="button" disabled={!asks} aria-pressed={answers[a.id] === val} className={n > 0 ? 'is-up' : 'is-down'} onClick={() => { setAuto(false); setAnswers((o) => { const { [a.id]: old, ...rest } = o; return old === val ? rest : { ...rest, [a.id]: val }; }); }}>{word}<b>{pts(n)}</b></button>
              ))}</li>
          ))}</ul>
          <p aria-live="polite"><strong>{pct(risk)}</strong> {result[1]}{answered && <button type="button" className="v3-btn v3-btn-outline" onClick={() => setAnswers({})}>Clear answers</button>}</p>
        </div>
      </section>
    </>
  );
}
