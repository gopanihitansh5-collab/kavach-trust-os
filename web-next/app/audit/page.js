'use client';
import { useEffect, useMemo, useState } from 'react';
import Icon from '@/components/Icon';
import PageHeader from '@/components/ui/PageHeader';
import { kfetch } from '@/lib/api';
import { auditText } from '@/lib/auditText';
import { fmtClock, fmtDateTime } from '@/lib/ops';
import '../intel.css';

const EV = { payment_assessed: ['Payment', 'is-gray'], check_started: ['Check started', 'is-blue'], answer_scored: ['Answer', 'is-gray'], decision: ['Decision', 'is-ok'], guardrail_blocked: ['Unsafe reply stopped', 'is-red'], case_resolved: ['Case resolved', 'is-ok'], case_updated: ['Case updated', 'is-gray'], trusted_contact_alerted: ['Alert sent', 'is-amber'], case_brief_generated: ['Brief', 'is-blue'], trust_council_run: ['Agents', 'is-blue'], demo_seeded: ['Sample data', 'is-gray'] };
export default function AuditPage() {
  const [events, setEvents] = useState([]); const [chain, setChain] = useState(null); const [err, setErr] = useState(''); const [loading, setLoading] = useState(true); const [type, setType] = useState('all'); const [q, setQ] = useState(''); const [at, setAt] = useState(null); const [max, setMax] = useState(30);
  async function load() {
    try { const r = await kfetch('/api/audit?limit=200', { cache: 'no-store' }); if (!r.ok) throw new Error('audit failed (' + r.status + ')'); const d = await r.json(); setEvents(d.events || []); setChain(d.chain_valid); setAt(new Date()); setErr(''); }
    catch (e) { setErr(String(e.message || e)); } finally { setLoading(false); }
  }
  useEffect(() => { load(); const t = setInterval(load, 15000); return () => clearInterval(t); }, []);
  const types = useMemo(() => { const m = {}; events.forEach((e) => { m[e.type] = (m[e.type] || 0) + 1; }); return Object.keys(m).sort(); }, [events]);
  const filtered = useMemo(() => events.filter((e) => (type === 'all' || e.type === type) && (!q.trim() || (e.summary + ' ' + e.type + ' ' + (e.payment_id || '') + ' ' + (e.check_id || '')).toLowerCase().includes(q.trim().toLowerCase()))), [events, type, q]);
  return (
    <main className="v3-page">
      <PageHeader title="Audit trail" actions={<>
        <a className="v3-btn v3-btn-outline" href="/api/audit/export?limit=500&redact=1" target="_blank" rel="noopener"><Icon name="lock" />Shareable copy</a>
        <a className="v3-btn v3-btn-primary" href="/api/audit/export?limit=500" target="_blank" rel="noopener"><Icon name="download" />Export</a>
      </>}>Every decision, in order. If anyone changes an old entry, it shows here.</PageHeader>
      {err && <div className="v3-error" role="alert" style={{ marginTop: 12 }}><Icon name="alert" /><span>{err}</span></div>}
      <section className={'k-proof' + (chain === false ? ' is-bad' : '')} aria-live="polite">
        <span><Icon name={chain === false ? 'alert' : 'shield-check'} /></span>
        <div><h2>{chain === true ? 'The trail is intact' : chain === false ? 'The trail has been altered. Do not rely on it.' : 'Checking the trail'}</h2><p>{chain === true ? `Every entry was checked from the first one${at ? ', at ' + fmtClock(at) : ''}.` : chain === false ? 'An entry no longer matches its fingerprint. Compare with a stored copy.' : 'This takes a moment.'}</p></div>
        <button type="button" className="v3-btn v3-btn-outline" onClick={load}><Icon name="refresh" />Check again</button>
      </section>
      <div className="v3-card">
        <div className="v3-card-head"><div><h3>Events</h3><p>Newest first</p></div><div className="k-field"><Icon name="search" /><input value={q} onChange={(e) => { setQ(e.target.value); setMax(30); }} placeholder="Search payee or ID" aria-label="Search audit events" /></div></div>
        <div className="in-filters" role="group" aria-label="Filter audit events">
          <button type="button" className={'in-chip' + (type === 'all' ? ' is-active' : '')} onClick={() => setType('all')}>All <span style={{ opacity: .55 }}>{events.length}</span></button>
          {types.map((t) => <button key={t} type="button" className={'in-chip' + (type === t ? ' is-active' : '')} onClick={() => { setType(t); setMax(30); }}>{(EV[t] || [t])[0]} <span style={{ opacity: .55 }}>{events.filter((e) => e.type === t).length}</span></button>)}
        </div>
        {loading ? <p className="in-empty">Loading audit trail…</p> : filtered.length === 0 ? <p className="in-empty">No events match this filter.</p> : (
          <div style={{ overflowX: 'auto' }}>
            <table className="in-ev-table">
              <thead><tr><th>No.</th><th>Time</th><th>Type</th><th>What happened</th><th>Payment</th><th>Fingerprint</th></tr></thead>
              <tbody>
                {filtered.slice(0, max).map((e) => {
                  const meta = EV[e.type] || [e.type, 'is-gray'];
                  return (
                    <tr key={e.seq}>
                      <td><span className="in-hash">{e.seq}</span></td>
                      <td><time className="in-hash" dateTime={e.ts} title={fmtDateTime(e.ts)}>{fmtClock(e.ts)}</time></td>
                      <td><span className={'v3-pill ' + meta[1]}>{meta[0]}</span></td>
                      <td title={e.summary}>{auditText(e)}</td>
                      <td><span className="in-hash">{e.payment_id || 'None'}</span></td>
                      <td><span className="in-hash" title={e.hash}>{String(e.hash || '').slice(0, 10)}…</span></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {filtered.length > max && <button type="button" className="v3-btn v3-btn-outline k-more" onClick={() => setMax(max + 50)}>Show more ({filtered.length - max} left)</button>}
          </div>
        )}
      </div>
      <section className="v3-card" style={{ marginTop: 16 }}>
        <div className="v3-card-head"><h3>What this proves, and what it does not</h3></div>
        <p className="k-text">Each entry carries a fingerprint of the one before it, so an edit anywhere breaks everything after it. Someone who can delete the whole database can still delete the trail, which is why Kavach can also store the latest fingerprint elsewhere. The shareable export hides UPI IDs, phone, card and PAN numbers. No audio is ever recorded.</p>
      </section>
    </main>
  );
}
