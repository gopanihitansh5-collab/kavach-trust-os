'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import Icon from '@/components/Icon';
import '../intel.css';

const EV = { payment_assessed: ['Assessed', 'is-gray'], check_started: ['Check started', 'is-blue'], answer_scored: ['Answer scored', 'is-gray'], decision: ['Decision', 'is-ok'], guardrail_blocked: ['Guardrail block', 'is-red'], case_resolved: ['Case resolved', 'is-ok'], case_updated: ['Case updated', 'is-gray'], trusted_contact_alerted: ['Alert sent', 'is-amber'], case_brief_generated: ['Brief generated', 'is-blue'], trust_council_run: ['Trust Council', 'is-blue'], demo_seeded: ['Seeded', 'is-gray'] };
export default function AuditPage() {
  const [events, setEvents] = useState([]); const [chain, setChain] = useState(null); const [err, setErr] = useState(''); const [loading, setLoading] = useState(true); const [type, setType] = useState('all'); const [q, setQ] = useState(''); const [at, setAt] = useState(null);
  async function load() {
    try { const r = await fetch('/api/audit?limit=200', { cache: 'no-store' }); if (!r.ok) throw new Error('audit failed (' + r.status + ')'); const d = await r.json(); setEvents(d.events || []); setChain(d.chain_valid); setAt(new Date()); setErr(''); }
    catch (e) { setErr(String(e.message || e)); } finally { setLoading(false); }
  }
  useEffect(() => { load(); const t = setInterval(load, 15000); return () => clearInterval(t); }, []);
  const types = useMemo(() => { const m = {}; events.forEach((e) => { m[e.type] = (m[e.type] || 0) + 1; }); return Object.keys(m).sort(); }, [events]);
  const filtered = useMemo(() => events.filter((e) => (type === 'all' || e.type === type) && (!q.trim() || (e.summary + ' ' + e.type + ' ' + (e.payment_id || '') + ' ' + (e.check_id || '')).toLowerCase().includes(q.trim().toLowerCase()))), [events, type, q]);
  return (
    <main className="v3-page">
      <header className="v3-header">
        <div className="v3-header-main">
          <p className="eyebrow">Evidence &amp; Proof · Audit Trail</p>
          <h1>Tamper-evident <em>evidence log</em></h1>
          <p>Hash-chained decision log re-verified on every read. {events.length} events loaded.</p>
        </div>
        <div className="v3-header-actions">
          <button type="button" className="v3-btn v3-btn-outline v3-btn-sm" onClick={load}><Icon name="refresh" /> Re-verify</button>
          <a className="v3-btn v3-btn-outline v3-btn-sm" href="/api/audit/export?limit=500&redact=1" target="_blank" rel="noopener"><Icon name="lock" /> Redacted export</a>
          <a className="v3-btn v3-btn-primary v3-btn-sm" href="/api/audit/export?limit=500" target="_blank" rel="noopener"><Icon name="download" /> Export JSON</a>
        </div>
      </header>
      {err && <div className="v3-error" role="alert" style={{ marginTop: 12 }}><Icon name="alert" /><span>{err}</span></div>}
      <div className={'in-banner' + (chain === false ? ' is-bad' : '')} style={{ marginTop: 14 }}>
        <Icon name={chain === false ? 'alert' : 'shield-check'} />
        <div><strong>{chain === true ? 'Audit chain is valid' : chain === false ? 'Audit chain mismatch — do not trust this evidence' : 'Verifying chain…'}</strong><span>{chain === true ? 'Every row re-hashed from genesis on this read. Tamper-evident, not tamper-proof: protect the database file.' : chain === false ? 'A stored row no longer matches its hash. Re-export from a trusted copy and investigate.' : 'Reading and re-hashing the full chain.'}</span></div>
        <span className="v3-mono" style={{ marginLeft: 'auto' }}>{at ? 'at ' + at.toLocaleTimeString('en-IN', { hour12: false }) : ''}</span>
      </div>
      <div className="v3-card">
        <div className="v3-card-head"><div><h3>Event trail</h3><p>Newest first · filter by type or search summary / IDs</p></div><span className="v3-mono">{filtered.length} shown</span></div>
        <div className="in-filters" role="group" aria-label="Filter audit events">
          <button type="button" className={'in-chip' + (type === 'all' ? ' is-active' : '')} onClick={() => setType('all')}>All <span style={{ opacity: .55 }}>{events.length}</span></button>
          {types.map((t) => <button key={t} type="button" className={'in-chip' + (type === t ? ' is-active' : '')} onClick={() => setType(t)}>{(EV[t] || [t])[0]} <span style={{ opacity: .55 }}>{events.filter((e) => e.type === t).length}</span></button>)}
        </div>
        <input className="in-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search summary, payment id, check id, case id…" aria-label="Search audit events" />
        {loading ? <p className="in-empty">Loading audit trail…</p> : filtered.length === 0 ? <p className="in-empty">No events match this filter.</p> : (
          <div style={{ overflowX: 'auto' }}>
            <table className="in-ev-table">
              <thead><tr><th>Seq</th><th>Time</th><th>Type</th><th>Summary</th><th>Payment / check</th><th>Hash</th></tr></thead>
              <tbody>
                {filtered.slice(0, 120).map((e) => {
                  const meta = EV[e.type] || [e.type, 'is-gray'];
                  return (
                    <tr key={e.seq}>
                      <td><span className="v3-mono">#{e.seq}</span></td>
                      <td><span className="in-hash">{String(e.ts || '').slice(11, 19)}</span></td>
                      <td><span className={'v3-pill ' + meta[1]}>{meta[0]}</span></td>
                      <td>{e.summary}</td>
                      <td><span className="in-hash">{e.payment_id || '—'}{e.check_id ? ' · ' + e.check_id : ''}</span></td>
                      <td><span className="in-hash" title={e.hash}>{String(e.hash || '').slice(0, 10)}…</span></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
      <div className="in-grid" style={{ marginTop: 12 }}>
        <section className="v3-card">
          <div className="v3-card-head"><div><h3>How the chain works</h3><p>What an auditor can independently check</p></div><Link href="/judge">Judge & proof →</Link></div>
          <div className="v3-bar-list">
            {[['1 · Canonical event', 'Sequence, timestamp, event type, identifiers, summary, payload, and previous digest are serialized deterministically.'], ['2 · SHA-256 digest', 'Each entry hashes the previous digest plus the canonical record, anchored at genesis.'], ['3 · Append-only', 'Every new record links to the prior digest. Modifying any row breaks every subsequent link.'], ['4 · Verified on read', 'Every read re-hashes the full chain from genesis and confirms integrity automatically.'], ['5 · Redacted export', 'Evidence packs mask VPA, phone, card, and PAN values while preserving pre-redaction integrity status.']].map(([t, d]) => <div key={t}><div className="in-bar-top"><span style={{ fontWeight: 600 }}>{t}</span></div><p style={{ margin: 0, fontSize: 12, lineHeight: 1.5, color: 'var(--st-muted)' }}>{d}</p></div>)}
          </div>
        </section>
        <section className="v3-card">
          <div className="v3-card-head"><div><h3>Scope & limits</h3><p>Honest boundaries</p></div></div>
          <ul className="vf-why" style={{ margin: 0 }}>
            <li><strong>Tamper-evident, not tamper-proof:</strong> anyone with filesystem access can delete the database; the chain detects edits but cannot prevent reset.</li>
            <li><strong>Demo reset is unauthenticated</strong> unless <code>KAVACH_OPERATOR_KEY</code> is set; production needs operator auth and append-only storage.</li>
            <li><strong>No raw audio</strong> is written to the audit or case store; only transcripts/signals in memory and audit summaries.</li>
            <li><strong>Synthetic portfolio:</strong> values are demo accounting; no money moves.</li>
          </ul>
          <div className="vf-links"><Link href="/cases">Case desk</Link><Link href="/health">System health</Link><Link href="/verify">Verification lab</Link></div>
        </section>
      </div>
      <footer className="v3-foot"><p><strong>Audit &amp; Evidence</strong> · Tamper-evident decision ledger, re-verified on every read.</p><div><Link href="/">Command Centre</Link><Link href="/judge">Evaluation &amp; Proof</Link></div></footer>
    </main>
  );
}
