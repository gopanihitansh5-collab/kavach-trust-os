'use client';
import { useEffect, useMemo, useState } from 'react';
import Icon from '@/components/Icon';
import PageHeader from '@/components/ui/PageHeader';
import { kfetch } from '@/lib/api';
import '../intel.css';

const SEV = { critical: 'Critical', high: 'High', medium: 'Medium', low: 'Low' };
const iconFor = (name) => (/arrest/i.test(name) ? 'phone' : /kyc/i.test(name) ? 'lock' : /task|reward/i.test(name) ? 'target' : /invest/i.test(name) ? 'graph' : /family/i.test(name) ? 'users' : 'doc');

export default function PlaybooksPage() {
  const [list, setList] = useState([]); const [q, setQ] = useState(''); const [sev, setSev] = useState('all'); const [err, setErr] = useState(''); const [loading, setLoading] = useState(true);
  useEffect(() => { kfetch('/api/playbooks').then((r) => (r.ok ? r.json() : Promise.reject(new Error('playbooks failed')))).then((d) => setList(d.playbooks || [])).catch((e) => setErr(String(e.message || e))).finally(() => setLoading(false)); }, []);
  const filtered = useMemo(() => list.filter((p) => (sev === 'all' || p.severity === sev) && (!q.trim() || (p.name + ' ' + p.description + ' ' + (p.red_flags || []).join(' ') + ' ' + (p.signals || []).join(' ')).toLowerCase().includes(q.trim().toLowerCase()))), [list, q, sev]);
  const counts = useMemo(() => list.reduce((a, p) => { a[p.severity] = (a[p.severity] || 0) + 1; return a; }, {}), [list]);
  return (
    <main className="v3-page">
      <PageHeader title="Playbooks">The scam scripts Kavach knows, how to spot each one, and what to tell the customer.</PageHeader>
      {err && <div className="v3-error" role="alert" style={{ marginTop: 12 }}><Icon name="alert" /><span>{err}</span></div>}
      <div className="pb-bar">
        <div className="k-seg" role="group" aria-label="Filter playbooks by severity">
          {['all', 'critical', 'high', 'medium'].map((x) => <button key={x} type="button" aria-pressed={sev === x} onClick={() => setSev(x)}>{x === 'all' ? 'All' : SEV[x]}<small>{x === 'all' ? list.length : counts[x] || 0}</small></button>)}
        </div>
        <div className="k-field"><Icon name="search" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search scams and warning signs" aria-label="Search playbooks" /></div>
      </div>
      {loading ? <div className="v3-skel" style={{ height: 480 }} aria-busy="true" /> : filtered.length === 0 ? <div className="v3-card k-empty"><Icon name="search" /><h2>No playbook matches</h2><p>Try a different word, or show all of them.</p><button type="button" className="v3-btn v3-btn-outline" onClick={() => { setQ(''); setSev('all'); }}>Show all</button></div> : (
        <div className="pb-grid">
          {filtered.map((p) => (
            <article key={p.id} className="v3-card pb-card">
              <header><span className="k-tile"><Icon name={iconFor(p.name)} /></span><h2>{p.name}</h2><span className={'v3-pill ' + (p.severity === 'critical' ? 'is-red' : p.severity === 'high' ? 'is-amber' : 'is-gray')}>{SEV[p.severity] || p.severity}</span></header>
              <p>{p.description}</p>
              <h3>Warning signs</h3>
              <ul>{(p.red_flags || []).map((f) => <li key={f}><Icon name="flag" />{f}</li>)}</ul>
              <div className="pb-say"><Icon name="chat" /><div><h3>Tell the customer</h3><p>{p.advice}</p></div></div>
            </article>
          ))}
        </div>
      )}
    </main>
  );
}
