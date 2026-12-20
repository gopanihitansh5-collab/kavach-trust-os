'use client';
import { useEffect, useRef, useState } from 'react';
import Icon from '@/components/Icon';

/* A row that slides: swipe, trackpad, keyboard or the arrow buttons.  The arrows show only
   when there is more to see, so a wide screen gets a plain row.
   With `glide` (pixels a second) it drifts without stopping and loops with no visible seam,
   waiting while someone is pointing at it or using it. */
export default function Slider({ title, label, className = '', glide = 0, children }) {
  const row = useRef(null);
  const [at, setAt] = useState({ start: true, end: true });

  useEffect(() => {
    const el = row.current;
    const read = () => setAt({ start: el.scrollLeft < 8, end: el.scrollLeft + el.clientWidth > el.scrollWidth - 8 });
    read();
    el.addEventListener('scroll', read, { passive: true });
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => { el.removeEventListener('scroll', read); ro.disconnect(); };
  }, []);

  useEffect(() => {
    const el = row.current;
    if (!glide || matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    const box = el.parentElement;
    const own = [...el.children];
    const copies = own.map((li) => {
      const c = li.cloneNode(true);
      c.setAttribute('aria-hidden', 'true');
      c.querySelectorAll('a').forEach((a) => { a.tabIndex = -1; });
      return el.appendChild(c);
    });
    const lap = () => copies[0].offsetLeft - own[0].offsetLeft;
    el.classList.add('is-gliding');
    let id = 0, last = 0, pos = 0, seen = false, over = false, quietUntil = 0;
    const tick = (t) => {
      id = 0;
      if (!seen || document.hidden) return;
      id = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (t - last) / 1000);
      last = t;
      if (over || Date.now() < quietUntil || box.querySelector(':focus-visible') || el.closest('[data-paused]')) { pos = el.scrollLeft; return; }
      pos += glide * dt;
      if (pos >= lap()) pos -= lap();
      el.scrollLeft = pos;
    };
    const wake = () => { if (seen && !id) { last = performance.now(); pos = el.scrollLeft; id = requestAnimationFrame(tick); } };
    const io = new IntersectionObserver(([e]) => { seen = e.isIntersecting; wake(); });
    const enter = (e) => { if (e.pointerType === 'mouse') over = true; };
    const leave = () => { over = false; };
    const touch = () => { quietUntil = Date.now() + 2500; };
    io.observe(el);
    el.addEventListener('pointerenter', enter); el.addEventListener('pointerleave', leave); box.addEventListener('pointerdown', touch); box.addEventListener('click', touch); document.addEventListener('visibilitychange', wake);
    return () => {
      cancelAnimationFrame(id); io.disconnect(); copies.forEach((c) => c.remove()); el.classList.remove('is-gliding');
      el.removeEventListener('pointerenter', enter); el.removeEventListener('pointerleave', leave); box.removeEventListener('pointerdown', touch); box.removeEventListener('click', touch); document.removeEventListener('visibilitychange', wake);
    };
  }, [glide]);

  function move(dir) {
    const el = row.current;
    if (el.classList.contains('is-gliding')) {
      const half = el.children[el.children.length / 2].offsetLeft - el.children[0].offsetLeft;
      if (dir < 0 && el.scrollLeft < el.children[1].offsetLeft - el.children[0].offsetLeft) el.scrollLeft += half;
      if (dir > 0 && el.scrollLeft > half) el.scrollLeft -= half;
    }
    const step = el.children.length > 1 ? el.children[1].offsetLeft - el.children[0].offsetLeft : el.clientWidth;
    el.scrollBy({ left: dir * step, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }

  const fits = at.start && at.end;
  return (
    <div className="sl">
      <header className="sl-head">
        {title}
        {!fits && (
          <div className="sl-arrows">
            <button type="button" aria-label={'Previous: ' + label} disabled={!glide && at.start} onClick={() => move(-1)}><Icon name="arrow-left" /></button>
            <button type="button" aria-label={'Next: ' + label} disabled={!glide && at.end} onClick={() => move(1)}><Icon name="arrow-right" /></button>
          </div>
        )}
      </header>
      <ul ref={row} className={'sl-row ' + className} tabIndex={fits ? undefined : 0} aria-label={label}>{children}</ul>
    </div>
  );
}
