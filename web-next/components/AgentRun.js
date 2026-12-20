'use client';
import { Fragment, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import Icon from '@/components/Icon';
import { call, newKey } from '@/lib/api';
import { AGENT_ICONS, inr, pct } from '@/lib/ops';

const PAYMENTS = [
  { id: 'scam', label: 'Suspicious transfer', payee_name: 'Safe Custody Account', payee_vpa: 'rbi.safe.acct9@okaxis', amount: 48000, note: 'verification', context: { on_call: true, screen_share: false, call_duration_s: 2400 }, about: 'New payee, 40 minutes into a phone call' },
  { id: 'shop', label: 'Everyday payment', payee_name: 'Sharma Kirana Store', payee_vpa: 'sharmakirana@ptys', amount: 480, note: 'groceries', context: { on_call: false, screen_share: false, call_duration_s: 0 }, about: 'Known shop, paid many times' },
];
const ROLES = [['risk', 'Risk analyst', 'Is this unusual?'], ['graph', 'Graph analyst', 'Linked to known scams?'], ['pattern', 'Pattern analyst', 'A known scam script?'], ['conversation', 'Conversation agent', 'Do we need to ask?'], ['guardian', 'Guardian', 'Safe to say out loud?'], ['case', 'Case analyst', 'What happens next?']];
const END = ROLES.length + 1;
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

/* One key per browser tab, so opening the page again returns the same two cases instead of
   filling the case desk.  "Run again" asks for a fresh check. */
function tabKey() {
  try {
    let k = sessionStorage.getItem('kavach.tour');
    if (!k) { k = newKey('tour'); sessionStorage.setItem('kavach.tour', k); }
    return k;
  } catch { return newKey('tour'); }
}
const assess = (p, key) => call('/api/payments/assess', { body: { payee_name: p.payee_name, payee_vpa: p.payee_vpa, amount: p.amount, note: p.note, context: p.context }, idempotencyKey: key + '-' + p.id });

/* Two live checks against the API, revealed in step so they can be compared line by line.
   The wording is whatever the agents returned; the replay repeats the same two results. */
export default function AgentRun() {
  const box = useRef(null);
  const turn = useRef(0);
  const [runs, setRuns] = useState(null);
  const [shown, setShown] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function start(key) {
    const mine = ++turn.current;
    const quick = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const gone = () => mine !== turn.current;
    setBusy(true); setError(''); setShown(0);
    try {
      const out = await Promise.all(PAYMENTS.map((p) => assess(p, key)));
      if (gone()) return;
      setRuns(out);
      for (;;) {
        for (let i = 1; i <= END; i += 1) {
          if (!quick) await pause(i === END ? 800 : 620);
          if (gone()) return;
          setShown(i);
        }
        setBusy(false);
        if (quick) return;
        await pause(9000);
        const waiting = () => document.hidden || box.current?.matches(':hover') || box.current?.querySelector(':focus-visible') || box.current?.closest('[data-paused]') || (box.current?.getBoundingClientRect().bottom ?? 0) < 0;
        while (!gone() && waiting()) await pause(600);
        if (gone()) return;
        setShown(0);
        await pause(500);
      }
    } catch (e) { if (!gone()) { setError(e.message); setBusy(false); } }
  }

  useEffect(() => {
    const t = setTimeout(() => start(tabKey()), 900);
    return () => { clearTimeout(t); turn.current += 1; };
  }, []);

  const done = runs && shown >= END;
  return (
    <div className="lp-run" id="agent-run" ref={box}>
      <header className="vs-top">
        <div><h2>Same check, two payments</h2><p>Six agents look at both at the same time.</p></div>
        <button type="button" className="v3-btn v3-btn-outline" id="run-agents" onClick={() => start(newKey('tour'))} disabled={busy}><Icon name="refresh" />{busy ? 'Checking both' : 'Run again'}</button>
      </header>
      {error && <p className="lp-out is-red" role="alert"><Icon name="alert" /><span>{error}</span></p>}

      <div className="vs">
        <div className="vs-corner" aria-hidden="true" />
        {PAYMENTS.map((p, i) => {
          const risk = runs && shown > 0 ? runs[i].risk_score : 0;
          return (
            <section key={p.id} className={'vs-pay is-' + p.id} aria-label={p.label}>
              <div><em>{p.label}</em><strong>{p.payee_name}</strong><span>{p.about}</span></div>
              <b>{inr(p.amount)}</b>
              <div className="vs-meter"><i style={{ transform: `scaleX(${Math.max(0.01, risk)})` }} /></div>
              <small>{runs && shown > 0 ? 'Risk ' + pct(risk) : 'Checking risk'}</small>
            </section>
          );
        })}
        {ROLES.map(([id, name, job], r) => (
          <Fragment key={id}>
            <div className={'vs-role' + (shown === r ? ' is-now' : '')}><Icon name={AGENT_ICONS[id] || 'bot'} /><div><strong>{name}</strong><span>{job}</span></div></div>
            {PAYMENTS.map((p, i) => {
              const a = runs && r < shown && runs[i].investigation?.agents?.find((x) => x.id === id);
              return <div key={p.id} className={'vs-cell is-' + p.id}>{a ? <p><Icon name={runs[i].action === 'release' || id === 'guardian' ? 'check' : 'alert'} />{a.summary}</p> : <i />}</div>;
            })}
          </Fragment>
        ))}
        <div className={'vs-role is-policy' + (shown === END - 1 ? ' is-now' : '')}><Icon name="scale" /><div><strong>Fixed policy</strong><span>Makes the decision</span></div></div>
        {PAYMENTS.map((p, i) => {
          if (!done) return <div key={p.id} className="vs-end"><i /></div>;
          const ok = runs[i].action === 'release';
          return (
            <div key={p.id} className={'vs-end ' + (ok ? 'is-ok' : 'is-stop')} id={i ? 'run-outcome-everyday' : 'run-outcome'}>
              <Icon name={ok ? 'shield-check' : 'shield-alert'} /><strong>{ok ? 'Let it through' : 'Stop and ask the customer'}</strong>
              <Link href={'/cases?case=' + encodeURIComponent(runs[i].case_id)}>Open the case</Link>
            </div>
          );
        })}
      </div>
    </div>
  );
}
