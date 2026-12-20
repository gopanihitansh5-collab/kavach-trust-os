'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import Icon from '@/components/Icon';
import '../intel.css';

export default function TrustedContactsPage() {
  const [user, setUser] = useState(null); const [policy, setPolicy] = useState(null); const [cases, setCases] = useState([]); const [alerts, setAlerts] = useState([]); const [err, setErr] = useState(''); const [at, setAt] = useState(null);
  const [prefs, setPrefs] = useState({ callAlert: true, holdAlert: true, blockAlert: true, sms: false, email: false });
  useEffect(() => {
    try { const saved = JSON.parse(localStorage.getItem('kavach_prefs') || 'null'); if (saved) setPrefs((p) => ({ ...p, ...saved })); } catch {}
    (async () => {
      try {
        const [s, c, sum] = await Promise.all([
          fetch('/api/demo/scenarios', { cache: 'no-store' }),
          fetch('/api/cases?limit=30', { cache: 'no-store' }),
          fetch('/api/ops/summary', { cache: 'no-store' }),
        ]);
        if (!s.ok || !c.ok) throw new Error('could not load contacts');
        const [sj, cj, sumj] = await Promise.all([s.json(), c.json(), sum.ok ? sum.json() : Promise.resolve(null)]);
        setUser(sj.user || null); setPolicy(sumj?.policy || null); const list = cj.cases || []; setCases(list);
        const withAlerts = list.filter((x) => (x.alerts_count || 0) > 0).slice(0, 8);
        const details = await Promise.all(withAlerts.map((x) => fetch('/api/cases/' + encodeURIComponent(x.case_id), { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null)));
        const rows = [];
        details.forEach((d) => { (d?.case?.alerts || []).forEach((a) => rows.push({ ...a, case_id: d.case.case_id, payee: d.case.payee_name, amount: d.case.amount })); });
        rows.sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
        setAlerts(rows); setAt(new Date()); setErr('');
      } catch (e) { setErr(String(e.message || e)); }
    })();
  }, []);
  function toggle(k) { setPrefs((p) => { const next = { ...p, [k]: !p[k] }; try { localStorage.setItem('kavach_prefs', JSON.stringify(next)); } catch {} return next; }); }
  const tc = user?.trusted_contact || null;
  const tcInitial = tc?.name ? tc.name.trim()[0].toUpperCase() : '?';
  const blockLabel = policy?.block_above != null ? Number(policy.block_above).toFixed(2) : 'configured threshold';
  const releaseLabel = policy?.release_below != null ? Number(policy.release_below).toFixed(2) : 'release threshold';
  const openAlerts = useMemo(() => cases.filter((c) => (c.alerts_count || 0) > 0).length, [cases]);
  return (
    <main className="v3-page">
      <header className="v3-header">
        <div className="v3-header-main">
          <p className="eyebrow">Customer Demo · Trusted Contacts</p>
          <h1>Backup alerts &amp; <em>protection settings</em></h1>
          <p>Preferences are saved locally in your browser. Alert delivery is simulated — no real SMS or email is sent.</p>
        </div>
        <div className="v3-header-actions">
          <Link className="v3-btn v3-btn-outline v3-btn-sm" href="/audit"><Icon name="link" /> Audit alerts</Link>
          <Link className="v3-btn v3-btn-primary v3-btn-sm" href="/customer"><Icon name="user" /> Safety Check</Link>
        </div>
      </header>
      {err && <div className="v3-error" role="alert" style={{ marginTop: 12 }}><Icon name="alert" /><span>{err}</span></div>}
      <div className="in-grid" style={{ marginTop: 16 }}>
        <div className="v3-col">
          <section className="v3-card">
            <div className="v3-card-head"><div><h3>Trusted contact</h3><p>Who Kavach can alert when a payment is blocked</p></div><span className="v3-pill is-ok">Verified on file</span></div>
            {tc ? (
              <div className="in-contact"><span className="in-avatar">{tcInitial}</span><div><strong>{tc.name}</strong><em>{tc.phone || 'Masked phone'}{user?.name ? ' · nominated by ' + user.name : ''}</em></div><span className="v3-pill is-ok"><Icon name="check" /> Primary</span></div>
            ) : (
              <p className="in-empty" style={{ padding: '10px 0' }}>Loading nominated trusted contact…</p>
            )}
            <div className="in-contact"><span className="in-avatar" style={{ background: '#eef4ff', color: '#1d4ed8' }}>+</span><div><strong>Add a trusted contact</strong><em>Demo placeholder — not persisted in this prototype</em></div><button type="button" className="v3-btn v3-btn-outline v3-btn-sm" onClick={() => alert('Demo only: adding a trusted contact is not persisted in this prototype.')}>Add</button></div>
            <p className="v3-mono" style={{ marginTop: 8 }}>Alerts are simulated and recorded against the case with an audit event. A human always makes the final call; Kavach never auto-releases.</p>
          </section>
          <section className="v3-card">
            <div className="v3-card-head"><div><h3>Alert preferences</h3><p>Stored in this browser (demo). Backend delivery remains simulated.</p></div><span className={'v3-pill ' + (prefs.blockAlert ? 'is-ok' : 'is-gray')}>{prefs.blockAlert ? 'Block alerts on' : 'Block alerts off'}</span></div>
            {[
              ['blockAlert', 'Block & alert', 'Send a simulated alert to the trusted contact when a payment is blocked (G1–G7 and policy).'],
              ['holdAlert', 'Hold for review', 'Allow an analyst or the user to alert the trusted contact while a case is on hold.'],
              ['callAlert', 'Live-call context', 'Notify when a payment is being directed during a long live call.'],
              ['sms', 'SMS channel', 'Demo placeholder — no SMS provider is connected.'],
              ['email', 'Email channel', 'Demo placeholder — no email provider is connected.'],
            ].map(([k, label, desc]) => (
              <label key={k} className="in-toggle"><span><strong style={{ display: 'block', fontSize: 11.5 }}>{label}</strong><em style={{ display: 'block', fontStyle: 'normal', fontSize: 10, color: 'var(--st-muted)', marginTop: 1 }}>{desc}</em></span><input type="checkbox" checked={!!prefs[k]} onChange={() => toggle(k)} /></label>
            ))}
          </section>
          <section className="v3-card">
            <div className="v3-card-head"><div><h3>How alerts work</h3><p>Trust, but verify — with a human in the loop</p></div><Link href="/judge">Proof →</Link></div>
            <div className="in-bars">
              {[['1 · Evidence first', 'A block requires posterior ≥ ' + blockLabel + ' or a critical prior floor; a hold spans ' + releaseLabel + '–' + blockLabel + '.'], ['2 · Contact chosen by the user', 'Alerts route exclusively to the nominated trusted contact.'], ['3 · Auditable record', 'Every alert is recorded against the case with duplicate suppression and an immutable audit entry.'], ['4 · User can cancel', 'A held payment can be cancelled immediately, keeping funds in the account.'], ['5 · Human oversight', 'A named analyst owns escalation; automated models never release held transfers.']].map(([t, d]) => <div key={t}><div className="in-bar-top"><span style={{ fontWeight: 600 }}>{t}</span></div><p style={{ margin: 0, fontSize: 12, lineHeight: 1.5, color: 'var(--st-muted)' }}>{d}</p></div>)}
            </div>
          </section>
        </div>
        <div className="v3-col">
          <section className="v3-card">
            <div className="v3-card-head"><div><h3>Recent simulated alerts</h3><p>From case files in this session</p></div><span className={'v3-pill ' + (openAlerts ? 'is-amber' : 'is-gray')}>{openAlerts} case{openAlerts === 1 ? '' : 's'}</span></div>
            {alerts.length === 0 ? <p className="in-empty">No alerts yet. Block a digital-arrest payment from the customer check or case desk to create a simulated trusted-contact alert.</p> : alerts.map((a) => (
              <div key={a.id} className="in-alert"><span><Icon name="bell" /></span><div><strong>{a.to || 'Trusted contact'} <span className="v3-mono">· {a.channel || 'trusted_contact'}</span></strong><p>{a.message}</p><p><Link href={'/cases?case=' + encodeURIComponent(a.case_id)} style={{ color: 'var(--st-teal-deep)', fontWeight: 600 }}>Case {a.case_id} →</Link> · {a.payee} · {String(a.created_at || '').slice(11, 19)} · status: {a.status || 'simulated'}</p></div></div>
            ))}
            {at && <p className="v3-mono" style={{ marginTop: 8 }}>Updated {at.toLocaleTimeString('en-IN', { hour12: false })} · no SMS or email is sent.</p>}
          </section>
          <section className="v3-card v3-card-dark">
            <div className="v3-card-head"><div><h3>Privacy & consent</h3><p>What the demo stores — and what it does not</p></div></div>
            <ul className="cp-rules"><li>Simulated profiles only — no personal banking data is stored.</li><li>No raw audio is retained in the audit log or case store.</li><li>Alert delivery is simulated; no SMS or email leaves this environment.</li><li>Notification preferences are saved locally in your browser.</li><li>Production rollout includes DPDP consent flows, verified messaging, and role-based access.</li></ul>
            <Link className="v3-btn v3-btn-ghost v3-btn-sm" href="/judge"><Icon name="flag" /> Read honest limits</Link>
          </section>
        </div>
      </div>
      <footer className="v3-foot"><p><strong>Trusted contacts</strong> · demo settings surface · simulated alerts only.</p><div><Link href="/">Command Centre</Link><Link href="/customer">Customer check</Link></div></footer>
    </main>
  );
}
