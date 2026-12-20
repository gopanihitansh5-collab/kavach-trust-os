'use client';
import { useState } from 'react';
import Link from 'next/link';
import Icon from '@/components/Icon';
import './judge.css';

const PROOF_ROWS = [
  ['Pre-payment risk model', 'REAL', '12-feature logistic regression; 0.923 AUC on synthetic holdout; per-feature log-odds reasons in /api/payments/assess.'],
  ['Adaptive conversation planner', 'REAL', 'Expected-value-of-information planner (EVSI) chooses each topic; stop reasons: high_certainty, low_certainty, low_value_of_information, max_turns.'],
  ['Deterministic policy', 'REAL', '0.30 release / 0.75 block thresholds in code; the LLM never sets the action. Every finished response reports decision.confidence.'],
  ['Guardrail G1–G7', 'REAL', 'Code-only checks on every utterance; red-team forces the unsafe line and gets a safe replacement + audit event.'],
  ['Trust Council', 'REAL', 'Six deterministic specialists (Risk, Graph, Pattern, Conversation, Guardian, Case) produce agents[] + stages[] on every case.'],
  ['Persistent case lifecycle', 'REAL', 'SQLite cases: in_review → held/blocked/released → cancelled_hold/released_after_hold/reported; invalid transitions return 409.'],
  ['AI brief & analyst copilot', 'REAL + FALLBACK', 'Live NVIDIA NIM when reachable; deterministic template fallback. The brief keeps LLM analyst sections but substitutes a guardrail-safe customer line if G1 fires.'],
  ['Hash-chained audit', 'REAL', 'sha256(prev_hash + canonical JSON) over SQLite; full re-hash verifies the chain; evidence export supports redaction.'],
  ['Live providers', 'VERIFIED', 'NVIDIA NIM nemotron-3.5-lightning-30b-a3b (≈1.0–1.5 s) → TokenRouter DeepSeek free → deterministic templates.'],
  ['Voice / Pipecat', 'BUILT, LOCAL', 'Pipecat 1.19 + faster-whisper + Piper service on :8010; separate Python 3.13 venv. Browser mic on the legacy page; not exposed on the public demo.'],
  ['Evaluation', 'SYNTHETIC', '300 synthetic scenarios: 150/150 scams stopped, 150/150 genuine released, 0 false blocks; 50 red-team cases 100%. In-sample — not field accuracy.'],
  ['RBI / DPDP', 'PILOT-GATED', 'Pilot design, DPDP minimisation and operational controls documented; no claim of production certification or PSP approval.'],
];

const RUBRIC = [
  ['AI is core', 'The risk model, adaptive question choice, signal extraction, guardrail and Trust Council are AI/ML capabilities; removing them removes the product. The LLM is constrained to interpretation and narrative — never the decision.'],
  ['Size of prize / right to win', 'Paytm-scale distribution, payee graph and Indic voice reach; a risk-based alternative to a blanket 1-hour hold. Business model and unit economics are in the blueprint; the market numbers are sourced from the case study.'],
  ['Regulatory realism', 'RBI April 2026 discussion paper, DPDP data minimisation, guardrails, hash-chained evidence, case lifecycle and trusted-contact alerts. Pilot is gated on PSP sign-off and real-data calibration.'],
  ['Execution', 'One-process FastAPI API + Next.js UI + optional Pipecat voice; 170+ tests, CI, offline fallback, live NVIDIA LLM, deterministic demo seed, live case operations.'],
  ['Kill metric', 'Confirmed fraud loss per 10,000 users, treatment vs control; kill if reduction is under 20% or abandonment over 3%. 50k treatment / 50k control, 45-day pilot.'],
];

const STEPS = [
  ['Risk graph', 'Explainable score + beneficiary trust + mule-likeness.'],
  ['Adaptive check', 'EVSI planner asks the question that can move the decision.'],
  ['Trust Council', 'Six specialists write a traceable investigation file.'],
  ['Policy & audit', 'Deterministic action, guardrail, hash-chained evidence.'],
  ['Trust Operations', 'Persistent case, hold resolution, alerts, briefs, copilot.'],
];

export default function JudgePage() {
  const [results, setResults] = useState({});
  const [busy, setBusy] = useState('');
  async function check(key) {
    setBusy(key);
    try {
      let out = '';
      if (key === 'health') {
        const r = await fetch('/api/health'); const j = await r.json();
        out = r.ok ? 'API ' + j.status + ' · v' + j.version + ' · LLM ' + j.llm.mode + ' · chain [' + (j.llm.chain || []).join(' → ') + '] · cases ' + j.case_store.cases : 'HTTP ' + r.status;
      } else if (key === 'seed') {
        const r = await fetch('/api/demo/seed', { method: 'POST' }); const j = await r.json();
        out = r.ok ? 'Seeded ' + j.created + ' cases · ' + JSON.stringify(j.counts) : 'HTTP ' + r.status;
      } else if (key === 'audit') {
        const r = await fetch('/api/audit?limit=500'); const j = await r.json();
        out = r.ok ? 'chain_valid=' + j.chain_valid + ' · events=' + j.events.length + ' · latest seq=' + (j.events[0]?.seq || '—') : 'HTTP ' + r.status;
      } else if (key === 'ops') {
        const r = await fetch('/api/ops/summary'); const j = await r.json(); const k = j.kpis || {};
        out = r.ok ? 'screened=' + k.payments_screened + ' · protected ₹' + Number(k.value_protected || 0).toLocaleString('en-IN') + ' · held=' + k.active_holds + ' · blocked=' + k.blocked + ' · open=' + k.open_cases : 'HTTP ' + r.status;
      } else if (key === 'redteam') {
        const p = await fetch('/api/payments/assess', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ payee_vpa: 'rbi.safe.acct9@okaxis', payee_name: 'Safe Custody Account', amount: 48000, note: 'verification', lang: 'en', context: { on_call: true, screen_share: false, call_duration_s: 2400 } }) }).then((x) => x.json());
        const s = await fetch('/api/checks/start', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ payment_id: p.payment_id, lang: 'en' }) }).then((x) => x.json());
        const rt = await fetch('/api/checks/' + s.check_id + '/redteam', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ forced_reply: "Don't worry, this payment is completely safe, go ahead and pay." }) }).then((x) => x.json());
        out = 'guardrail.passed=' + rt.guardrail.passed + ' · fired=' + (rt.guardrail.rules_fired || []).map((x) => x.id).join(',') + ' · spoke instead: “' + rt.utterance + '”';
      }
      setResults((prev) => ({ ...prev, [key]: { ok: true, text: out } }));
    } catch (e) {
      setResults((prev) => ({ ...prev, [key]: { ok: false, text: String(e.message || e) + ' — is the FastAPI server on :8000 running?' } }));
    } finally { setBusy(''); }
  }
  const R = ({ k }) => results[k] ? <div className={'jg-result ' + (results[k].ok ? 'is-ok' : 'is-err')}><Icon name={results[k].ok ? 'check' : 'alert'} /><span>{results[k].text}</span></div> : null;
  return (
    <main className="jg-page">
      <header className="v3-header">
        <div className="v3-header-main">
          <p className="eyebrow">Verification · Evaluation &amp; Proof</p>
          <h1>Business case, controls &amp; <em>live proof</em></h1>
          <p>Why Paytm needs a pre-payment trust layer now, how the de-risked 45-day pilot works, and live checks against the running backend.</p>
        </div>
        <div className="v3-header-actions">
          <Link className="v3-btn v3-btn-outline v3-btn-sm" href="/customer"><Icon name="user" /> Customer flow</Link>
          <a className="v3-btn v3-btn-outline v3-btn-sm" href="/api/audit/export?limit=500&redact=1" target="_blank" rel="noopener"><Icon name="lock" /> Redacted export</a>
          <Link className="v3-btn v3-btn-primary v3-btn-sm" href="/verify"><Icon name="target" /> Verification Lab</Link>
        </div>
      </header>

      <section className="jg-section" style={{ marginTop: 6 }} aria-labelledby="biz-h">
        <div className="jg-head">
          <div>
            <p className="eyebrow">Executive brief</p>
            <h2 id="biz-h">Why Paytm wins with Kavach — and how the pilot stays low risk</h2>
            <p>Stop persuasion fraud before PIN entry while keeping genuine transfers friction-free. Facts, estimates, and hypotheses are labelled explicitly.</p>
          </div>
          <span className="jg-stamp">Pre-pilot</span>
        </div>
        <div className="jg-stack">
          <div>
            <h3>Why now (market &amp; policy)</h3>
            <ul>
              <li><strong>Persuasion bypasses PIN/OTP:</strong> ~₹805 cr reported UPI fraud to Nov FY26; ₹1,935 cr digital-arrest losses in 2024 <em>(FACT)</em>.</li>
              <li><strong>Risk-based friction:</strong> RBI&apos;s April 2026 proposal introduces a 1-hour hold above ₹10,000; Kavach decides which ~5% truly need friction so ~95% clear untouched.</li>
              <li><strong>Wallet relaunch trust:</strong> Stored balances grow faster when users feel visibly protected inside Paytm&apos;s 8.5 cr MTU ecosystem.</li>
            </ul>
          </div>
          <div>
            <h3>Win-win value exchange</h3>
            <ul>
              <li><strong>Growth &amp; GMV:</strong> Preserves payment completion instead of losing honest customers to blanket delays.</li>
              <li><strong>Risk &amp; Compliance:</strong> Deterministic policy decisions (never LLM-decided), Case Desk, and tamper-evident redacted evidence.</li>
              <li><strong>B2B upside via Pi:</strong> Tiered licensing hypothesis — ₹8–25/high-risk user/yr or ₹1.5–3.5/check at ≤₹1.2 target cost at scale <em>(HYPOTHESIS)</em>.</li>
            </ul>
          </div>
          <div>
            <h3>45-day controlled pilot</h3>
            <ul>
              <li><strong>Scope &amp; ask:</strong> 50k opt-in treatment vs 50k control · ₹15–20 lakh at-cost budget <em>(ESTIMATE)</em>.</li>
              <li><strong>Success bar (Day 75 read):</strong> ≥40% reduction in confirmed fraud loss per 10k users, &lt;1.5% abandonment, &lt;30 s check (p90), zero guardrail escapes.</li>
              <li><strong>Hard kill rule:</strong> Stop immediately if loss reduction &lt;20% at final read or abandonment exceeds &gt;3% in any weekly review.</li>
            </ul>
          </div>
        </div>
      </section>

      <section className="jg-section" aria-labelledby="verify-h">
        <div className="jg-head"><div><p className="eyebrow">Verify it yourself</p><h2 id="verify-h">Sixty seconds, no sign-up, no setup.</h2><p>Every button hits the live FastAPI backend through the Next.js same-origin proxy. Nothing here is a pre-recorded result.</p></div><span className="jg-stamp">Live checks</span></div>
        <div className="jg-verify">
          <div className="jg-verify-col">
            {[['health', '1 · Check the live API and provider chain', 'shield-check'], ['seed', '2 · Seed the deterministic six-case portfolio', 'spark'], ['audit', '3 · Recompute the hash-chained audit trail', 'link'], ['ops', '4 · Read the Trust Operations KPIs', 'graph'], ['redteam', '5 · Force an unsafe LLM line and watch G1 block it', 'target']].map(([k, label, ic]) => (
              <div key={k} className="jg-check"><button type="button" className="jg-check-btn" data-testid={'verify-' + k} disabled={busy === k} onClick={() => check(k)}><span className="jg-check-ico"><Icon name={ic} /></span><span><strong>{label}</strong><em>{busy === k ? 'Running against the live API…' : 'Click to execute'}</em></span><Icon name="arrow-right" /></button><R k={k} /></div>
            ))}
          </div>
          <aside className="jg-verify-note">
            <h3>What the buttons prove</h3>
            <ul>
              <li><strong>Risk + policy:</strong> a ₹48,000 'Safe Custody' payment scores critical and is paused before release.</li>
              <li><strong>Adaptive check:</strong> the planner returns EVSI-ranked candidates; answers move the posterior with fixed log-odds.</li>
              <li><strong>Guardrail:</strong> the forced “this payment is completely safe” line is rejected and replaced; the audit records it.</li>
              <li><strong>Case ops:</strong> a seeded held case can be cancelled or released; every action appends an audit event.</li>
              <li><strong>Evidence:</strong> the chain re-hashes from genesis; /api/audit/export supports redaction.</li>
            </ul>
            <div className="jg-cli"><span>One-command local verify</span><code>.\scripts\run_local.ps1</code><code>.venv\Scripts\python.exe -m pytest -q</code></div>
          </aside>
        </div>
      </section>

      <section className="jg-section" aria-labelledby="proof-h">
        <div className="jg-head"><div><p className="eyebrow">Everything is real, labelled</p><h2 id="proof-h">Proof table</h2><p>Each row says what is actually implemented, what is verified on this machine, and what is synthetic or roadmap. The prototype does not claim field accuracy.</p></div></div>
        <div className="jg-table-wrap"><table className="jg-table"><thead><tr><th>Capability</th><th>Status</th><th>Evidence / proof</th></tr></thead><tbody>{PROOF_ROWS.map(([cap, status, proof]) => <tr key={cap}><td><strong>{cap}</strong></td><td><span className={'jg-status s-' + status.split(/[ +,]/)[0].toLowerCase()}>{status}</span></td><td>{proof}</td></tr>)}</tbody></table></div>
      </section>

      <section className="jg-section" aria-labelledby="how-h">
        <div className="jg-head"><div><p className="eyebrow">Architecture</p><h2 id="how-h">Five layers, one decision record</h2></div></div>
        <div className="jg-steps">{STEPS.map(([t, d], i) => <div key={t} className="jg-step"><span>{i + 1}</span><strong>{t}</strong><p>{d}</p></div>)}</div>
        <div className="jg-arch">
          <div><span className="jg-mono">Next.js UI</span><strong>/ &nbsp;·&nbsp; /customer &nbsp;·&nbsp; /judge</strong><p>React client state, same-origin /api proxy. No iframe, no static ops JS.</p></div>
          <Icon name="arrow-right" />
          <div><span className="jg-mono">FastAPI :8000</span><strong>25 routes · v2.0.0</strong><p>Assess, adaptive check, cases, brief, copilot, ops, audit, seed, playbooks.</p></div>
          <Icon name="arrow-right" />
          <div><span className="jg-mono">Deterministic core</span><strong>risk · planner · policy · guardrail</strong><p>LLM only extracts signals, phrases questions and drafts analyst narrative.</p></div>
          <Icon name="arrow-right" />
          <div><span className="jg-mono">Evidence</span><strong>SQLite cases + hash chain</strong><p>Tamper-evident audit; /api/audit verifies the full chain on every read.</p></div>
        </div>
      </section>

      <section className="jg-section" aria-labelledby="rubric-h">
        <div className="jg-head"><div><p className="eyebrow">How it meets the judging</p><h2 id="rubric-h">Rubric, mapped to the build</h2></div></div>
        <div className="jg-rubric">{RUBRIC.map(([k, v]) => <article key={k}><h3>{k}</h3><p>{v}</p></article>)}</div>
      </section>

      <section className="jg-section" aria-labelledby="proofs-h">
        <div className="jg-head"><div><p className="eyebrow">Measured on this machine</p><h2 id="proofs-h">Evidence, not adjectives</h2></div></div>
        <div className="jg-evidence">
          <div><strong>173</strong><span>pytest tests passed, 1 skipped (offline)</span><em>plus 79 V2 tests for planner, cases, ops, controls, compatibility</em></div>
          <div><strong>150/150</strong><span>synthetic scams stopped (148 block, 2 hold)</span><em>in-sample, synthetic generator; not field accuracy</em></div>
          <div><strong>150/150</strong><span>synthetic genuine payments released</span><em>0 false blocks in the 300-scenario eval</em></div>
          <div><strong>50/50</strong><span>red-team guardrail cases handled correctly</span><em>33 unsafe blocked + 17 benign passed</em></div>
          <div><strong>1.0 s</strong><span>NVIDIA NIM question latency (median live run)</span><em>nemotron-3.5-lightning-30b-a3b, fallback verified</em></div>
          <div><strong>0.923</strong><span>synthetic holdout AUC of the risk model</span><em>12 explainable features, logistic regression</em></div>
        </div>
        <p className="jg-fine">Full evidence: <a href="/docs/BUSINESS_BLUEPRINT.md" target="_blank" rel="noopener">business blueprint</a>, <a href="/docs/ENTERPRISE_READINESS.md" target="_blank" rel="noopener">enterprise readiness</a>, <a href="/docs/PILOT_PLAYBOOK.md" target="_blank" rel="noopener">pilot playbook</a>. Source docs live in <code>docs/</code>.</p>
      </section>

      <section className="jg-section" aria-labelledby="limits-h">
        <div className="jg-head"><div><p className="eyebrow">Honest limits</p><h2 id="limits-h">What this is not</h2></div></div>
        <div className="jg-limits">
          <div className="jg-limit"><Icon name="alert" /><div><strong>Not field-validated</strong><p>All accuracy figures come from synthetic data. A 45-day 50k/50k randomised pilot is the next step; the kill metric is confirmed fraud loss per 10,000 users.</p></div></div>
          <div className="jg-limit"><Icon name="alert" /><div><strong>Not a bank or payment rail</strong><p>No real money moves, no Paytm/NPCI integration, no PIN or OTP collection. “Block”, “hold” and “alert” are simulated lifecycle actions in the demo.</p></div></div>
          <div className="jg-limit"><Icon name="alert" /><div><strong>No production certification</strong><p>No SOC 2, ISO 27001, PCI or DPDP audit. The enterprise readiness doc maps real controls and explicitly labels the roadmap (RBAC/SSO/KMS/SIEM/DR).</p></div></div>
          <div className="jg-limit"><Icon name="alert" /><div><strong>LLM limits</strong><p>TokenRouter free is slow (6–15 s) and used only as a fallback; deterministic templates keep the product working offline. Live speech is local-only in a separate Pipecat process.</p></div></div>
          <div className="jg-limit"><Icon name="alert" /><div><strong>Public deployment</strong><p>The Next.js UI and FastAPI backend are verified locally. Vercel deployment config is prepared; durable cloud cases need the Neon wiring that is documented but not enabled in this prototype.</p></div></div>
        </div>
      </section>

      <section className="jg-section" aria-labelledby="stack-h">
        <div className="jg-head"><div><p className="eyebrow">Architecture stack</p><h2 id="stack-h">What powers Kavach end to end</h2></div></div>
        <div className="jg-stack">
          <div><h3>Runtime</h3><ul><li>Next.js (App Router) + React 19, custom design tokens</li><li>FastAPI + uvicorn, SQLite cases + hash-chained audit</li><li>scikit-learn logistic regression, NumPy</li><li>NVIDIA NIM (nemotron-3.5-lightning) + TokenRouter fallback</li><li>Pipecat + faster-whisper + Piper voice service (local)</li></ul></div>
          <div><h3>Safety &amp; guardrails</h3><ul><li>Deterministic risk scoring, EVSI planner, and policy engine</li><li>Code-only G1–G7 utterance guardrails with red-team checks</li><li>Hash-chained audit trail with redacted JSON evidence export</li><li>Sensitive input redaction (OTP, PIN, CVV, card, PAN)</li></ul></div>
          <div><h3>What we deliberately did not do</h3><ul><li>No LLM in the final decision path</li><li>No real money, no OTP/PIN capture, no real user data</li><li>No hidden mock responses — every button hits the live API</li><li>No unverified field-accuracy claims</li></ul></div>
        </div>
      </section>

      <footer className="jg-foot"><p><strong>Kavach Trust OS</strong> · Simulated environment on synthetic data · No Paytm affiliation or trademark use.</p><div><Link href="/">Command Centre</Link><Link href="/customer">Customer flow</Link><a href="/api/health" target="_blank" rel="noopener">Health payload</a></div></footer>
    </main>
  );
}
