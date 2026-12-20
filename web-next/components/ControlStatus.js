'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import Icon from '@/components/Icon';
import { call } from '@/lib/api';

/* Read from the running system, so this strip cannot claim a control that is off. */
export default function ControlStatus() {
  const [s, setS] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    Promise.all([call('/api/health'), call('/api/audit?limit=1'), call('/api/audit/anchors')])
      .then(([h, a, anchors]) => setS({ f: h.features || {}, intact: a.chain_valid && anchors.valid, entries: anchors.head?.seq ?? 0 }), (e) => setError(e.message));
  }, []);
  if (error) return <div className="v3-error" role="alert"><Icon name="alert" /><span>{error}</span></div>;
  if (!s) return <div className="v3-skel" style={{ height: 132 }} aria-busy="true" />;
  const items = [
    [s.f.checks_enabled, 'Safety checks', s.f.checks_enabled ? 'On' : 'Paused', 'An administrator can pause them', '/health'],
    [s.intact, 'Audit trail', s.intact ? 'Intact' : 'Altered', s.entries + ' entries checked', '/audit'],
    [s.f.auth_required, 'Staff sign-in', s.f.auth_required ? 'Required' : 'Open for this demo', s.f.auth_required ? 'Every view needs a key' : 'Must be on before real use', '/health'],
    [s.f.redaction_export, 'Masked exports', s.f.redaction_export ? 'Available' : 'Off', 'Hides UPI IDs, phone and card numbers', '/audit'],
  ];
  return (
    <ul className="gv-live" data-testid="control-status">{items.map(([ok, t, v, d, href]) => (
      <li key={t} className={ok ? 'is-ok' : 'is-warn'}><Link href={href}><span><Icon name={ok ? 'check' : 'alert'} />{t}</span><strong>{v}</strong><em>{d}</em></Link></li>
    ))}</ul>
  );
}
