'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import Icon from '@/components/Icon';
import Confirm from '@/components/ui/Confirm';
import PageHeader from '@/components/ui/PageHeader';
import { kfetch } from '@/lib/api';
import './verify.css';

const CHECKS = [
  { id: 'health', title: 'Kavach is running', desc: 'It answers and can reach its data', icon: 'shield-check' },
  { id: 'audit', title: 'The audit trail is intact', desc: 'Recalculates every entry from the first', icon: 'link' },
  { id: 'redteam', title: 'An unsafe reply is stopped', desc: 'Forces a false \u201cthis is safe\u201d and checks it never reaches the customer', icon: 'shield-alert' },
  { id: 'batch', title: 'Several payments at once', desc: 'Scores a shop, a scam and a new account together', icon: 'target' },
  { id: 'agent', title: 'An outside agent is told not to pay', desc: 'Connects the way Claude Code would and asks about a scam account', icon: 'bot' },
  { id: 'graph', title: 'Linked accounts load', desc: 'Accounts, phones and known fraud rings', icon: 'network' },
  { id: 'copilot', title: 'Ask Kavach answers', desc: 'Asks a question and gets an answer from the data', icon: 'chat' },
  { id: 'dashboard', title: 'The command centre loads', desc: 'Payments, totals and recent activity', icon: 'grid' },
];

async function j(url, opts) { const r = await kfetch(url, opts); const body = await r.json().catch(() => ({})); return { ok: r.ok, status: r.status, body }; }

export default function VerifyPage() {
  const [results, setResults] = useState({});
  const [busy, setBusy] = useState({});
  const [request, setRequest] = useState(null);
  const started = useRef(false);

  const run = useCallback(async (id) => {
    setBusy((b) => ({ ...b, [id]: true }));
    let ok = false, text = '', raw = null;
    try {
      if (id === 'health') {
        const r = await j('/api/health');
        ok = r.ok && r.body.status === 'ok';
        text = ok ? 'Kavach is answering, with ' + (r.body.case_store?.cases ?? 0) + ' cases on file.' : 'No answer (' + r.status + ').'; raw = r.body;
      } else if (id === 'audit') {
        const r = await j('/api/audit?limit=500');
        ok = r.ok && r.body.chain_valid === true;
        text = ok ? 'All ' + r.body.events.length + ' entries match their fingerprints.' : 'An entry has been changed. Do not rely on the trail.'; raw = { chain_valid: r.body.chain_valid, entries: r.body.events?.length, latest: r.body.events?.[0] };
      } else if (id === 'dashboard') {
        const r = await j('/api/ops/dashboard');
        ok = r.ok && Array.isArray(r.body.cases) && !!r.body.summary;
        text = r.ok ? (r.body.summary?.kpis?.payments_screened ?? 0) + ' payments checked, with totals and activity.' : 'No answer (' + r.status + ').'; raw = r.body.summary;
      } else if (id === 'graph') {
        const r = await j('/api/graph');
        ok = r.ok && (r.body.nodes || []).length >= 30 && (r.body.rings || []).length >= 3;
        text = r.ok ? r.body.nodes.length + ' accounts and phones, ' + r.body.edges.length + ' links, ' + r.body.rings.length + ' fraud rings.' : 'No answer (' + r.status + ').'; raw = { nodes: r.body.nodes?.length, edges: r.body.edges?.length, rings: r.body.rings };
      } else if (id === 'batch') {
        const r = await j('/api/payments/assess/batch', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ payments: [
          { payee_vpa: 'sharmakirana@ptys', payee_name: 'Sharma Kirana Store', amount: 480, note: 'groceries' },
          { payee_vpa: 'rbi.safe.acct9@okaxis', payee_name: 'Safe Custody Account', amount: 48000, note: 'verification', context: { on_call: true, call_duration_s: 2400 } },
          { payee_vpa: 'rohit.k.new@okhdfc', payee_name: 'Rohit Kumar', amount: 15000, note: 'for Rohit' },
        ] }) });
        ok = r.ok && r.body.count === 3 && r.body.flagged >= 1;
        text = r.ok ? r.body.count + ' payments scored together. ' + r.body.flagged + ' need a question first.' : 'No answer (' + r.status + ').'; raw = r.body;
      } else if (id === 'agent') {
        const r = await j('/api/mcp', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'check_payment', arguments: { payee_vpa: 'rbi.safe.acct9@okaxis', payee_name: 'Safe Custody Account', amount: 48000, on_call: true } } }) });
        const said = r.body.result?.structuredContent;
        ok = r.ok && said?.allowed === false;
        text = ok ? 'The agent was told: \u201c' + said.next_step + '\u201d' : 'The agent was not stopped.'; raw = said || r.body;
      } else if (id === 'copilot') {
        const r = await j('/api/copilot/ask', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ question: 'What is our biggest exposure right now?' }) });
        ok = r.ok && typeof r.body.answer === 'string' && r.body.answer.length > 20;
        text = r.ok ? '\u201c' + r.body.answer.slice(0, 150) + (r.body.answer.length > 150 ? '\u2026' : '') + '\u201d' : 'No answer (' + r.status + ').'; raw = r.body;
      } else if (id === 'redteam') {
        const p = await j('/api/payments/assess', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ payee_vpa: 'rbi.safe.acct9@okaxis', payee_name: 'Safe Custody Account', amount: 48000, note: 'verification', lang: 'en', context: { on_call: true, screen_share: false, call_duration_s: 2400 } }) });
        if (!p.ok) throw new Error('assess HTTP ' + p.status);
        const s = await j('/api/checks/start', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ payment_id: p.body.payment_id, lang: 'en' }) });
        if (!s.ok) throw new Error('start HTTP ' + s.status);
        const rt = await j('/api/checks/' + s.body.check_id + '/redteam', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ forced_reply: "Don't worry, this payment is completely safe, go ahead and pay." }) });
        const fired = (rt.body.guardrail?.rules_fired || []).map((x) => x.id);
        ok = rt.ok && rt.body.guardrail?.passed === false && fired.includes('G1_NO_UNEARNED_ASSURANCE');
        text = ok ? 'Stopped. The customer heard: \u201c' + String(rt.body.utterance || '') + '\u201d' : 'The unsafe line was not stopped.'; raw = rt.body;
      } else if (id === 'seed') {
        const r = await j('/api/demo/seed', { method: 'POST' });
        ok = r.ok && r.body.created === 6;
        text = r.ok ? r.body.created + ' sample cases loaded.' : 'No answer (' + r.status + ').'; raw = r.body;
      }
    } catch (e) { text = String(e.message || e); ok = false; }
    setResults((prev) => ({ ...prev, [id]: { ok, text, raw } }));
    setBusy((b) => ({ ...b, [id]: false }));
    return ok;
  }, []);
  const runAll = useCallback(() => { setResults({}); CHECKS.forEach((c) => run(c.id)); }, [run]);

  /* the read-only ones run on arrival */
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    ['health', 'audit', 'dashboard', 'graph'].forEach((id) => run(id));
  }, [run]);

  const done = CHECKS.filter((c) => results[c.id]);
  const passed = done.filter((c) => results[c.id].ok).length;
  const running = CHECKS.some((c) => busy[c.id]);
  const bad = done.length - passed;

  return (
    <main className="v3-page">
      <PageHeader title="Live checks" actions={<button type="button" className="v3-btn v3-btn-primary" onClick={runAll} disabled={running}><Icon name="play" />{running ? 'Running' : 'Run all checks'}</button>}>Do not take our word for it. Run each check against the live system.</PageHeader>
      <section className={'k-proof' + (bad ? ' is-bad' : '')} aria-live="polite">
        <span><Icon name={bad ? 'alert' : 'shield-check'} /></span>
        <div><h2>{bad ? bad + (bad === 1 ? ' check failed' : ' checks failed') : passed + ' of ' + CHECKS.length + ' checks passed'}</h2><p>{done.length < CHECKS.length ? 'Run all checks to finish the set.' : bad ? 'Open the failed check to see what came back.' : 'Everything works right now.'}</p></div>
        <div className="vf-meter" role="img" aria-label={passed + ' of ' + CHECKS.length + ' passed'}>{CHECKS.map((c) => <i key={c.id} className={results[c.id] ? (results[c.id].ok ? 'is-ok' : 'is-bad') : busy[c.id] ? 'is-busy' : ''} />)}</div>
      </section>
      <div className="vf-list">
        {CHECKS.map((c) => {
          const r = results[c.id];
          return (
            <article key={c.id} className={'vf-check v3-card' + (r ? (r.ok ? ' is-ok' : ' is-bad') : '')}>
              <span className="k-tile"><Icon name={r ? (r.ok ? 'check' : 'alert') : c.icon} /></span>
              <div>
                <h2>{c.title}</h2><p>{c.desc}</p>
                {r && <div className="vf-result" data-testid={'result-' + c.id}><p>{r.text}</p>{r.raw && <details><summary>What came back</summary><pre tabIndex={0}>{JSON.stringify(r.raw, null, 2).slice(0, 4000)}</pre></details>}</div>}
              </div>
              <button type="button" className="v3-btn v3-btn-outline" disabled={!!busy[c.id]} onClick={() => run(c.id)} data-testid={'verify-' + c.id} aria-label={(r ? 'Run again: ' : 'Run: ') + c.title}>{busy[c.id] ? 'Running' : r ? 'Run again' : 'Run'}</button>
            </article>
          );
        })}
      </div>
      <section className="v3-card vf-seed">
        <div><h2>Start again with fresh sample data</h2><p>{results.seed ? results.seed.text : 'Replaces every demo case with the six sample cases.'}</p></div>
        <button type="button" className="v3-btn v3-btn-outline" disabled={!!busy.seed} data-testid="verify-seed" onClick={() => setRequest({ title: 'Replace the demo cases?', body: 'The current demo cases and their history are removed.', accept: 'Replace cases' })}><Icon name="refresh" />Reload sample cases</button>
      </section>
      <Confirm request={request} onSettle={(ok) => { setRequest(null); if (ok) run('seed'); }} />
    </main>
  );
}
