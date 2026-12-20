'use client';
import { useEffect, useRef, useState } from 'react';

const CALL = `check_payment({
  payee_vpa:  "rbi.safe.acct9@okaxis",
  payee_name: "Safe Custody Account",
  amount:     48000,
  on_call:    true
})`;
const REPLY = `

{
  "allowed":   false,
  "next_step": "Do not pay. Ask the account
                holder to complete the
                safety check themselves."
}`;
const ALL = CALL + REPLY;

/* An agent types the call, waits, and the answer comes back.  The untyped part stays in the
   layout (hidden), so the box never changes size and the full text is there without scripts. */
export default function TypedCode() {
  const box = useRef(null);
  const [n, setN] = useState(ALL.length);

  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    const el = box.current;
    let timer, at = 0, seen = false;
    const step = () => {
      let wait = 34;
      if (!seen || document.hidden || el.closest('[data-paused]')) wait = 300;
      else if (at >= ALL.length) { at = 0; wait = 500; setN(0); }
      else {
        at = Math.min(ALL.length, at + (at < CALL.length ? 1 : 3));
        if (at >= CALL.length && at < CALL.length + 3) { at = CALL.length + 2; wait = 950; }
        if (at >= ALL.length) wait = 6500;
        setN(at);
      }
      timer = setTimeout(step, wait);
    };
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting && !timer) { setN(0); timer = setTimeout(step, 400); }
      seen = e.isIntersecting;
    }, { threshold: 0.4 });
    io.observe(el);
    return () => { clearTimeout(timer); io.disconnect(); };
  }, []);

  const waiting = n >= CALL.length && n < CALL.length + 3;
  return (
    <pre ref={box} className="lp-code" data-rise="" tabIndex={0} role="img" aria-label="Example: an agent calls check_payment for ₹48,000 to Safe Custody Account. Kavach answers: allowed is false. Do not pay. Ask the account holder to complete the safety check themselves.">
      <code>{ALL.slice(0, Math.min(n, CALL.length))}<b>{ALL.slice(CALL.length, Math.max(n, CALL.length))}</b>{n < ALL.length && <i className={waiting ? 'is-waiting' : ''} />}<span>{ALL.slice(n)}</span></code>
    </pre>
  );
}
