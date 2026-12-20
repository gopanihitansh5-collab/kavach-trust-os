'use client';
import { share } from './parts';

const PLOT = 168; // height, in px, that stands for every payment checked
const ROW = 58; // least height that fits a label
const GAP = 10;

/* Held and Blocked come from the summary's stage counts, which already include payments that were
   cancelled, released or reported later.  Everything else follows from the case statuses. */
function decisions(summary) {
  const k = summary?.kpis || {};
  const stage = (s) => (summary?.funnel || []).find((f) => f.stage === s)?.count || 0;
  const total = stage('Screened') || k.payments_screened || 0;
  const blocked = stage('Blocked');
  const through = (k.released || 0) + (k.reported_after_release || 0);
  const waiting = k.in_review || 0;
  const reportedAfterBlock = Math.max(0, blocked - (k.blocked || 0));
  const reportedAfterHold = Math.max(0, (k.reported || 0) - reportedAfterBlock - (k.reported_after_release || 0));
  const held = stage('Held') + reportedAfterHold;
  const other = Math.max(0, total - blocked - through - waiting - held);
  const list = (parts) => parts.filter(([n]) => n > 0).map(([n, words]) => n.toLocaleString('en-IN') + ' ' + words).join(', ');
  return {
    total,
    rows: [
      { key: 'through', name: 'Let through', count: through, note: list([[k.reported_after_release, 'reported as fraud later']]) || 'Money was sent as normal' },
      { key: 'held', name: 'Held', count: held, note: list([[k.held, 'on hold now'], [k.cancelled_hold, 'cancelled'], [k.released_after_hold, 'released later'], [reportedAfterHold, 'reported as fraud']]) },
      { key: 'blocked', name: 'Blocked', count: blocked, note: list([[reportedAfterBlock, 'also reported as fraud']]) || 'Stopped before money moved' },
      { key: 'waiting', name: 'No decision yet', count: waiting, note: 'Waiting for the customer’s answers' },
      ...(other ? [{ key: 'other', name: 'Other', count: other, note: 'Ended another way' }] : []),
    ],
  };
}

export default function DecisionFlow({ summary }) {
  const { total, rows } = decisions(summary);
  if (!total) return <p className="ch-empty">No payments have been checked yet.</p>;
  const unit = PLOT / total;
  let y = 0;
  const laid = rows.map((r) => {
    const size = r.count * unit;
    const height = Math.max(ROW, size);
    const row = { ...r, size, height, top: y, mark: y + (height - size) / 2 };
    y += height + GAP;
    return row;
  });
  const H = y - GAP;
  const start = (H - PLOT) / 2;
  let from = start;
  const ribbons = laid.filter((r) => r.count).map((r) => {
    const a = from;
    const b = from + r.size;
    from = b;
    return { key: r.key, d: `M0 ${a}C50 ${a} 50 ${r.mark} 100 ${r.mark}V${r.mark + r.size}C50 ${r.mark + r.size} 50 ${b} 0 ${b}Z` };
  });
  return (
    <div className="ch ch-flow" style={{ '--h': H + 'px' }}>
      <div className="ch-flow-from"><strong>{total.toLocaleString('en-IN')}</strong><span>{total === 1 ? 'payment' : 'payments'} checked</span></div>
      <div className="ch-flow-plot" aria-hidden="true">
        <i className="ch-flow-all" style={{ top: start, height: PLOT }} />
        <svg viewBox={'0 0 100 ' + H} preserveAspectRatio="none">{ribbons.map((r) => <path key={r.key} className={'is-' + r.key} d={r.d} />)}</svg>
        {laid.map((r) => <i key={r.key} className={'ch-flow-end is-' + r.key} style={{ top: r.count ? r.mark : r.top + r.height / 2 - 1, height: r.count ? r.size : 2 }} />)}
      </div>
      <ul className="ch-flow-to" style={{ gap: GAP }}>
        {laid.map((r) => (
          <li key={r.key} className={r.count ? '' : 'is-none'} style={{ height: r.height }}>
            <span className="ch-flow-name">{r.name}</span>
            <span className="ch-flow-count"><b>{r.count.toLocaleString('en-IN')}</b> {share(r.count, total)}</span>
            <small>{r.count ? r.note : 'None so far'}</small>
          </li>
        ))}
      </ul>
    </div>
  );
}
