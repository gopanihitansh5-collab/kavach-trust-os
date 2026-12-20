'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import '@/app/analytics/charts.css';

export const plural = (n, one, many) => Number(n || 0).toLocaleString('en-IN') + ' ' + (Number(n) === 1 ? one : many || one + 's');

/* Whole-number share.  A part that exists never reads as 0%, nor as 100% while something else remains. */
export function share(part, whole) {
  if (!whole || !part) return '0%';
  const v = (part / whole) * 100;
  if (v < 1) return '<1%';
  if (v > 99 && v < 100) return '>99%';
  return Math.round(v) + '%';
}

/* One tooltip per chart.  It opens on hover and on keyboard focus, closes on Escape, and stays
   inside the chart's own box so it can never widen the page. */
export function useTip() {
  const box = useRef(null);
  const tip = useRef(null);
  const [at, setAt] = useState(null);
  const hide = useCallback(() => setAt(null), []);

  const bind = (id, content) => {
    const show = (e) => {
      const host = box.current?.getBoundingClientRect();
      const mark = e.currentTarget.getBoundingClientRect();
      if (host) setAt({ id, content, x: mark.left - host.left + mark.width / 2, y: mark.top - host.top });
    };
    return { onPointerEnter: show, onPointerLeave: hide, onFocus: show, onBlur: hide, 'data-on': at?.id === id || undefined };
  };

  useEffect(() => {
    if (!at) return undefined;
    const half = tip.current.offsetWidth / 2;
    const width = box.current.clientWidth;
    tip.current.style.left = Math.max(half, Math.min(width - half, at.x)) + 'px';
    tip.current.style.top = at.y + 'px';
    const key = (e) => { if (e.key === 'Escape') hide(); };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [at, hide]);

  const node = at && <div ref={tip} className="ch-tip" aria-hidden="true">{at.content}</div>;
  return { box, bind, node };
}

export function DataTable({ caption, head, rows }) {
  return (
    <details className="ch-data">
      <summary>View as table</summary>
      <table className="ch-table">
        <caption className="ch-sr">{caption}</caption>
        <thead><tr>{head.map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
        <tbody>{rows.map((r) => <tr key={r[0]}>{r.map((v, i) => (i ? <td key={i}>{v}</td> : <th key={i} scope="row">{v}</th>))}</tr>)}</tbody>
      </table>
    </details>
  );
}
