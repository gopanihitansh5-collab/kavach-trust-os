'use client';
import { useEffect, useState } from 'react';

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/* Counts the first number in an element's text up to the value already on the page. */
function countUp(el) {
  const full = el.textContent;
  const m = full.match(/[\d,]+/);
  const to = m && Number(m[0].replaceAll(',', ''));
  if (!to) return;
  const t0 = performance.now();
  const tick = (t) => {
    const k = Math.min(1, (t - t0) / 1100);
    el.textContent = k === 1 ? full : full.replace(m[0], Math.round(to * (1 - (1 - k) ** 4)).toLocaleString('en-IN'));
    if (k < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

/* Scroll reveals, counting numbers and the floating nav.  Nothing is hidden until this has
   run, so the page reads normally without scripts. */
export default function Motion() {
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    const root = document.querySelector('.lp');
    const nav = root.querySelector('.lp-nav');
    const onScroll = () => nav.classList.toggle('is-stuck', scrollY > 24);
    onScroll();
    addEventListener('scroll', onScroll, { passive: true });
    if (still()) return () => removeEventListener('scroll', onScroll);

    const io = new IntersectionObserver((entries) => entries.forEach((e) => {
      if (!e.isIntersecting) return;
      io.unobserve(e.target);
      e.target.classList.add('is-seen');
      if (e.target.hasAttribute('data-count')) countUp(e.target);
    }), { threshold: 0.15, rootMargin: '0px 0px -6% 0px' });

    root.querySelectorAll('[data-rise]').forEach((el) => {
      if (el.getBoundingClientRect().top > innerHeight * 0.9) el.classList.add('will-rise');
      io.observe(el);
    });
    root.querySelectorAll('[data-count]').forEach((el) => io.observe(el));
    return () => { io.disconnect(); removeEventListener('scroll', onScroll); };
  }, []);

  function toggle() {
    const next = !paused;
    setPaused(next);
    document.querySelector('.lp').toggleAttribute('data-paused', next);
  }
  return <button type="button" className="lp-pause" aria-pressed={paused} onClick={toggle}>{paused ? 'Play animation' : 'Pause animation'}</button>;
}
