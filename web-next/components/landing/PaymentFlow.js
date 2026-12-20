'use client';
import { useEffect, useRef } from 'react';

/* Payments travel left to right through a checkpoint.  Most pass; the red ones are stopped
   there and fade.  Decorative: hidden from assistive tech, still when motion is reduced. */
export default function PaymentFlow() {
  const ref = useRef(null);

  useEffect(() => {
    const cv = ref.current;
    const host = cv.parentElement;
    const page = cv.closest('.lp');
    const g = cv.getContext('2d');
    const quiet = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let w = 0, h = 0, frame = 0, last = 0, visible = true, dots = [], pulse = [];
    const lane = (d, x) => d.y * h + Math.sin(x / w * 5 + d.p) * d.a;
    const fresh = (x) => ({ x, y: 0.1 + Math.random() * 0.85, p: Math.random() * 6, a: 8 + Math.random() * 26, v: 34 + Math.random() * 58, r: 1.1 + Math.random() * 1.5, bad: Math.random() < 0.13, stop: 0 });

    function size() {
      const dpr = Math.min(devicePixelRatio || 1, 1.5);
      w = host.clientWidth; h = host.clientHeight;
      cv.width = w * dpr; cv.height = h * dpr;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      dots = Array.from({ length: Math.round(Math.min(90, w / 15)) }, () => { const d = fresh(Math.random() * w); if (d.x > w * 0.5) d.bad = false; return d; });
      draw(0);
    }

    function draw(dt) {
      g.clearRect(0, 0, w, h);
      const gate = w * 0.5;
      const line = g.createLinearGradient(0, 0, 0, h);
      line.addColorStop(0, 'rgba(53,205,185,0)'); line.addColorStop(0.5, 'rgba(53,205,185,.34)'); line.addColorStop(1, 'rgba(53,205,185,0)');
      g.fillStyle = line; g.fillRect(gate, 0, 1, h);
      for (const d of dots) {
        if (d.bad && d.x >= gate - 6) {
          if (!d.stop) pulse.push({ x: gate, y: lane(d, d.x), t: 0 });
          d.stop += dt;
          if (d.stop > 1.6) Object.assign(d, fresh(-20));
        } else {
          d.x += d.v * dt;
          if (d.x > w + 40) Object.assign(d, fresh(-20));
        }
        const fade = d.stop ? Math.max(0, 1 - d.stop / 1.6) : 1;
        const rgb = d.bad ? '255,107,97' : d.x > gate ? '53,205,185' : '169,183,202';
        const y = lane(d, d.x);
        if (!d.stop) {
          const tail = g.createLinearGradient(d.x - 46, 0, d.x, 0);
          tail.addColorStop(0, `rgba(${rgb},0)`); tail.addColorStop(1, `rgba(${rgb},.3)`);
          g.strokeStyle = tail; g.lineWidth = 1; g.beginPath(); g.moveTo(d.x - 46, lane(d, d.x - 46)); g.lineTo(d.x, y); g.stroke();
        }
        g.fillStyle = `rgba(${rgb},${0.75 * fade})`;
        g.beginPath(); g.arc(d.x, y, d.bad ? d.r + 1 : d.r, 0, 7); g.fill();
      }
      pulse = pulse.filter((q) => (q.t += dt) < 1);
      for (const q of pulse) { g.strokeStyle = `rgba(255,107,97,${0.6 * (1 - q.t)})`; g.lineWidth = 1.5; g.beginPath(); g.arc(q.x, q.y, 4 + q.t * 24, 0, 7); g.stroke(); }
    }

    function loop(t) {
      frame = 0;
      if (!visible || document.hidden) return;
      if (t - last > 30) { const dt = Math.min(0.06, (t - last) / 1000); last = t; if (!page.hasAttribute('data-paused')) draw(dt); }
      frame = requestAnimationFrame(loop);
    }
    const wake = () => { if (!quiet && !frame) frame = requestAnimationFrame(loop); };
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) wake(); });
    const ro = new ResizeObserver(size);
    size(); io.observe(cv); ro.observe(host); wake();
    document.addEventListener('visibilitychange', wake);
    return () => { cancelAnimationFrame(frame); io.disconnect(); ro.disconnect(); document.removeEventListener('visibilitychange', wake); };
  }, []);

  return <canvas ref={ref} className="lp-flow" aria-hidden="true" />;
}
