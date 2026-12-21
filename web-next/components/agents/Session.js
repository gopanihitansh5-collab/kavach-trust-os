'use client';
import { useEffect, useRef, useState } from 'react';
import Icon from '@/components/Icon';

const MARK = { ok: 'check', warn: 'alert', stop: 'x' };
const DONE = { approved: ['is-ok', 'You approved it'], declined: ['is-gray', 'You declined it'], refused: ['is-red', 'Your rules refused it'] };
const rupees = (paise) => '₹' + Math.round(paise / 100).toLocaleString('en-IN');

function Step({ e }) {
  return (
    <details className={'ag-step is-' + e.state}>
      <summary>
        <span className="ag-mark" aria-hidden="true">{MARK[e.state] ? <Icon name={MARK[e.state]} /> : <i />}</span>
        <strong>{e.title}</strong>
        <code>{e.tool}</code>
        <em>{e.state === 'running' ? 'Working' : e.summary}</em>
        {e.ms !== undefined && <time>{e.ms} ms</time>}
      </summary>
      <div className="ag-io"><div><h4>Sent</h4><pre tabIndex={0}>{JSON.stringify(e.args, null, 2)}</pre></div>{e.result && <div><h4>Came back</h4><pre tabIndex={0}>{JSON.stringify(e.result, null, 2)}</pre></div>}</div>
    </details>
  );
}

function Approval({ e, onAnswer }) {
  const done = DONE[e.state];
  return (
    <div className="ag-approval" role="group" aria-label={'Approval for ' + e.label}>
      <div><strong>Pay {e.label}?</strong><p>Your rules ask for your approval at this amount.</p></div>
      {done ? <span className={'v3-pill ' + done[0]}>{done[1]}</span> : (
        <div className="ag-choices">
          <button type="button" className="v3-btn v3-btn-outline" onClick={() => onAnswer(false)}>Decline</button>
          <button type="button" className="v3-btn v3-btn-primary" onClick={() => onAnswer(true)}>Approve</button>
        </div>
      )}
    </div>
  );
}

export default function Session({ agent, session, onStart, onStop, onAnswer, onClear }) {
  const [draft, setDraft] = useState('');
  const log = session?.log || [];
  const busy = !!session?.busy;
  const status = session?.status;
  const box = useRef(null);
  useEffect(() => {
    if (!box.current) return;
    box.current.scrollTop = box.current.scrollHeight;
    if (log.at(-1)?.state === 'waiting') box.current.lastElementChild.scrollIntoView({ block: 'nearest' });
  }, [log]);

  const send = () => { const t = draft.trim(); if (t && !busy && status) { setDraft(''); onStart([t]); } };
  const recall = () => log.findLast((e) => e.type === 'task')?.text || '';
  const { rules } = agent;
  return (
    <section className="v3-card ag-session" aria-labelledby="ag-name">
      <header className="ag-head">
        <div><h2 id="ag-name">{agent.name}</h2><p>{agent.job}</p></div>
        {log.length > 0 && !busy && <button type="button" className="v3-btn v3-btn-outline v3-btn-sm" onClick={onClear}>Clear log</button>}
      </header>
      <dl className="ag-rules">
        <div><dt>Pays without asking</dt><dd>up to {rupees(rules.auto_approve_cents)}</dd></div>
        <div><dt>Asks you</dt><dd>up to {rupees(rules.hold_limit_cents)}</dd></div>
        <div><dt>Spent this month</dt><dd>{status ? rupees(status.spent_cents) : '…'} of {rupees(rules.monthly_limit_cents)}</dd></div>
        <div><dt>Allowed for</dt><dd>{rules.allowed_categories.join(', ')}</dd></div>
      </dl>

      <div className="ag-log" ref={box} role="log" aria-label={agent.name + ' activity'} tabIndex={0}>
        {!log.length && (
          <div className="ag-start">
            <p>Give this agent a task, or try one of these.</p>
            {agent.tasks.map((t) => <button key={t} type="button" onClick={() => onStart([t])} disabled={!status || busy}><span>{t}</span><Icon name="arrow-right" /></button>)}
          </div>
        )}
        {log.map((e) => {
          if (e.type === 'task') return <p key={e.id} className="ag-task"><span className="sr-only">Task: </span>{e.text}</p>;
          if (e.type === 'step') return <Step key={e.id} e={e} />;
          if (e.type === 'approval') return <Approval key={e.id} e={e} onAnswer={onAnswer} />;
          return <div key={e.id} className={'ag-say is-' + e.tone}>{e.text.split('\n').map((line) => <p key={line}>{line}</p>)}</div>;
        })}
      </div>

      <form className="ag-form" onSubmit={(e) => { e.preventDefault(); send(); }}>
        <textarea value={draft} onChange={(e) => setDraft(e.target.value)} rows={2} maxLength={4000} aria-label={'Task for ' + agent.name} data-testid="agent-task"
          placeholder="Pay NAME (UPI ID) ₹AMOUNT for REASON, or paste a message"
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); }
            if (e.key === 'Escape' && busy) onStop();
            if (e.key === 'ArrowUp' && !draft && recall()) { e.preventDefault(); setDraft(recall()); }
          }} />
        <div>
          <span className="ag-keys">Enter to send, Shift Enter for a new line, Esc to stop</span>
          <button type="button" className="v3-btn v3-btn-outline" onClick={() => onStart(agent.tasks)} disabled={busy || !status}>Run sample tasks</button>
          {busy ? <button type="button" className="v3-btn v3-btn-danger" onClick={onStop}>Stop</button>
            : <button type="submit" className="v3-btn v3-btn-primary" disabled={!draft.trim() || !status} data-testid="agent-send">Send<Icon name="send" /></button>}
        </div>
      </form>
    </section>
  );
}
