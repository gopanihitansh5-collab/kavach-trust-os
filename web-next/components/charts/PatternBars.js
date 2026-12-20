'use client';
import { inr, inrCompact, typologyRowLabel } from '@/lib/ops';
import { DataTable, plural, share, useTip } from './parts';

/* Scam patterns ranked by the money involved.  Bar length is rupees; the case count sits with the name. */
export default function PatternBars({ patterns, limit, table = true }) {
  const { box, bind, node } = useTip();
  const all = [...(patterns || [])].sort((a, b) => (b.value || 0) - (a.value || 0));
  if (!all.length) return <p className="ch-empty">No scam pattern has been matched yet. Patterns appear here once a payment is questioned, held or blocked.</p>;
  const rows = limit ? all.slice(0, limit) : all;
  const max = Math.max(...all.map((t) => t.value || 0), 1);
  const total = all.reduce((n, t) => n + (t.value || 0), 0);
  const name = (t) => typologyRowLabel(t.typology);
  const average = (t) => inr(Math.round((t.value || 0) / Math.max(1, t.count)));
  return (
    <div className="ch" ref={box}>
      <ul className="ch-rank">
        {rows.map((t) => (
          <li key={t.typology} tabIndex={0} {...bind(t.typology, <><b>{inr(t.value)}</b><span>{share(t.value, total)} of the value in all patterns</span>{t.count > 1 && <span>{average(t)} a case on average</span>}</>)}>
            <span className="ch-rank-name">{name(t)}<small>{plural(t.count, 'case')}</small></span>
            <span className="ch-rank-value">{inrCompact(t.value)}</span>
            <span className="ch-rank-track" aria-hidden="true"><i style={{ width: ((t.value || 0) / max) * 100 + '%' }} /></span>
          </li>
        ))}
      </ul>
      {node}
      {table && <DataTable caption="Scam patterns by value" head={['Pattern', 'Cases', 'Value', 'Share']} rows={all.map((t) => [name(t), t.count, inr(t.value), share(t.value, total)])} />}
    </div>
  );
}
