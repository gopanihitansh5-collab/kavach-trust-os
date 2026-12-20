'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import Icon from '@/components/Icon';
import '../intel.css';

const SEV = { critical: 'Critical', high: 'High', medium: 'Medium', low: 'Low' };
export default function PlaybooksPage() {
  const [list, setList] = useState([]); const [q, setQ] = useState(''); const [sev, setSev] = useState('all'); const [err, setErr] = useState(''); const [loading, setLoading] = useState(true);
  useEffect(() => { fetch('/api/playbooks').then((r) => (r.ok ? r.json() : Promise.reject(new Error('playbooks failed')))).then((d) => setList(d.playbooks || [])).catch((e) => setErr(String(e.message || e))).finally(() => setLoading(false)); }, []);
  const filtered = useMemo(() => list.filter((p) => (sev === 'all' || p.severity === sev) && (!q.trim() || (p.name + ' ' + p.description + ' ' + (p.red_flags || []).join(' ') + ' ' + (p.signals || []).join(' ')).toLowerCase().includes(q.trim().toLowerCase()))), [list, q, sev]);
  const counts = useMemo(() => list.reduce((a, p) => { a[p.severity] = (a[p.severity] || 0) + 1; return a; }, {}), [list]);
  return (
    <main className="v3-page">
      <header className="v3-header">
        <div className="v3-header-main">
          <p className="eyebrow">Operations · Playbooks</p>
          <h1>Scam <em>playbook library</em></h1>
          <p>{list.length} authored patterns with red flags, matching signals, and customer-facing advice ({counts.critical || 0} critical · {counts.high || 0} high).</p>
        </div>
        <div className="v3-header-actions">
          <Link className="v3-btn v3-btn-outline v3-btn-sm" href="/graph"><Icon name="network" /> Trust Graph</Link>
          <Link className="v3-btn v3-btn-primary v3-btn-sm" href="/cases"><Icon name="doc" /> Matched cases</Link>
        </div>
      </header>
      {err && <div className="v3-error" role="alert" style={{ marginTop: 12 }}><Icon name="alert" /><span>{err}</span></div>}
      <div className="v3-card" style={{ marginTop: 16 }}>
        <div className="in-filters" role="group" aria-label="Filter playbooks by severity">
          {['all', 'critical', 'high', 'medium'].map((s) => <button key={s} type="button" className={'in-chip' + (sev === s ? ' is-active' : '')} onClick={() => setSev(s)}>{s === 'all' ? 'All playbooks' : SEV[s]} <span style={{ opacity: .6 }}>{s === 'all' ? list.length : counts[s] || 0}</span></button>)}
        </div>
        <input className="in-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search playbooks, red flags, signals…" aria-label="Search playbooks" />
        {loading ? <p className="in-empty">Loading playbook library…</p> : filtered.length === 0 ? <p className="in-empty">No playbook matches “{q}”.</p> : (
          <div className="in-pb-grid">
            {filtered.map((p) => (
              <article key={p.id} className={'in-pb sev-' + p.severity}>
                <div className="in-pb-head"><h3>{p.name}</h3><span className={'v3-pill ' + (p.severity === 'critical' ? 'is-red' : p.severity === 'high' ? 'is-amber' : 'is-ok')}>{SEV[p.severity] || p.severity}</span></div>
                <p className="in-pb-desc">{p.description}</p>
                <p className="in-pb-label">Red flags</p>
                <ul>{(p.red_flags || []).map((f, i) => <li key={i}>{f}</li>)}</ul>
                <div className="in-pb-advice"><strong>Customer advice:</strong> {p.advice}</div>
                <div className="in-chips">{(p.signals || []).map((s) => <span key={s} className="in-tag">{s.replaceAll('_', ' ')}</span>)}<span className="in-tag">{p.id}</span></div>
              </article>
            ))}
          </div>
        )}
      </div>
      <footer className="v3-foot"><p><strong>Playbook library</strong> · {list.length} deterministic patterns · advice is customer-facing, red flags feed the Trust Council narrative.</p><div><Link href="/cases">Case desk</Link><Link href="/judge">Judge & proof</Link></div></footer>
    </main>
  );
}
