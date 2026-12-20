'use client';
import { inr, inrCompact, pretty } from '@/lib/ops';
import { plural, share, useTip } from './parts';

const GROUPS = [
  { key: 'safe', name: 'Kept safe', of: ['blocked', 'cancelled_hold', 'reported'] },
  { key: 'held', name: 'On hold', of: ['held'] },
  { key: 'waiting', name: 'No decision yet', of: ['in_review'] },
  { key: 'through', name: 'Let through', of: ['released', 'released_after_hold'] },
];
const KNOWN = GROUPS.flatMap((g) => g.of);
const PART = { blocked: 'Blocked', cancelled_hold: 'Hold cancelled', reported: 'Reported as fraud', released: 'Released', released_after_hold: 'Released after a hold' };

/* One whole, split into parts: every rupee checked, by where it ended up. */
export default function MoneyBar({ outcomes }) {
  const { box, bind, node } = useTip();
  const list = outcomes || [];
  const groups = [...GROUPS, { key: 'other', name: 'Other', of: list.map((o) => o.status).filter((s) => !KNOWN.includes(s)) }]
    .map((g) => {
      const parts = list.filter((o) => g.of.includes(o.status));
      return { ...g, parts, count: parts.reduce((n, o) => n + o.count, 0), value: parts.reduce((n, o) => n + (o.value || 0), 0) };
    })
    .filter((g) => g.key !== 'other' || g.count);
  const total = groups.reduce((n, g) => n + g.value, 0);
  if (!total) return <p className="ch-empty">No money has been checked yet.</p>;
  const row = (label, o) => <><th scope="row">{label}</th><td>{o.count.toLocaleString('en-IN')}</td><td>{inr(o.value)}</td><td>{share(o.value, total)}</td></>;
  return (
    <div className="ch" ref={box}>
      <p className="ch-total"><strong>{inrCompact(total)}</strong> checked in total</p>
      <div className="ch-whole" role="group" aria-label="Money checked, by where it ended up">
        {groups.filter((g) => g.value).map((g) => (
          <span key={g.key} role="img" tabIndex={0} className={'is-' + g.key} style={{ flexGrow: g.value }} aria-label={g.name + ': ' + inr(g.value) + ', ' + share(g.value, total) + ', ' + plural(g.count, 'payment')}
            {...bind(g.key, <><b>{inr(g.value)}</b><span>{g.name}, {share(g.value, total)}</span><span>{plural(g.count, 'payment')}</span></>)} />
        ))}
      </div>
      {node}
      <table className="ch-table ch-money">
        <caption className="ch-sr">Money checked, by where it ended up</caption>
        <thead><tr><th scope="col">Outcome</th><th scope="col">Payments</th><th scope="col">Value</th><th scope="col">Share</th></tr></thead>
        {groups.map((g) => (
          <tbody key={g.key} className={g.count ? '' : 'is-none'}>
            <tr>{row(<><i className={'ch-key is-' + g.key} aria-hidden="true" />{g.name}</>, g)}</tr>
            {g.parts.length > 1 && g.parts.map((o) => <tr key={o.status} className="is-part">{row(PART[o.status] || pretty(o.status), o)}</tr>)}
          </tbody>
        ))}
      </table>
    </div>
  );
}
