'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import Icon from '@/components/Icon';
import './copilot.css';

const SUGGESTED = ['What is our biggest exposure right now?', 'Which cases are on hold?', 'What typology is most common?', 'How much value have we protected?', 'What should we do next on the largest case?'];

export default function CopilotPage() {
  const [cases, setCases] = useState([]);
  const [caseId, setCaseId] = useState('');
  const [useCase, setUseCase] = useState(true);
  const [messages, setMessages] = useState([{ role: 'assistant', answer: 'I am Kavach’s analyst copilot. I answer only from the current synthetic portfolio — exposure, holds, blocked value, typologies and the selected case. Ask me something, or pick a suggested question.', source: 'deterministic', model: 'kavach-copilot-template', latency_ms: 0, evidence: [], suggested: SUGGESTED }]);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [health, setHealth] = useState(null);
  const endRef = useRef(null);
  useEffect(() => { fetch('/api/cases?limit=40').then((r) => (r.ok ? r.json() : Promise.reject(new Error('cases')))).then((d) => { const list = d.cases || []; setCases(list); if (list.length && !caseId) setCaseId(list[0].case_id); }).catch(() => {}); fetch('/api/health').then((r) => (r.ok ? r.json() : null)).then(setHealth).catch(() => {}); }, []);
  useEffect(() => { if (endRef.current) endRef.current.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [messages, busy]);

  async function ask(text) {
    const question = String(text ?? q).trim();
    if (!question || busy) return;
    setBusy(true); setError(''); setQ('');
    setMessages((m) => [...m, { role: 'user', text: question }]);
    try {
      const r = await fetch('/api/copilot/ask', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ question, case_id: useCase && caseId ? caseId : null }) });
      const body = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(body.detail || 'copilot failed (' + r.status + ')');
      setMessages((m) => [...m, { role: 'assistant', ...body }]);
    } catch (e) { setError(String(e.message || e)); setMessages((m) => [...m, { role: 'assistant', answer: 'I could not reach the analyst service. Is the API running on :8000?', source: 'error', evidence: [] }]); }
    finally { setBusy(false); }
  }
  const selected = cases.find((c) => c.case_id === caseId);
  const dynamicSuggestions = useMemo(() => {
    if (!cases.length) return SUGGESTED;
    const heldCount = cases.filter((c) => c.status === 'held').length;
    const largest = [...cases].sort((a, b) => Number(b.amount || 0) - Number(a.amount || 0))[0];
    const items = [
      'What is our biggest exposure right now?',
      heldCount > 0
        ? `Summarize the ${heldCount} active hold${heldCount === 1 ? '' : 's'} right now`
        : 'Which cases are on hold?',
      largest?.payee_name
        ? `Why was ${largest.payee_name} flagged?`
        : 'What should we do next on the largest case?',
      'What typology is most common?',
      'How much value have we protected?',
    ];
    return items;
  }, [cases]);
  return (
    <main className="v3-page">
      <header className="v3-header">
        <div className="v3-header-main">
          <p className="eyebrow">Operations · Analyst Copilot</p>
          <h1>Ask <em>Kavach AI</em></h1>
          <p>Grounded Q&amp;A over the live portfolio ({health?.llm?.mode === 'direct' ? 'live AI connected' : 'deterministic fallback active'}). Never changes a decision or policy.</p>
        </div>
        <div className="v3-header-actions">
          <Link className="v3-btn v3-btn-outline v3-btn-sm" href="/analytics"><Icon name="graph" /> Analytics</Link>
          <Link className="v3-btn v3-btn-primary v3-btn-sm" href="/cases"><Icon name="doc" /> Case Desk</Link>
        </div>
      </header>
      <div className="cp-grid">
        <section className="v3-card cp-chat" aria-label="Copilot conversation">
          <div className="v3-card-head"><div><h3>Conversation</h3><p>{useCase && selected ? 'Context: ' + selected.payee_name + ' · ' + selected.case_id : 'Portfolio-wide context'}</p></div><button type="button" className="v3-btn v3-btn-outline v3-btn-sm" onClick={() => setMessages((m) => m.slice(0, 1))}><Icon name="refresh" /> Clear</button></div>
          <div className="cp-messages" role="log" aria-live="polite">
            {messages.map((m, i) => (
              <div key={i} className={'cp-msg ' + (m.role === 'user' ? 'is-user' : 'is-agent')}>
                {m.role === 'assistant' && <div className="cp-msg-head"><span className="cp-avatar"><Icon name="bot" /></span><span><strong>Kavach analyst</strong><em className={'cp-src ' + (m.source === 'llm' ? 'is-llm' : m.source === 'error' ? 'is-err' : 'is-det')}>{m.source === 'llm' ? 'LLM' : m.source === 'error' ? 'Unavailable' : 'Deterministic'}</em></span><span className="cp-meta">{m.model || ''}{m.latency_ms ? ' · ' + m.latency_ms + 'ms' : ''}</span></div>}
                <div className="cp-bubble"><p>{m.role === 'user' ? m.text : m.answer}</p>
                  {m.role === 'assistant' && (m.evidence || []).length > 0 && <div className="cp-evidence"><span className="cp-ev-label"><Icon name="link" /> Evidence used</span><ul>{m.evidence.map((e, j) => <li key={j}>{e}</li>)}</ul></div>}
                </div>
                {m.role === 'assistant' && (m.suggested || []).length > 0 && i === 0 && <div className="cp-chips">{m.suggested.map((s) => <button key={s} type="button" className="cp-chip" onClick={() => ask(s)}>{s}</button>)}</div>}
              </div>
            ))}
            {busy && <div className="cp-msg is-agent"><div className="cp-msg-head"><span className="cp-avatar"><Icon name="bot" /></span><strong>Kavach analyst</strong></div><div className="cp-bubble cp-typing"><p>Reading the portfolio facts…</p></div></div>}
            <div ref={endRef} />
          </div>
          {error && <div className="v3-error" role="alert" style={{ margin: '8px 0 0' }}><Icon name="alert" /><span>{error}</span></div>}
          <form className="cp-form" onSubmit={(e) => { e.preventDefault(); ask(); }}>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ask about exposure, holds, typologies, blocked value, the selected case…" aria-label="Ask Kavach AI" maxLength={500} disabled={busy} data-testid="copilot-input" />
            <button type="submit" className="v3-btn v3-btn-primary" disabled={busy || !q.trim()} data-testid="copilot-ask"><Icon name="spark" /> {busy ? 'Asking…' : 'Ask Kavach'}</button>
          </form>
          <p className="v3-mono" style={{ marginTop: 7 }}>Press Enter to ask. Suggested prompts are also clickable.</p>
        </section>
        <aside className="v3-col">
          <section className="v3-card">
            <div className="v3-card-head"><div><h3>Case context</h3><p>Optional: ground the answer in one case</p></div></div>
            <label className="cp-toggle"><input type="checkbox" checked={useCase} onChange={(e) => setUseCase(e.target.checked)} /><span>Use selected case as context</span></label>
            <select className="cp-select" value={caseId} onChange={(e) => setCaseId(e.target.value)} disabled={!useCase} aria-label="Select a case for context">
              <option value="">Portfolio-wide (no case)</option>
              {cases.map((c) => <option key={c.case_id} value={c.case_id}>{c.payee_name} · ₹{Number(c.amount || 0).toLocaleString('en-IN')} · {c.status}</option>)}
            </select>
            {selected && useCase && (
              <div className="cp-casebox">
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 5 }}><span className={'v3-pill ' + (selected.status === 'blocked' ? 'is-red' : selected.status === 'held' ? 'is-amber' : 'is-ok')}>{selected.status}</span><span className="v3-mono">{selected.case_id}</span></div>
                <strong>{selected.payee_name}</strong>
                <p>{selected.headline || '—'}</p>
                <Link className="v3-btn v3-btn-outline v3-btn-sm" href={'/cases?case=' + encodeURIComponent(selected.case_id)}>Open in case desk →</Link>
              </div>
            )}
          </section>
          <section className="v3-card">
            <div className="v3-card-head"><div><h3>Try asking</h3><p>Grounded questions the copilot handles well</p></div></div>
            <div className="cp-suggest">{dynamicSuggestions.map((s) => <button key={s} type="button" className="cp-suggest-row" disabled={busy} onClick={() => ask(s)}><span>{s}</span><Icon name="arrow-right" /></button>)}</div>
          </section>
          <section className="v3-card v3-card-dark">
            <div className="v3-card-head"><div><h3>Guardrails</h3><p>How the copilot stays honest</p></div></div>
            <ul className="cp-rules"><li>Answers only from the facts snapshot; if data is missing it says so.</li><li>No invented cases, amounts, trends or outcomes.</li><li>No financial, legal or investment advice.</li><li>Never changes a case, decision, threshold or payment state.</li><li>Source badge shows LLM vs deterministic template.</li></ul>
            <Link className="v3-btn v3-btn-ghost v3-btn-sm" href="/judge"><Icon name="flag" /> See proof & limits</Link>
          </section>
        </aside>
      </div>
      <footer className="v3-foot"><p><strong>Ask Kavach AI</strong> · Grounded analyst copilot · synthetic portfolio only.</p><div><Link href="/">Command Centre</Link><Link href="/audit">Audit & evidence</Link></div></footer>
    </main>
  );
}
