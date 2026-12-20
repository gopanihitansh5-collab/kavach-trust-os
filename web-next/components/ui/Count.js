'use client';
import { useEffect, useRef } from 'react';

/* A figure that counts up once when it first appears; later updates just replace it. */
export default function Count({ children }) {
  const ref = useRef(null);
  const text = String(children);
  useEffect(() => {
    const el = ref.current, full = el.textContent, m = full.match(/[\d,]+(\.\d+)?/);
    const to = m ? Number(m[0].replaceAll(',', '')) : 0;
    if (!to || matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    const places = (m[0].split('.')[1] || '').length, node = el.firstChild, t0 = performance.now();
    let id = requestAnimationFrame(function tick(t) {
      const k = Math.min(1, Math.max(0, t - t0) / 800);
      node.data = k === 1 ? full : full.replace(m[0], (to * (1 - (1 - k) ** 4)).toLocaleString('en-IN', { minimumFractionDigits: places, maximumFractionDigits: places }));
      if (k < 1) id = requestAnimationFrame(tick);
    });
    return () => { cancelAnimationFrame(id); node.data = full; };
  }, []);
  return <span ref={ref}>{text}</span>;
}
