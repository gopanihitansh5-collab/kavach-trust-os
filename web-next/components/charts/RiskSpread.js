'use client';
import { num, pct, statusLabel } from '@/lib/ops';
import { DataTable, plural, useTip } from './parts';

const BINS = 20; // 5 points each, so a 35% limit falls on an edge
const PLOT = 132;

/* How risky each payment looked at the moment it was made, against the limit that decides
   whether the customer is asked questions first. */
export default function RiskSpread({ cases, policy, total }) {
  const { box, bind, node } = useTip();
  const scored = (cases || []).map((c) => ({ status: c.status, risk: num(c.risk_score, null) })).filter((c) => c.risk != null);
  if (!scored.length) return <p className="ch-empty">No risk scores yet. Each payment appears here as soon as it is checked.</p>;
  const bins = Array.from({ length: BINS }, (_, i) => ({ i, range: i * 5 + '–' + (i + 1) * 5 + '%', items: [] }));
  scored.forEach((c) => bins[Math.max(0, Math.min(BINS - 1, Math.floor(c.risk * BINS + 1e-9)))].items.push(c));
  const max = Math.max(...bins.map((b) => b.items.length));
  const ask = num(policy?.voice_threshold, null);
  const asked = ask == null ? 0 : scored.filter((c) => c.risk >= ask).length;
  const ended = (items) => {
    const by = {};
    items.forEach((c) => { by[c.status] = (by[c.status] || 0) + 1; });
    return Object.entries(by).sort((a, b) => b[1] - a[1]).map(([s, n]) => statusLabel(s) + ': ' + n);
  };
  return (
    <div className="ch" ref={box}>
      {ask != null && (
        <div className="ch-sides">
          <p style={{ width: ask * 100 + '%' }}><b>{scored.length - asked}</b> sent straight away</p>
          <p><b>{asked}</b> questioned first</p>
        </div>
      )}
      <div className="ch-hist" style={{ height: PLOT + 22 }}>
        {ask != null && <span className="ch-limit" style={{ left: ask * 100 + '%' }} aria-hidden="true" />}
        {bins.map((b) => (b.items.length ? (
          <span key={b.i} role="img" tabIndex={0} className="ch-hist-bin" aria-label={b.range + ' risk: ' + plural(b.items.length, 'payment') + '. ' + ended(b.items).join(', ')}
            {...bind(b.i, <><b>{plural(b.items.length, 'payment')}</b><span>{b.range} risk</span>{ended(b.items).map((t) => <span key={t}>{t}</span>)}</>)}>
            <em>{b.items.length}</em><i style={{ height: Math.max(3, (b.items.length / max) * PLOT) }} />
          </span>
        ) : <span key={b.i} className="ch-hist-bin" aria-hidden="true" />))}
      </div>
      <div className="ch-scale" aria-hidden="true">
        <span style={{ left: 0 }}>0%</span>
        {ask != null && <span className="is-limit" style={{ left: ask * 100 + '%' }}>{pct(ask)} limit</span>}
        <span style={{ left: '100%' }}>100%</span>
      </div>
      <p className="ch-axis">Risk when the payment was made</p>
      {node}
      {policy?.release_below != null && policy?.block_above != null && (
        <p className="ch-note">The customer’s answers then raise or lower the risk. If it ends below {pct(policy.release_below)} the payment goes through, at {pct(policy.block_above)} or more it is blocked, and in between it is held.</p>
      )}
      {total > scored.length && <p className="ch-note">Shows the latest {scored.length} of {total.toLocaleString('en-IN')} payments.</p>}
      <DataTable caption="Payments by risk when made" head={['Risk', 'Payments', 'How they ended']} rows={bins.filter((b) => b.items.length).map((b) => [b.range, b.items.length, ended(b.items).join(', ')])} />
    </div>
  );
}
