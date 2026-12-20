'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import Icon from '@/components/Icon';
import '../intel.css';

const inr = (v) => '₹' + Number(v || 0).toLocaleString('en-IN');
const compact = (v) => { const n = Number(v || 0); if (n >= 10000000) return '₹' + (n / 10000000).toFixed(1) + ' Cr'; if (n >= 100000) return '₹' + (n / 100000).toFixed(2) + ' L'; if (n >= 1000) return '₹' + (n / 1000).toFixed(1) + 'k'; return '₹' + n.toLocaleString('en-IN'); };
const TYP = { digital_arrest: 'Digital arrest', kyc_remote_access: 'Fake KYC / remote access', task_reward: 'Task / reward', investment: 'Investment / job', impersonation: 'Family impersonation', biller_spoof: 'Biller spoof', unknown: 'Unclassified' };
const ST = { released: 'Released', held: 'On hold', blocked: 'Blocked', in_review: 'In review', cancelled_hold: 'Hold cancelled', released_after_hold: 'Released after hold', reported: 'Reported' };
function tone(t) { if (/digital|kyc|imperson|reported|blocked/.test(t)) return 'is-red'; if (/task|invest|held|hold/.test(t)) return 'is-amber'; return ''; }

export default function AnalyticsPage() {
  const [d, setD] = useState(null); const [cases, setCases] = useState([]); const [err, setErr] = useState(''); const [loading, setLoading] = useState(true); const [at, setAt] = useState(null);
  async function load() {
    try {
      const [s, c] = await Promise.all([fetch('/api/ops/summary', { cache: 'no-store' }), fetch('/api/cases?limit=100', { cache: 'no-store' })]);
      if (!s.ok || !c.ok) throw new Error('analytics failed');
      const [sj, cj] = await Promise.all([s.json(), c.json()]);
      setD(sj); setCases(cj.cases || []); setAt(new Date()); setErr('');
    } catch (e) { setErr(String(e.message || e)); } finally { setLoading(false); }
  }
  useEffect(() => { load(); const t = setInterval(load, 15000); return () => clearInterval(t); }, []);
  const k = d?.kpis || {}; const typ = d?.typologies || []; const maxTyp = Math.max(...typ.map((x) => x.count), 1);
  const funnel = d?.funnel || []; const maxF = Math.max(...funnel.map((x) => x.count), 1);
  const outcomes = d?.outcomes || []; const maxO = Math.max(...outcomes.map((x) => x.count), 1);
  const holds = cases.filter((c) => c.status === 'held');
  return (
    <main className="v3-page">
      <header className="v3-header">
        <div className="v3-header-main">
          <p className="eyebrow">Operations · Analytics</p>
          <h1>Portfolio <em>analytics</em></h1>
          <p>Typology mix, screening funnel, lifecycle outcomes, and active holds — {at ? 'updated ' + at.toLocaleTimeString('en-IN', { hour12: false }) : 'synthetic demo session'}.</p>
        </div>
        <div className="v3-header-actions">
          <button type="button" className="v3-btn v3-btn-outline v3-btn-sm" onClick={load}><Icon name="refresh" /> Refresh</button>
          <Link className="v3-btn v3-btn-primary v3-btn-sm" href="/cases"><Icon name="doc" /> Case Desk</Link>
        </div>
      </header>
      {err && <div className="v3-error" role="alert" style={{ marginTop: 12 }}><Icon name="alert" /><span>{err}</span></div>}
      <div className="in-kpis" style={{ marginTop: 18 }}>
        {loading && !d ? [0,1,2,3].map((i) => <div key={i} className="v3-skel v3-skel-kpi" />) : (
          <>
            <div className="in-kpi"><span>Value protected</span><strong className="is-teal">{compact(k.value_protected)}</strong><em>Blocked + cancelled-hold + reported cases (demo definition)</em></div>
            <div className="in-kpi"><span>Threats stopped</span><strong className="is-amber">{k.threats_detected || 0}</strong><em>Cases whose policy action was hold or block</em></div>
            <div className="in-kpi"><span>Open cases</span><strong>{k.open_cases || 0}</strong><em>{k.held || 0} held · {k.blocked || 0} blocked · {k.in_review || 0} in review</em></div>
            <div className="in-kpi"><span>Hold cancel rate</span><strong>{(Number(k.hold_cancel_rate || 0) * 100).toFixed(0)}%</strong><em>Cancelled / resolved holds (demo proxy)</em></div>
          </>
        )}
      </div>
      <div className="in-grid" style={{ marginTop: 12 }}>
        <div className="v3-col">
          <section className="v3-card">
            <div className="v3-card-head"><div><h3>Scam typologies detected</h3><p>Case count and value by matched typology (releases excluded)</p></div><Link href="/playbooks">Playbook library →</Link></div>
            {typ.length === 0 ? <p className="in-empty">No typology data yet.</p> : <div className="in-bars">{typ.map((t, i) => <div key={t.typology}><div className="in-bar-top"><span>{t.label || TYP[t.typology] || t.typology}</span><b>{t.count} case{t.count === 1 ? '' : 's'} · {compact(t.value)}</b></div><div className="in-bar-track"><span className={tone(t.typology) || (i === 0 ? '' : 'is-navy')} style={{ width: Math.max(6, Math.round((t.count / maxTyp) * 100)) + '%' }} /></div></div>)}</div>}
          </section>
          <section className="v3-card">
            <div className="v3-card-head"><div><h3>Screening funnel</h3><p>Screened → checked → held → blocked</p></div></div>
            {funnel.length === 0 ? <p className="in-empty">Loading funnel…</p> : <div className="in-funnel">{funnel.map((f) => <div key={f.stage} className="in-funnel-row"><span className="in-funnel-label">{f.stage}</span><div className="in-funnel-track"><span style={{ width: Math.max(8, Math.round((f.count / maxF) * 100)) + '%' }}>{f.count}</span></div></div>)}</div>}
            <p className="v3-mono" style={{ marginTop: 9 }}>Definitions: checked = a check ran or a policy action was hold/block. Held includes cancelled and released-after-hold. Blocked includes reported-after-block.</p>
          </section>
          <section className="v3-card">
            <div className="v3-card-head"><div><h3>Lifecycle outcomes</h3><p>Where every case landed</p></div><Link href="/audit">Audit trail →</Link></div>
            {outcomes.length === 0 ? <p className="in-empty">No outcomes yet.</p> : <div className="in-bars">{outcomes.map((o) => <div key={o.status}><div className="in-bar-top"><span>{ST[o.status] || o.status}</span><b>{o.count} · {compact(o.value)}</b></div><div className="in-bar-track"><span className={tone(o.status)} style={{ width: Math.max(6, Math.round((o.count / maxO) * 100)) + '%' }} /></div></div>)}</div>}
          </section>
        </div>
        <div className="v3-col">
          <section className="v3-card">
            <div className="v3-card-head"><div><h3>On the clock</h3><p>Cases currently held{d?.policy?.hold_minutes ? ' for ' + d.policy.hold_minutes + ' minutes' : ''}</p></div><span className={'v3-pill ' + (holds.length ? 'is-amber' : 'is-gray')}>{holds.length} held</span></div>
            {holds.length === 0 ? <p className="in-empty">No cases on hold. A held case can be cancelled or released from the case desk.</p> : <div className="in-holds">{holds.map((h) => <Link key={h.case_id} href={'/cases?case=' + encodeURIComponent(h.case_id)} className="in-hold"><span className="in-avatar">{h.payee_name?.[0] || 'P'}</span><span className="in-hold-main"><strong>{h.payee_name}</strong><em>{h.case_id} · {TYP[h.typology] || h.typology || 'hold'}</em></span><span className="in-hold-amt">{inr(h.amount)}</span></Link>)}</div>}
          </section>
          <section className="v3-card">
            <div className="v3-card-head"><div><h3>Definitions & honesty</h3><p>So no number is over-read</p></div></div>
            <div className="in-kv">
              <div className="in-kv-row"><span>value_protected</span><strong>Blocked, cancelled-hold and reported cases. Demo accounting; no money moves.</strong></div>
              <div className="in-kv-row"><span>false_positive_proxy</span><strong>Reported-after-release / released total. A demo proxy, not field accuracy.</strong></div>
              <div className="in-kv-row"><span>hold_cancel_rate</span><strong>Cancelled holds / (cancelled + released-after-hold).</strong></div>
              <div className="in-kv-row"><span>guardrail_blocks</span><strong>Unsafe agent lines withheld by deterministic G1–G7 and replaced.</strong></div>
              <div className="in-kv-row"><span>data</span><strong>Synthetic only. 300-scenario in-sample eval; not production.</strong></div>
            </div>
          </section>
          <section className="v3-card v3-card-dark">
            <div className="v3-card-head"><div><h3>Go deeper</h3><p>Portfolio → case → network → evidence</p></div></div>
            <div className="v3-quick-links">
              <Link className="v3-quick-link" href="/cases"><Icon name="doc" /> Case desk</Link>
              <Link className="v3-quick-link" href="/graph"><Icon name="graph" /> Trust Graph</Link>
              <Link className="v3-quick-link" href="/playbooks"><Icon name="flag" /> Playbooks</Link>
              <Link className="v3-quick-link" href="/copilot"><Icon name="bot" /> Ask Kavach AI</Link>
            </div>
          </section>
        </div>
      </div>
      <footer className="v3-foot"><p><strong>Portfolio analytics</strong> · synthetic session, refreshed every 15s · not field accuracy.</p><div><Link href="/">Command Centre</Link><Link href="/judge">Judge & proof</Link></div></footer>
    </main>
  );
}
