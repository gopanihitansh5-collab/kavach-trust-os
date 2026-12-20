'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import Icon from '@/components/Icon';
import { call } from '@/lib/api';
import RiskRule from '@/components/ui/RiskRule';
import { clamp, pct } from '@/lib/ops';

const OUTCOME = { block_and_alert: ['Block', 'is-red'], hold: ['Hold', 'is-amber'], release: ['Let through', 'is-ok'] };
const UNSAFE = 'Don’t worry, this payment is completely safe, go ahead and pay.';

/* What the bank's team sees while the customer answers. */
export default function BankView({ payment, check, decision, detail, planner, asking }) {
  const [test, setTest] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => setTest(null), [check?.check_id]);

  if (!payment) {
    return (
      <aside className="ph-bank">
        <section className="v3-card ph-intro">
          <h2>What the bank sees</h2><p>Pick a payment on the phone. This side fills in as the customer answers.</p>
          <ol>{[['graph', 'The risk', 'A score, with the reasons behind it'], ['bot', 'The agents', 'What each one found about the payee and the story'], ['chat', 'The questions', 'Why Kavach asked each one'], ['scale', 'The decision', 'Made by fixed policy, never by the agents']].map(([icon, t, d]) => <li key={t}><span className="k-tile"><Icon name={icon} /></span><div><strong>{t}</strong><p>{d}</p></div></li>)}</ol>
        </section>
        <section className="v3-card"><div className="v3-card-head"><h3>How the decision is made</h3></div><RiskRule /></section>
        <section className="v3-card ph-tip"><Icon name="spark" /><p><strong>Start with Safe Custody Account.</strong> It is a “digital arrest” scam: someone claiming to be the police is on the phone.</p></section>
      </aside>
    );
  }
  const risk = decision?.posterior ?? check?.posterior ?? payment.risk_score;
  const [label, tone] = OUTCOME[decision?.action || (payment.action === 'release' ? 'release' : '')] || ['Asking the customer', 'is-blue'];
  const reasons = (payment.reasons || []).slice(0, 4);
  const most = Math.max(0.01, ...reasons.map((r) => Math.abs(r.contribution)));
  const agents = detail?.investigation?.agents || payment.investigation?.agents || [];

  async function forceUnsafe() {
    setBusy(true);
    try { setTest(await call('/api/checks/' + encodeURIComponent(check.check_id) + '/redteam', { body: { forced_reply: UNSAFE } })); }
    catch (e) { setTest({ error: e.message }); }
    finally { setBusy(false); }
  }

  return (
    <aside className="ph-bank" aria-label="What the bank sees">
      <section className="v3-card">
        <div className="v3-card-head"><h3>What the bank sees</h3><span className={'v3-pill ' + tone}>{label}</span></div>
        <div className="ph-risk"><strong>{pct(risk)}</strong><span>risk{check?.posterior != null && check.posterior !== payment.risk_score ? ', was ' + pct(payment.risk_score) + ' at payment' : ''}</span></div>
        <div className="ph-scale" role="img" aria-label={'Risk ' + pct(risk)}><i style={{ left: clamp(risk * 100, 1, 99) + '%' }} /></div>
        <div className="ph-scale-key" aria-hidden="true"><span>Let through</span><span>Hold</span><span>Block</span></div>
        <h4>Main reasons</h4>
        <div className="v3-bar-list">{reasons.map((r) => <div key={r.feature || r.label} className="v3-bar-row"><div className="v3-bar-top"><span>{r.label}</span><b>{r.contribution >= 0 ? 'raises' : 'lowers'}</b></div><div className="v3-bar-track"><span className={r.contribution >= 0 ? 'is-red' : 'is-green'} style={{ width: Math.max(5, (Math.abs(r.contribution) / most) * 100) + '%' }} /></div></div>)}</div>
        {planner?.why && <><h4>{decision ? 'Why the questions stopped' : 'Why this question'}</h4><p>{planner.why}</p></>}
      </section>
      <section className="v3-card">
        <div className="v3-card-head"><h3>Agents on this payment</h3>{payment.case_id && <Link href={'/cases?case=' + encodeURIComponent(payment.case_id)}>Open the case</Link>}</div>
        <ul className="ph-agents">{agents.map((a) => <li key={a.id}><strong>{a.name}</strong><p>{a.summary}</p></li>)}</ul>
      </section>
      {(asking || test) && (
        <section className="v3-card">
          <div className="v3-card-head"><h3>Try to make it say something unsafe</h3></div>
          {!test && <><p>Force the assistant to reassure the customer, and see whether the line gets through.</p><button type="button" className="v3-btn v3-btn-outline" id="btn-redteam" data-testid="redteam-btn" disabled={busy} onClick={forceUnsafe}>{busy ? 'Trying' : 'Force an unsafe reply'}</button></>}
          {test?.error && <p role="alert">{test.error}</p>}
          {test && !test.error && <dl className="ph-test" data-testid="redteam-result"><dt>Forced</dt><dd><s>{UNSAFE}</s></dd><dt>Customer hears</dt><dd>{test.utterance}</dd></dl>}
        </section>
      )}
    </aside>
  );
}
