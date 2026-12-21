'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import Icon from '@/components/Icon';
import PageHeader from '@/components/ui/PageHeader';
import { call } from '@/lib/api';
import { fmtDateTime, inr } from '@/lib/ops';

const WHEN = [
  ['is-red', 'shield-alert', 'Payment blocked', 'They are told straight away.'],
  ['is-amber', 'clock', 'Payment on hold', 'They are told if the customer or an analyst chooses to.'],
  ['is-ok', 'check', 'Payment let through', 'They are not told. Everyday payments stay private.'],
];

export default function TrustedContactsPage() {
  const [user, setUser] = useState(null);
  const [alerts, setAlerts] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let live = true;
    const load = async () => {
      try {
        const [s, c] = await Promise.all([call('/api/demo/scenarios'), call('/api/cases?limit=60')]);
        if (!live) return;
        setUser(s.user || null);
        const told = (c.cases || []).filter((x) => x.alerts_count > 0).slice(0, 8);
        const details = await Promise.all(told.map((x) => call('/api/cases/' + encodeURIComponent(x.case_id)).catch(() => null)));
        if (live) setAlerts(details.flatMap((d) => (d?.case?.alerts || []).map((a) => ({ ...a, c: d.case }))).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))));
      } catch (e) { if (live) setError(e.message); }
    };
    load();
    window.addEventListener('kavach:data', load);
    return () => { live = false; window.removeEventListener('kavach:data', load); };
  }, []);

  const tc = user?.trusted_contact;
  return (
    <main className="v3-page">
      <PageHeader title="Trusted contacts">Someone the customer chose, who hears about it when a payment is blocked.</PageHeader>
      {error && <div className="v3-error" role="alert"><Icon name="alert" /><span>{error}</span></div>}
      <div className="v3-grid tc-grid">
        <div className="v3-col">
          <section className="v3-card tc-who" aria-labelledby="who-h">
            {tc ? <><span className="tc-face" aria-hidden="true">{tc.name.trim()[0]}</span><div><h2 id="who-h">{tc.name}</h2><p>Chosen by {user.name}</p></div><strong>{tc.phone || 'Number hidden'}</strong></> : <h2 id="who-h">{error ? 'No contact to show' : 'Loading the contact'}</h2>}
          </section>
          <section className="v3-card" aria-labelledby="when-h">
            <div className="v3-card-head"><h3 id="when-h">When they are told</h3></div>
            <ul className="tc-when">{WHEN.map(([tone, icon, t, d]) => <li key={t} className={tone}><span className="k-tile"><Icon name={icon} /></span><div><strong>{t}</strong><p>{d}</p></div></li>)}</ul>
          </section>
          <section className="v3-card" aria-labelledby="keep-h">
            <div className="v3-card-head"><h3 id="keep-h">What stays private</h3></div>
            <p className="k-text">The contact learns the amount, the payee and why it was stopped. They never see a balance, other payments or the customer’s answers. They cannot release a payment.</p>
            <p className="k-text" style={{ margin: 0 }}>In this demo no SMS or email is sent. A real rollout needs the contact’s consent first.</p>
          </section>
        </div>
        <section className="v3-card" aria-labelledby="al-h">
          <div className="v3-card-head"><div><h3 id="al-h">Recent alerts</h3><p>Simulated. Nothing was sent.</p></div></div>
          {!alerts && !error && <div className="v3-skel" style={{ height: 260 }} aria-busy="true" />}
          {alerts?.length === 0 && <div className="k-empty"><Icon name="bell" /><h3>No alerts yet</h3><p>Block a scam payment in the safety check and the alert appears here.</p><Link className="v3-btn v3-btn-primary" href="/customer">Open the safety check</Link></div>}
          <ul className="tc-alerts">{(alerts || []).map((a) => (
            <li key={a.id}>
              <span className="k-tile"><Icon name="bell" /></span>
              <div><strong>{inr(a.c.amount)} to {a.c.payee_name}</strong><em>{a.to || 'Trusted contact'}, {fmtDateTime(a.created_at)}</em>
                <details><summary>Read the message</summary><p>{a.message}</p></details></div>
              <Link href={'/cases?case=' + encodeURIComponent(a.c.case_id)} aria-label={'Open the case for ' + a.c.payee_name}>Open case</Link>
            </li>
          ))}</ul>
        </section>
      </div>
    </main>
  );
}
