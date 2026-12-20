'use client';
import { useEffect, useRef, useState } from 'react';
import Icon from '@/components/Icon';

const STEPS = [
  ['phone', 'A payment is about to leave', 'Your app sends the amount, the payee and whether the customer is on a call.'],
  ['search', 'Agents investigate', 'Six agents look at the amount, the payee, linked accounts, known scam scripts and the conversation.'],
  ['chat', 'The customer is asked', 'Only if it looks risky. Kavach picks the question most likely to change the outcome.'],
  ['scale', 'Policy decides', 'Fixed rules release, hold or block the payment. No language model can change the result.'],
  ['bell', 'Someone they trust is told', 'When a payment is blocked, the contact the customer chose gets an alert. Simulated for now.'],
  ['doc', 'A receipt is written', 'The evidence and the decision are sealed into a tamper-evident record.'],
];
const SHORT = ['Payment', 'Agents', 'Question', 'Policy', 'Alert', 'Receipt'];

/* Example payments; the scores match what the demo gives these three. */
const EXAMPLES = [
  { end: 2, payee: 'Safe Custody Account', amount: '₹48,000', facts: ['New payee', 'On a 40 minute call'], found: ['Amount is far above usual', 'Payee reported 3 times', 'Digital arrest script'], ask: 'Is someone on a call asking you to make this payment?', say: 'Yes, a police officer', risk: 100, show: '100%' },
  { end: 1, payee: 'Rohit Kumar', amount: '₹15,000', facts: ['New account', 'Not on a call'], found: ['Amount is above usual', 'Account is 4 days old', 'Could be a family impersonator'], ask: 'Have you spoken to Rohit on his old number?', say: 'No, only on chat', risk: 69, show: '69%' },
  { end: 0, payee: 'Sharma Kirana Store', amount: '₹480', facts: ['Known shop', 'Not on a call'], found: ['Amount is normal', 'Paid many times before', 'No scam script matches'], risk: 1, show: 'Under 1%' },
];
const ENDS = [
  ['green', 'shield-check', 'Let through', 'Risk below 30%', 'The payment carries on as normal.'],
  ['amber', 'clock', 'Hold for 60 minutes', 'Risk from 30% to 74%', 'Time to call someone on a number they already have.'],
  ['red', 'shield-alert', 'Block and alert', 'Risk of 75% or more', 'The money stays put and a trusted contact is told.'],
];

function Scene({ step, ex }) {
  if (step === 0) return <div className="hw-card"><span>Paying</span><strong>{ex.payee}</strong><b>{ex.amount}</b><div className="hw-tags">{ex.facts.map((f) => <i key={f}>{f}</i>)}</div></div>;
  if (step === 1) return <ul className={'hw-found' + (ex.end ? '' : ' is-fine')}>{ex.found.map((f) => <li key={f}><Icon name={ex.end ? 'alert' : 'check'} />{f}</li>)}</ul>;
  if (step === 2) return ex.ask ? <div className="hw-chat"><p>{ex.ask}</p><p className="is-me">{ex.say}</p></div> : <div className="hw-none"><Icon name="check" /><strong>No question needed</strong><span>Known shop, normal amount</span></div>;
  if (step === 3) return (
    <div className="hw-dial">
      <strong>{ex.show}</strong><span>risk after the check</span>
      <div className="hw-scale"><i /><i /><i /><b style={{ '--to': ex.risk + '%' }} /></div>
      <div className="hw-marks"><span style={{ left: '30%' }}>30%</span><span style={{ left: '75%' }}>75%</span></div>
    </div>
  );
  if (step === 4) return ex.end === 2 ? <div className="hw-alert"><Icon name="bell" /><div><strong>Rohit (son)</strong><p>A ₹48,000 payment by Kamla Devi was blocked. Please call now.</p></div></div> : <div className="hw-none"><Icon name={ex.end ? 'clock' : 'check'} /><strong>No alert sent</strong><span>{ex.end ? 'The payment is on hold, not blocked' : 'Nothing to worry about'}</span></div>;
  return <div className="hw-receipt"><dl><div><dt>Payee</dt><dd>{ex.payee}</dd></div><div><dt>Amount</dt><dd>{ex.amount}</dd></div><div><dt>Decision</dt><dd>{['Let through', 'On hold', 'Blocked'][ex.end]}</dd></div></dl><p><Icon name="lock" />Sealed</p></div>;
}

/* One example payment walks through six steps and lands in its outcome, then the next one
   starts.  It waits while someone is pointing at it, and each step can be picked directly. */
export default function HowItWorks() {
  const box = useRef(null);
  const [at, setAt] = useState(0);                       // counts steps across all examples
  const total = STEPS.length * EXAMPLES.length;
  const step = at % STEPS.length;
  const ex = EXAMPLES[Math.floor(at / STEPS.length)];

  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    const el = box.current;
    let seen = false, left = 0, last = performance.now();
    el.classList.add('is-auto');
    const io = new IntersectionObserver(([e]) => { seen = e.isIntersecting; }, { threshold: 0.35 });
    io.observe(el);
    const id = setInterval(() => {
      const now = performance.now(), dt = now - last;
      last = now;
      const wait = !seen || document.hidden || el.querySelector('.hw-stage:hover, .hw-track:hover, :focus-visible') || el.closest('[data-paused]');
      el.classList.toggle('is-waiting', Boolean(wait));
      if (wait) return;
      left += dt;
      if (left >= 2800) setAt((n) => (n + 1) % total);
    }, 100);
    return () => { clearInterval(id); io.disconnect(); };
  }, [at, total]);

  const go = (n) => setAt((n + total) % total);
  const [, title, text] = STEPS[step];
  return (
    <div className="hw" ref={box}>
      <header className="sl-head">
        <div><h2>Agents do the work. Policy makes the call.</h2><p className="hw-sub">Follow an example payment: <strong>{ex.amount} to {ex.payee}</strong></p></div>
        <div className="sl-arrows">
          <button type="button" aria-label="Previous step" onClick={() => go(at - 1)}><Icon name="arrow-left" /></button>
          <button type="button" aria-label="Next step" onClick={() => go(at + 1)}><Icon name="arrow-right" /></button>
        </div>
      </header>

      <div className={'hw-panel is-end-' + ENDS[ex.end][0]}>
        <ol className="hw-track" style={{ '--at': step }}>
          {STEPS.map(([icon, name], i) => (
            <li key={name}><button type="button" className={i === step ? 'is-now' : i < step ? 'is-past' : ''} aria-current={i === step ? 'step' : undefined} aria-label={name} onClick={() => go(at - step + i)}><span><Icon name={i < step ? 'check' : icon} /></span>{SHORT[i]}</button></li>
          ))}
        </ol>
        <div className="hw-stage">
          <div className="hw-words" key={'w' + at}><h3>{title}</h3><p>{text}</p></div>
          <div className="hw-scene" key={'s' + at}><Scene step={step} ex={ex} /></div>
        </div>
        <i className="hw-timer" key={'t' + at} aria-hidden="true" />
      </div>

      <div className={'hw-ends' + (step >= 3 ? ' is-chosen' : '')} role="group" aria-label="What policy does at each level of risk">
        {ENDS.map(([tone, icon, name, range, what], i) => (
          <div key={name} className={'is-' + tone + (step >= 3 && i === ex.end ? ' is-hit' : '')}>
            <Icon name={icon} /><div><strong>{name}</strong><span>{range}</span><p>{what}</p></div>
            {step >= 3 && i === ex.end && <em>{ex.amount}</em>}
          </div>
        ))}
      </div>
    </div>
  );
}
