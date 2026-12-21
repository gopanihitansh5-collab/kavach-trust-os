'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import Icon from '@/components/Icon';
import PageHeader from '@/components/ui/PageHeader';
import { kfetch } from '@/lib/api';
import { statusLabel } from '@/lib/ops';
import './copilot.css';


export default function CopilotPage() {
  const [cases, setCases] = useState([]);
  const [caseId, setCaseId] = useState('');
  const [messages, setMessages] = useState([]);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  
  const endRef = useRef(null);
  useEffect(() => {
    const load = () => kfetch('/api/cases?limit=40').then((r) => (r.ok ? r.json() : Promise.reject(new Error('cases')))).then((d) => { setCases(d.cases || []); }).catch(() => {});
    load();
    window.addEventListener('kavach:data', load);
    return () => window.removeEventListener('kavach:data', load);
  }, []);
  useEffect(() => { if (messages.length && endRef.current) endRef.current.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [messages, busy]);

  async function ask(text) {
    const question = String(text ?? q).trim();
    if (!question || busy) return;
    setBusy(true); setError(''); setQ('');
    setMessages((m) => [...m, { role: 'user', text: question }]);
    try {
      const r = await kfetch('/api/copilot/ask', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ question, case_id: caseId || null }) });
      const body = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(body.detail || 'No answer (' + r.status + ').');
      setMessages((m) => [...m, { role: 'assistant', ...body }]);
    } catch (e) { setError(String(e.message || e)); setMessages((m) => [...m, { role: 'assistant', answer: 'I could not get an answer. Try again in a moment.', source: 'error', evidence: [] }]); }
    finally { setBusy(false); }
  }
  const selected = cases.find((c) => c.case_id === caseId);
  const dynamicSuggestions = useMemo(() => {
    const heldCount = cases.filter((c) => c.status === 'held').length;
    const largest = [...cases].sort((a, b) => Number(b.amount || 0) - Number(a.amount || 0))[0];
    const items = [
      'What is our biggest exposure right now?',
      heldCount > 0
        ? `Summarise the ${heldCount} payment${heldCount === 1 ? '' : 's'} on hold`
        : 'Which cases are on hold?',
      largest?.payee_name
        ? `Why was ${largest.payee_name} flagged?`
        : 'What should we do next on the largest case?',
      'Which scam pattern is most common?',
      'How much value have we protected?',
    ];
    return items;
  }, [cases]);
  return (
    <main className="v3-page">
      <PageHeader title="Ask Kavach">Ask about the cases on file, in your own words. Answers come only from that data.</PageHeader>
      <section className="v3-card cp-chat" aria-label="Conversation">
          <div className="cp-bar">
            <label>Asking about <select value={caseId} onChange={(e) => setCaseId(e.target.value)}><option value="">all cases</option>{cases.map((c) => <option key={c.case_id} value={c.case_id}>{c.payee_name}, ₹{Number(c.amount || 0).toLocaleString('en-IN')}, {statusLabel(c.status).toLowerCase()}</option>)}</select></label>
            {selected && <Link href={'/cases?case=' + encodeURIComponent(selected.case_id)}>Open this case</Link>}
            {messages.length > 0 && <button type="button" className="v3-btn v3-btn-outline" onClick={() => { setMessages([]); setError(''); }}>New conversation</button>}
          </div>
          <div className="cp-messages" role="log" aria-live="polite">
            {!messages.length && (
              <div className="cp-start"><span><Icon name="bot" /></span><h2>What would you like to know?</h2>
                <div>{dynamicSuggestions.slice(0, 4).map((x) => <button key={x} type="button" onClick={() => ask(x)}>{x}<Icon name="arrow-right" /></button>)}</div></div>
            )}
            {messages.map((m, i) => (
              <div key={i} className={'cp-msg ' + (m.role === 'user' ? 'is-user' : 'is-agent')}>
                {m.role === 'assistant' && <div className="cp-msg-head"><span className="cp-avatar"><Icon name="bot" /></span><span><strong>Kavach</strong></span></div>}
                <div className="cp-bubble"><p>{m.role === 'user' ? m.text : m.answer}</p>
                  {m.role === 'assistant' && (m.evidence || []).length > 0 && <div className="cp-evidence"><span className="cp-ev-label"><Icon name="link" /> Where this comes from</span><ul>{m.evidence.map((e, j) => <li key={j}>{e}</li>)}</ul></div>}
                </div>
              </div>
            ))}
            {busy && <div className="cp-msg is-agent"><div className="cp-msg-head"><span className="cp-avatar"><Icon name="bot" /></span><strong>Kavach</strong></div><div className="cp-bubble cp-typing"><p>Looking through the cases</p></div></div>}
            <div ref={endRef} />
          </div>
          {error && <div className="v3-error" role="alert" style={{ margin: '8px 0 0' }}><Icon name="alert" /><span>{error}</span></div>}
          <form className="cp-form" onSubmit={(e) => { e.preventDefault(); ask(); }}>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ask about a payment, a payee or a pattern" aria-label="Ask Kavach" maxLength={500} disabled={busy} data-testid="copilot-input" />
            <button type="submit" className="v3-btn v3-btn-primary" disabled={busy || !q.trim()} data-testid="copilot-ask">{busy ? 'Asking' : 'Ask'}<Icon name="send" /></button>
          </form>
      </section>
    </main>
  );
}
