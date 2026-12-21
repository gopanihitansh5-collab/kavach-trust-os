'use client';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import Icon from '@/components/Icon';
import Confirm from '@/components/ui/Confirm';
import PageHeader from '@/components/ui/PageHeader';
import RiskRule from '@/components/ui/RiskRule';
import { call, operatorKey, setOperatorKey } from '@/lib/api';
import { fmtDateTime, pct } from '@/lib/ops';
import useHealth, { refreshHealth } from '@/lib/useHealth';

const Row = ({ k, children }) => <div className="k-kv"><dt>{k}</dt><dd>{children}</dd></div>;

export default function HealthPage() {
  const { data: h, failed } = useHealth();
  const [policy, setPolicy] = useState(null);
  const [controls, setControls] = useState(null);
  const [key, setKey] = useState('');
  const [hasKey, setHasKey] = useState(false);
  const [reason, setReason] = useState('');
  const [request, setRequest] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    call('/api/ops/summary', { live: true }).then((d) => setPolicy(d.policy)).catch(() => {});
    call('/api/controls').then(setControls).catch(() => {});
  }, []);
  useEffect(() => { setHasKey(!!operatorKey()); load(); }, [load]);

  const on = h?.features?.checks_enabled !== false;
  const llm = h?.providers || {};

  async function change(ok) {
    setRequest(null);
    if (!ok) return;
    setBusy(true);
    try { await call('/api/controls/checks', { body: { enabled: !on, reason: reason.trim() } }); toast.success(on ? 'Safety checks paused.' : 'Safety checks are back on.'); setReason(''); await refreshHealth(); load(); }
    catch (e) { toast.error(e.message); }
    finally { setBusy(false); }
  }

  return (
    <main className="v3-page">
      <PageHeader title="System health">{failed ? 'Kavach cannot be reached right now.' : 'Whether Kavach is protecting payments, and the rules it applies.'}</PageHeader>
      <section className={'k-proof' + (failed ? ' is-bad' : on ? '' : ' is-warn')} aria-live="polite">
        <span><Icon name={failed || !on ? 'alert' : 'shield-check'} /></span>
        <div><h2>{failed ? 'Kavach cannot be reached' : !h ? 'Checking' : on ? 'Kavach is protecting payments' : 'Safety checks are paused'}</h2><p>{failed ? 'Payment apps treat this as “do not pay” for risky payments.' : on ? 'Risky payments are paused and the customer is asked first.' : 'Every payment is going through without a check.'}</p></div>
        <Link className="v3-btn v3-btn-outline" href="/verify">Run live checks</Link>
      </section>
      <section className="v3-card" aria-labelledby="pol-h" style={{ marginBottom: 16 }}>
        <div className="v3-card-head"><div><h3 id="pol-h">Decision rules</h3><p>What happens at each level of risk, once the customer has answered</p></div></div>
        <RiskRule release={policy?.release_below} block={policy?.block_above} minutes={policy?.hold_minutes} />
        <p className="k-text" style={{ margin: '16px 0 0' }}>Kavach asks a question when the first risk score is {pct(policy?.voice_threshold)} or more, and asks {policy?.max_turns ?? 4} at most.</p>
      </section>
      <div className="k-two">
        <section className="v3-card" aria-labelledby="sw-h">
          <div className="v3-card-head"><h3 id="sw-h">Pause or resume checks</h3>{h && <span className={'v3-pill ' + (failed ? 'is-red' : on ? 'is-ok' : 'is-amber')}>{failed ? 'Unreachable' : on ? 'On' : 'Paused'}</span>}</div>
          <p className="k-text">Pausing takes effect at once, needs an administrator key, and is written to the audit trail.</p>
          <label className="k-label">Reason<input className="k-input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="For example: incident 214, false holds" maxLength={200} /></label>
          <button type="button" id="toggle-checks" className={'v3-btn ' + (on ? 'v3-btn-danger' : 'v3-btn-primary')} disabled={busy || !h || reason.trim().length < 5} onClick={() => setRequest(on ? { title: 'Pause all safety checks?', body: 'Scam payments will go through until you turn checks back on.', accept: 'Pause checks', cancel: 'Keep checks on', danger: true } : { title: 'Turn safety checks back on?', body: 'Risky payments will be paused again straight away.', accept: 'Turn on' })}>{on ? 'Pause safety checks' : 'Turn checks back on'}</button>
          {controls?.checks?.updated_at && <p className="v3-mono">Last changed {fmtDateTime(controls.checks.updated_at)}{controls.checks.reason ? ': ' + controls.checks.reason : ''}</p>}
        </section>
        <section className="v3-card" aria-labelledby="key-h">
          <div className="v3-card-head"><h3 id="key-h">Operator key</h3><span className={'v3-pill ' + (hasKey ? 'is-ok' : 'is-gray')}>{hasKey ? 'Added' : h?.features?.auth_required ? 'Needed' : 'Optional'}</span></div>
          <p className="k-text">Your key decides what you can do: view cases, resolve them, or change settings. It stays in this browser tab and is forgotten when you close it.</p>
          <form onSubmit={(e) => { e.preventDefault(); setOperatorKey(key.trim()); setHasKey(!!key.trim()); setKey(''); toast.success('Key added for this tab.'); load(); }}>
            <label className="k-label">Key<input className="k-input" type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} /></label>
            <div style={{ display: 'flex', gap: 8 }}><button type="submit" className="v3-btn v3-btn-primary" disabled={!key.trim()}>Add key</button>{hasKey && <button type="button" className="v3-btn v3-btn-outline" onClick={() => { setOperatorKey(''); setHasKey(false); }}>Remove</button>}</div>
          </form>
        </section>
        <section className="v3-card k-wide" aria-labelledby="svc-h">
          <div className="v3-card-head"><h3 id="svc-h">Service</h3></div>
          <dl><Row k="Version">{h?.version || '—'}</Row><Row k="Cases stored">{h?.case_store?.cases ?? '—'}</Row><Row k="Languages">English, Hindi, Marathi</Row><Row k="Wording of questions">{llm.mode === 'offline' ? 'Approved templates' : 'Language model, with approved templates as backup'}</Row>{llm.calls > 0 && <Row k="Times the backup was used">{llm.fallbacks} of {llm.calls}</Row>}<Row k="Sign-in">{h?.features?.auth_required ? 'Required' : 'Open demo'}</Row></dl>
        </section>
      </div>
      <Confirm request={request} onSettle={change} />
    </main>
  );
}
