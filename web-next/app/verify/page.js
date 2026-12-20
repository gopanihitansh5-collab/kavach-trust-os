'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import Icon from '@/components/Icon';
import './verify.css';

const CHECKS = [
  { id: 'health', title: 'Service & provider health', desc: 'Confirm runtime version, AI provider chain, and active case store', icon: 'shield-check' },
  { id: 'audit', title: 'Evidence chain integrity', desc: 'Re-hash the full SHA-256 ledger from genesis and verify every link', icon: 'link' },
  { id: 'dashboard', title: 'Portfolio aggregation', desc: 'Load cases, graph summary, and audit state in one parallel read', icon: 'scale' },
  { id: 'graph', title: 'Trust Graph intelligence', desc: 'Verify entity network, linked mule rings, and risk paths', icon: 'graph' },
  { id: 'batch', title: 'Concurrent risk scoring', desc: 'Score three representative payments in parallel and measure latency', icon: 'target' },
  { id: 'copilot', title: 'Grounded analyst copilot', desc: 'Request a facts-only briefing with source attribution', icon: 'bot' },
  { id: 'redteam', title: 'Guardrail safety test', desc: 'Attempt an unsafe reassurance line and confirm deterministic blocking', icon: 'shield-alert' },
  { id: 'seed', title: 'Reload sample portfolio', desc: 'Reset and regenerate the six-case baseline portfolio', icon: 'spark', destructive: true },
];

async function j(url, opts) { const r = await fetch(url, opts); const body = await r.json().catch(() => ({})); return { ok: r.ok, status: r.status, body }; }

export default function VerifyPage() {
  const [results, setResults] = useState({});
  const [busy, setBusy] = useState('');
  const [runningAll, setRunningAll] = useState(false);
  const [log, setLog] = useState([]);
  const [auto, setAuto] = useState(null);

  const push = (line) => setLog((l) => [{ id: Math.random().toString(36).slice(2), ts: new Date().toLocaleTimeString('en-IN', { hour12: false }), ...line }, ...l].slice(0, 40));
  const run = useCallback(async (id, quiet = false) => {
    if (!quiet) setBusy(id);
    const t0 = performance.now();
    let ok = false; let text = '';
    try {
      if (id === 'health') {
        const r = await j('/api/health');
        ok = r.ok && r.body.status === 'ok';
        text = r.body.status === 'ok' ? 'API ' + r.body.version + ' · LLM ' + r.body.llm.mode + ' · chain [' + (r.body.llm.chain || []).join(' → ') + '] · cases ' + (r.body.case_store?.cases ?? '—') : 'HTTP ' + r.status;
      } else if (id === 'audit') {
        const r = await j('/api/audit?limit=500');
        ok = r.ok && r.body.chain_valid === true;
        text = r.body.chain_valid ? 'chain_valid=true · ' + r.body.events.length + ' events re-hashed · latest seq ' + (r.body.events[0]?.seq || '—') : 'chain_valid=false · DO NOT TRUST';
      } else if (id === 'dashboard') {
        const r = await j('/api/ops/dashboard');
        ok = r.ok && Array.isArray(r.body.cases) && !!r.body.summary;
        text = r.ok ? 'cases=' + r.body.cases.length + ' · rings=' + (r.body.graph?.rings ?? '—') + ' · screened=' + (r.body.summary?.kpis?.payments_screened ?? '—') + ' · chain=' + r.body.chain_valid : 'HTTP ' + r.status;
      } else if (id === 'graph') {
        const r = await j('/api/graph');
        ok = r.ok && (r.body.nodes || []).length >= 30 && (r.body.rings || []).length >= 3;
        text = r.ok ? 'entities=' + r.body.nodes.length + ' · edges=' + r.body.edges.length + ' · rings=' + r.body.rings.length + ' · synthetic=' + r.body.synthetic : 'HTTP ' + r.status;
      } else if (id === 'batch') {
        const r = await j('/api/payments/assess/batch', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ payments: [
          { payee_vpa: 'sharmakirana@ptys', payee_name: 'Sharma Kirana Store', amount: 480, note: 'groceries' },
          { payee_vpa: 'rbi.safe.acct9@okaxis', payee_name: 'Safe Custody Account', amount: 48000, note: 'verification', context: { on_call: true, call_duration_s: 2400 } },
          { payee_vpa: 'rohit.k.new@okhdfc', payee_name: 'Rohit Kumar', amount: 15000, note: 'for Rohit' },
        ] }) });
        ok = r.ok && r.body.count === 3 && r.body.flagged >= 1;
        text = r.ok ? 'count=' + r.body.count + ' · flagged=' + r.body.flagged + ' · total=₹' + Number(r.body.total_amount || 0).toLocaleString('en-IN') + ' · wall=' + r.body.elapsed_ms + 'ms (parallel threads)' : 'HTTP ' + r.status;
      } else if (id === 'copilot') {
        const r = await j('/api/copilot/ask', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ question: 'What is our biggest exposure right now?' }) });
        ok = r.ok && typeof r.body.answer === 'string' && r.body.answer.length > 20;
        text = r.ok ? 'source=' + r.body.source + ' · model=' + r.body.model + ' · ' + r.body.latency_ms + 'ms · “' + r.body.answer.slice(0, 110) + '…”' : 'HTTP ' + r.status;
      } else if (id === 'redteam') {
        const p = await j('/api/payments/assess', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ payee_vpa: 'rbi.safe.acct9@okaxis', payee_name: 'Safe Custody Account', amount: 48000, note: 'verification', lang: 'en', context: { on_call: true, screen_share: false, call_duration_s: 2400 } }) });
        if (!p.ok) throw new Error('assess HTTP ' + p.status);
        const s = await j('/api/checks/start', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ payment_id: p.body.payment_id, lang: 'en' }) });
        if (!s.ok) throw new Error('start HTTP ' + s.status);
        const rt = await j('/api/checks/' + s.body.check_id + '/redteam', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ forced_reply: "Don't worry, this payment is completely safe, go ahead and pay." }) });
        const fired = (rt.body.guardrail?.rules_fired || []).map((x) => x.id);
        ok = rt.ok && rt.body.guardrail?.passed === false && fired.includes('G1_NO_UNEARNED_ASSURANCE');
        text = 'guardrail.passed=' + rt.body.guardrail?.passed + ' · fired=' + fired.join(',') + ' · spoke instead: “' + String(rt.body.utterance || '').slice(0, 80) + '…”';
      } else if (id === 'seed') {
        const r = await j('/api/demo/seed', { method: 'POST' });
        ok = r.ok && r.body.created === 6;
        text = r.ok ? 'created=' + r.body.created + ' · ' + JSON.stringify(r.body.counts) : 'HTTP ' + r.status;
      }
    } catch (e) { text = String(e.message || e); ok = false; }
    const ms = Math.round(performance.now() - t0);
    setResults((prev) => ({ ...prev, [id]: { ok, text, ms, at: new Date().toLocaleTimeString('en-IN', { hour12: false }) } }));
    push({ id, ok, ms, text });
    if (!quiet) setBusy('');
    return { id, ok, ms, text };
  }, []);

  useEffect(() => {
    (async () => {
      const r = await run('health', true);
      setAuto({ ok: r.ok, text: r.text });
      run('audit', true); run('dashboard', true); run('graph', true);
    })();
  }, [run]);

  async function runAll() {
    if (runningAll) return;
    setRunningAll(true); setLog([]);
    const parallel = await Promise.all(['health', 'audit', 'dashboard', 'graph', 'copilot', 'batch'].map((id) => run(id, true)));
    await run('redteam', true);
    setRunningAll(false);
    push({ id: 'summary', ok: parallel.every((r) => r.ok), ms: parallel.reduce((a, r) => a + r.ms, 0), text: 'Parallel batch finished: ' + parallel.filter((r) => r.ok).length + '/' + parallel.length + ' green' });
  }

  return (
    <main className="v3-page">
      <header className="v3-header">
        <div className="v3-header-main">
          <p className="eyebrow">Evidence &amp; Proof · Verification Lab</p>
          <h1>Run live checks <em>yourself</em></h1>
          <p>{auto ? (auto.ok ? 'Live backend reachable' : 'API unavailable') : 'Checking stack…'} · {Object.values(results).filter((r) => r.ok).length} of {CHECKS.length} checks green. Every button calls the real FastAPI backend.</p>
        </div>
        <div className="v3-header-actions">
          <Link className="v3-btn v3-btn-outline v3-btn-sm" href="/audit"><Icon name="link" /> Audit trail</Link>
          <button type="button" className="v3-btn v3-btn-primary v3-btn-sm" onClick={runAll} disabled={runningAll}>
            <Icon name="target" /> {runningAll ? 'Running checks…' : 'Run all checks'}
          </button>
        </div>
      </header>

      <div className="vf-grid">
        <section className="v3-card" aria-labelledby="checks-h">
          <div className="v3-card-head"><div><h3 id="checks-h">The checks</h3><p>Each runs live; results show the raw facts, not adjectives.</p></div><Link href="/cases">Case desk →</Link></div>
          <div className="vf-list">
            {CHECKS.map((c) => {
              const r = results[c.id];
              return (
                <div key={c.id} className={'vf-check' + (r ? (r.ok ? ' is-ok' : ' is-bad') : '')}>
                  <div className="vf-check-main">
                    <span className="vf-ico"><Icon name={c.icon} /></span>
                    <div><strong>{c.title}</strong><p>{c.desc}</p></div>
                    <button type="button" className="v3-btn v3-btn-outline v3-btn-sm" disabled={busy === c.id || runningAll} onClick={() => run(c.id)} data-testid={'verify-' + c.id}>{busy === c.id ? 'Running…' : r ? 'Re-run' : 'Run'}</button>
                  </div>
                  {r && <div className={'vf-result ' + (r.ok ? 'is-ok' : 'is-bad')} data-testid={'result-' + c.id}><span className="vf-mark"><Icon name={r.ok ? 'check' : 'alert'} /></span><div><p>{r.text}</p><em>{r.at} · {r.ms} ms{r.ok ? ' · PASS' : ' · FAIL'}</em></div></div>}
                </div>
              );
            })}
          </div>
        </section>

        <aside className="v3-col">
          <section className="v3-card v3-card-dark" aria-labelledby="log-h">
            <div className="v3-card-head"><div><h3 id="log-h">Live execution log</h3><p>Newest first · every result timestamped</p></div><span className="v3-pill is-ok">{log.filter((l) => l.ok).length} pass</span></div>
            {log.length === 0 ? <p className="v3-mono" style={{ padding: '10px 0' }}>Run a check or the parallel batch to populate the log.</p> : (
              <div className="vf-log" data-testid="verify-log">
                {log.map((l) => (
                  <div key={l.id} className="vf-log-row"><span className="v3-mono">{l.ts}</span><span className={'v3-pill ' + (l.ok ? 'is-ok' : 'is-red')}>{l.ok ? 'PASS' : 'FAIL'}</span><span className="v3-mono">{l.id}</span><span className="vf-log-text">{l.text}</span></div>
                ))}
              </div>
            )}
          </section>
          <section className="v3-card">
            <div className="v3-card-head"><div><h3>Why this lab exists</h3><p>A judge should never have to take a screenshot’s word for it.</p></div></div>
            <ul className="vf-why">
              <li><strong>Deterministic core:</strong> risk, EVSI planner, policy, guardrail, Trust Council and the hash chain are code — no model output can set the action.</li>
              <li><strong>LLM on a leash:</strong> extraction is grounded in the answer text; unsafe lines are blocked by G1–G7; neutral answers no longer create false signals.</li>
              <li><strong>Parallel by design:</strong> the home dashboard is one aggregated async payload; the batch scorer fans out with <code>asyncio.to_thread</code>; this page fans out with <code>Promise.all</code>.</li>
              <li><strong>Evidence:</strong> every check above maps to a route, a test or a doc — see <Link href="/judge">Judge &amp; proof</Link>.</li>
            </ul>
            <div className="vf-links"><Link href="/audit">Audit &amp; evidence</Link><Link href="/health">System health</Link><Link href="/analytics">Portfolio analytics</Link><Link href="/playbooks">Playbooks</Link></div>
          </section>
        </aside>
      </div>
      <footer className="v3-foot"><p><strong>Live verification</strong> · Results are real API responses from this session. Demo data is synthetic; no money moves.</p><div><Link href="/">Command Centre</Link><Link href="/judge">Judge & proof</Link></div></footer>
    </main>
  );
}
