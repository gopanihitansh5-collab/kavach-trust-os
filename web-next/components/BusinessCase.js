'use client';
import { useEffect, useRef, useState } from 'react';
import Icon from '@/components/Icon';
import { inrCompact } from '@/lib/ops';

const FIELDS = [
  ['checks', 'Risky payments checked each month', 1000, 500000, 1000, (v) => v.toLocaleString('en-IN')],
  ['scam', 'Of those, how many are scams', 0.5, 20, 0.5, (v) => v + '%'],
  ['loss', 'Average loss when a scam succeeds', 2000, 100000, 1000, inrCompact],
  ['stop', 'Scams Kavach stops', 10, 90, 5, (v) => v + '%'],
  ['cost', 'Cost of each check', 1, 10, 0.5, (v) => '₹' + v],
];

/* Examples the sliders move between until the reader takes over.  "Scams Kavach stops" stays
   at the pilot target in all of them, so the demo never implies a better result. */
const EXAMPLES = [
  { checks: 50000, scam: 3, loss: 15000, cost: 3 },
  { checks: 180000, scam: 4.5, loss: 24000, cost: 2.5 },
  { checks: 320000, scam: 2, loss: 42000, cost: 2 },
  { checks: 110000, scam: 7, loss: 9000, cost: 4 },
];

/* Glides to the new total so a change is easy to follow. */
function useGlide(target) {
  const [shown, setShown] = useState(target);
  const now = useRef(target);
  useEffect(() => {
    const from = now.current, t0 = performance.now();
    const ms = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 320;
    let id = requestAnimationFrame(function tick(t) {
      const k = ms ? Math.min(1, Math.max(0, t - t0) / ms) : 1;
      now.current = from + (target - from) * (1 - (1 - k) ** 3);
      setShown(now.current);
      if (k < 1) id = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(id);
  }, [target]);
  return shown;
}

/* Arithmetic on the reader's own numbers, so nothing here is presented as a result. */
export default function BusinessCase() {
  const [v, setV] = useState({ checks: 50000, scam: 3, loss: 15000, stop: 40, cost: 3 });
  const [mine, setMine] = useState(false);
  const box = useRef(null);

  useEffect(() => {
    if (mine || matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    const el = box.current;
    let i = 0, id = 0, t0 = 0, seen = false, over = false;
    const MOVE = 1500, HOLD = 2200;
    const tick = (t) => {
      id = 0;
      if (!seen || document.hidden) return;
      id = requestAnimationFrame(tick);
      if (over || el.closest('[data-paused]')) { t0 = 0; return; }
      if (!t0) t0 = t + HOLD;
      if (t < t0) return;
      const from = EXAMPLES[i], to = EXAMPLES[(i + 1) % EXAMPLES.length];
      const k = Math.min(1, (t - t0) / MOVE), ease = k < 0.5 ? 4 * k ** 3 : 1 - (2 - 2 * k) ** 3 / 2;
      setV((old) => {
        const next = { ...old };
        for (const [key, , , , step] of FIELDS) if (key in to) next[key] = Math.round((from[key] + (to[key] - from[key]) * ease) / step) * step;
        return FIELDS.some(([key]) => next[key] !== old[key]) ? next : old;
      });
      if (k === 1) { i = (i + 1) % EXAMPLES.length; t0 = t + HOLD; }
    };
    const wake = () => { if (seen && !id) { t0 = 0; id = requestAnimationFrame(tick); } };
    const io = new IntersectionObserver(([e]) => { seen = e.isIntersecting; wake(); }, { threshold: 0.35 });
    const enter = (e) => { if (e.pointerType === 'mouse') over = true; };
    const leave = () => { over = false; };
    io.observe(el);
    el.addEventListener('pointerenter', enter); el.addEventListener('pointerleave', leave); document.addEventListener('visibilitychange', wake);
    return () => { cancelAnimationFrame(id); io.disconnect(); el.removeEventListener('pointerenter', enter); el.removeEventListener('pointerleave', leave); document.removeEventListener('visibilitychange', wake); };
  }, [mine]);

  /* one press moves about a twentieth of the range, so every slider feels the same */
  function nudge(key, dir) {
    const [, , min, max, step] = FIELDS.find((f) => f[0] === key);
    const jump = Math.max(step, Math.round((max - min) / 20 / step) * step);
    setV((old) => ({ ...old, [key]: Math.min(max, Math.max(min, old[key] + dir * jump)) }));
  }
  const saved = v.checks * (v.scam / 100) * v.loss * (v.stop / 100);
  const glide = useGlide(saved);
  const spend = v.checks * v.cost;
  return (
    <div className="lp-calc" ref={box}>
      <div className="lp-sliders" onPointerDown={() => setMine(true)} onFocus={() => setMine(true)}>
        {FIELDS.map(([key, label, min, max, step, show]) => (
          <div key={key}>
            <span><label htmlFor={'bc-' + key}>{label}</label><b>{show(v[key])}</b></span>
            <div className="lp-range">
              <button type="button" className="lp-step-btn" aria-label={'Lower: ' + label} disabled={v[key] <= min} onClick={() => nudge(key, -1)}><Icon name="arrow-left" /></button>
              <input id={'bc-' + key} type="range" min={min} max={max} step={step} value={v[key]} aria-valuetext={String(show(v[key]))} onChange={(e) => setV({ ...v, [key]: Number(e.target.value) })} />
              <button type="button" className="lp-step-btn" aria-label={'Raise: ' + label} disabled={v[key] >= max} onClick={() => nudge(key, 1)}><Icon name="arrow-right" /></button>
            </div>
          </div>
        ))}
      </div>
      <div className="lp-total">
        <p>Customer money kept safe each month</p>
        <strong aria-hidden="true">{inrCompact(glide)}</strong><span className="sr-only" role="status">{mine ? inrCompact(saved) : ''}</span>
        <dl><div><dt>Cost of checks</dt><dd>{inrCompact(spend)}</dd></div><div><dt>Saved for each ₹1 spent</dt><dd>₹{Math.round(saved / spend).toLocaleString('en-IN')}</dd></div></dl>
        <small>{mine ? 'Your assumptions, not measured results.' : 'Example figures, not measured results. Move any slider to use your own.'} The 40% start is the pilot target.</small>
      </div>
    </div>
  );
}
