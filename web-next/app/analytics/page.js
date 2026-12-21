'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import Icon from '@/components/Icon';
import { kfetch } from '@/lib/api';
import DecisionFlow from '@/components/charts/DecisionFlow';
import MoneyBar from '@/components/charts/MoneyBar';
import PatternBars from '@/components/charts/PatternBars';
import RiskSpread from '@/components/charts/RiskSpread';
import { plural } from '@/components/charts/parts';
import { inr, inrCompact, typologyRowLabel } from '@/lib/ops';
import './charts.css';

export default function AnalyticsPage() {
  const [d, setD] = useState(null); const [cases, setCases] = useState([]); const [err, setErr] = useState(''); const [loading, setLoading] = useState(true);
  async function load() {
    try {
      const [s, c] = await Promise.all([kfetch('/api/ops/summary', { cache: 'no-store' }), kfetch('/api/cases?limit=100', { cache: 'no-store' })]);
      if (!s.ok || !c.ok) throw new Error('The figures could not be loaded. Try refreshing.');
      const [sj, cj] = await Promise.all([s.json(), c.json()]);
      setD(sj); setCases(cj.cases || []); setErr('');
    } catch (e) { setErr(String(e.message || e)); } finally { setLoading(false); }
  }
  useEffect(() => { load(); const t = setInterval(load, 15000); window.addEventListener('kavach:data', load); return () => { clearInterval(t); window.removeEventListener('kavach:data', load); }; }, []);
  const k = d?.kpis || {};
  const holds = cases.filter((c) => c.status === 'held');
  const finished = (k.cancelled_hold || 0) + (k.released_after_hold || 0);
  const tiles = [
    ['Money kept safe', inrCompact(k.value_protected), 'Of ' + inrCompact(k.value_screened) + ' checked'],
    ['Scams stopped', (k.threats_detected || 0).toLocaleString('en-IN'), 'Held or blocked, of ' + plural(k.payments_screened, 'payment')],
    ['Open cases', (k.open_cases || 0).toLocaleString('en-IN'), [[k.held, 'held'], [k.blocked, 'blocked'], [k.in_review, 'waiting']].map(([n, word]) => (n || 0).toLocaleString('en-IN') + ' ' + word).join(', ')],
    ['Holds cancelled', finished ? (k.cancelled_hold || 0) + ' of ' + finished : 'None yet', finished ? 'Of holds that have finished' : 'No hold has finished'],
  ];
  return (
    <main className="v3-page ch-page">
      <header className="v3-header">
        <div className="v3-header-main"><h1>Analytics</h1><p>Which scams are showing up, and how each payment ended.</p></div>
        <div className="v3-header-actions">
          <button type="button" className="v3-btn v3-btn-outline v3-btn-sm" onClick={load}><Icon name="refresh" /> Refresh</button>
          <Link className="v3-btn v3-btn-primary v3-btn-sm" href="/cases"><Icon name="doc" /> Case desk</Link>
        </div>
      </header>
      {err && <div className="v3-error" role="alert" style={{ marginBottom: 16 }}><Icon name="alert" /><span>{err}</span></div>}
      {loading && !d && (
        <div aria-busy="true">
          <div className="v3-kpis">{[0, 1, 2, 3].map((i) => <div key={i} className="v3-skel v3-skel-kpi" />)}</div>
          <div className="v3-grid"><div className="v3-skel" style={{ height: 380 }} /><div className="v3-skel" style={{ height: 380 }} /></div>
        </div>
      )}
      {d && (
        <>
          <section className="v3-kpis ch-kpis" aria-label="Summary">
            {tiles.map(([label, value, cap]) => <div key={label} className="v3-kpi"><span className="v3-kpi-label">{label}</span><div className="v3-kpi-value">{value}</div><p className="v3-kpi-cap">{cap}</p></div>)}
          </section>
          <div className="v3-grid">
            <div className="v3-col">
              <section className="v3-card" aria-labelledby="flow-h">
                <div className="v3-card-head"><div><h3 id="flow-h">What was decided</h3><p>Every payment checked, and the decision it got</p></div></div>
                <DecisionFlow summary={d} />
              </section>
              <section className="v3-card" aria-labelledby="pattern-h">
                <div className="v3-card-head"><div><h3 id="pattern-h">Scam patterns</h3><p>Ranked by value, leaving out payments let through</p></div><Link href="/playbooks">Playbook library</Link></div>
                <PatternBars patterns={d.typologies} />
              </section>
              <section className="v3-card" aria-labelledby="risk-h">
                <div className="v3-card-head"><div><h3 id="risk-h">How risky payments looked</h3><p>Number of payments at each level of risk</p></div></div>
                <RiskSpread cases={cases} policy={d.policy} total={k.payments_screened || 0} />
              </section>
            </div>
            <div className="v3-col">
              <section className="v3-card" aria-labelledby="money-h">
                <div className="v3-card-head"><div><h3 id="money-h">Where the money ended up</h3><p>Value of every payment checked</p></div><Link href="/audit">Audit trail</Link></div>
                <MoneyBar outcomes={d.outcomes} />
              </section>
              <section className="v3-card" aria-labelledby="hold-h">
                <div className="v3-card-head"><div><h3 id="hold-h">On hold now</h3><p>{d.policy?.hold_minutes ? 'Each hold lasts ' + d.policy.hold_minutes + ' minutes' : 'Waiting for a decision'}</p></div><span className={'v3-pill ' + (k.held ? 'is-amber' : 'is-gray')}>{k.held || 0} held</span></div>
                {holds.length === 0 ? <p className="ch-empty">Nothing is on hold. Held payments can be cancelled or released from the case desk.</p> : (
                  <div className="ch-holds">{holds.map((h) => <Link key={h.case_id} href={'/cases?case=' + encodeURIComponent(h.case_id)}><span><strong>{h.payee_name}</strong><em>{typologyRowLabel(h.typology)}</em></span><b>{inr(h.amount)}</b></Link>)}</div>
                )}
              </section>
              <section className="v3-card" aria-labelledby="defs-h">
                <div className="v3-card-head"><div><h3 id="defs-h">How these are counted</h3><p>Simulated data, not field results</p></div></div>
                <dl className="ch-defs">
                  <div><dt>Money kept safe</dt><dd>Payments that were blocked, cancelled during a hold, or reported as fraud.</dd></div>
                  <div><dt>Scams stopped</dt><dd>Payments that Kavach held or blocked, whatever happened to them later.</dd></div>
                  <div><dt>Open cases</dt><dd>Payments on hold, blocked, or waiting for the customer’s answers.</dd></div>
                </dl>
              </section>
            </div>
          </div>
        </>
      )}
    </main>
  );
}
