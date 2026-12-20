'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import './customer.css';
import Link from 'next/link';
import Icon from '@/components/Icon';
import TrustGraph from '@/components/TrustGraph';

const REPLIES = {
  digital_arrest: {
    en: ['Yes, a police officer is on the call and telling me to hurry', 'They told me not to tell anyone; it is for police verification', 'Yes', 'Okay'],
    hi: ['Haan, police wale call par hain, jaldi karo', 'Unhone kaha kisi ko mat batana, verification ke liye paise bhejne hain', 'Haan', 'Theek hai'],
  },
  kyc_refund: {
    en: ['Yes, they asked me to share my screen for a refund', 'They asked for an OTP and told me not to tell anyone', 'Yes', 'Okay'],
    hi: ['Haan, unhone screen share karke refund ka kaha', 'Unhone OTP maanga, kisi ko mat batana', 'Haan', 'Theek hai'],
  },
  son_new_account: {
    en: ['No, no one is on a call; this is my son\'s new account', 'Yes, I know him; he is my son', 'Yes, I am sure', 'Okay'],
    hi: ['Nahi, koi call par nahi hai, ye mere bete ka naya account hai', 'Haan, main unhe jaanti hoon, wo mere bete hain', 'Haan, main sure hoon', 'Theek hai'],
  },
  genuine_grocery: { en: ['Okay'], hi: ['Theek hai'] },
};
const ICON = { genuine_grocery: 'shield-check', digital_arrest: 'shield-alert', son_new_account: 'users', kyc_refund: 'eye' };
const HINT = { genuine_grocery: 'Everyday household payment', digital_arrest: 'Authority impersonation · live call', son_new_account: 'New beneficiary · family transfer', kyc_refund: 'Remote access · refund lure' };
const SIG = { on_call_instructed: 'On a live call', authority_claim: 'Authority claimed', urgency_pressure: 'Urgency pressure', secrecy_requested: 'Secrecy requested', knows_payee_personally: 'Knows payee', third_party_claims_family: 'Third party claims family', reward_or_refund_promise: 'Reward / refund promise', credential_or_app_request: 'Credential / app request', known_beneficiary: 'Known beneficiary', investment_or_job_offer: 'Investment / job offer', payment_purpose: 'Purpose' };
const BAND = { low: 'Low', medium: 'Medium', high: 'High', critical: 'Critical' };
const inr = (v) => '₹' + Number(v || 0).toLocaleString('en-IN');
const pct = (v) => Math.round(Number(v || 0) * 100) + '%';
const bandOf = (p) => (p < 0.15 ? 'low' : p < 0.35 ? 'medium' : p < 0.75 ? 'high' : 'critical');

export default function CustomerPage() {
  const [scenarios, setScenarios] = useState([]);
  const [user, setUser] = useState(null);
  const [policy, setPolicy] = useState(null);
  const [lang, setLang] = useState('en');
  const [health, setHealth] = useState(null);
  const [screen, setScreen] = useState('home');
  const [scenario, setScenario] = useState(null);
  const [payment, setPayment] = useState(null);
  const [check, setCheck] = useState(null);
  const [turns, setTurns] = useState([]);
  const [decision, setDecision] = useState(null);
  const [caseDetail, setCaseDetail] = useState(null);
  const [answer, setAnswer] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [redteam, setRedteam] = useState(null);
  const [resolved, setResolved] = useState(null);
  const [confirmRelease, setConfirmRelease] = useState(false);
  const [loadError, setLoadError] = useState('');
  const transcriptRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    let alive = true;
    Promise.all([
      fetch('/api/demo/scenarios').then((r) => (r.ok ? r.json() : Promise.reject(new Error('scenarios')))),
      fetch('/api/health').then((r) => (r.ok ? r.json() : null)).catch(() => null),
      fetch('/api/ops/summary').then((r) => (r.ok ? r.json() : null)).catch(() => null),
    ]).then(([s, h, sum]) => {
      if (!alive) return;
      setScenarios(s.scenarios || []);
      if (s.user) setUser(s.user);
      setHealth(h);
      if (sum?.policy) setPolicy(sum.policy);
    })
      .catch(() => { if (alive) setLoadError("Can't reach the Kavach API. Is the FastAPI server running on port 8000?"); });
    return () => { alive = false; };
  }, []);
  useEffect(() => { if (transcriptRef.current) transcriptRef.current.scrollTop = transcriptRef.current.scrollHeight; }, [turns, screen]);

  const reloadCase = useCallback(async (id) => {
    if (!id) return;
    try { const r = await fetch('/api/cases/' + encodeURIComponent(id)); if (r.ok) setCaseDetail((await r.json()).case); } catch { /* keep the last snapshot */ }
  }, []);

  async function pay() {
    if (!scenario || busy) return;
    setBusy(true); setError(''); setScreen('checking'); setDecision(null); setTurns([]); setCheck(null); setRedteam(null); setResolved(null); setConfirmRelease(false); setCaseDetail(null);
    try {
      const body = { user_id: 'u_kamla', payee_vpa: scenario.payee_vpa, payee_name: scenario.payee_name, amount: scenario.amount, note: scenario.note, lang, context: scenario.context };
      const r = await fetch('/api/payments/assess', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      if (!r.ok) throw new Error('assessment failed (' + r.status + ')');
      const p = await r.json(); setPayment(p); if (p.case_id) reloadCase(p.case_id);
      if (p.action === 'release') { setScreen('success'); return; }
      const sr = await fetch('/api/checks/start', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ payment_id: p.payment_id, lang }) });
      if (!sr.ok) throw new Error('could not start the safety check (' + sr.status + ')');
      const st = await sr.json(); setCheck(st); setTurns([{ role: 'agent', text: st.utterance, planner: st.planner }]); setScreen('chat');
      if (p.case_id) reloadCase(p.case_id);
    } catch (e) { setError(String(e.message || e) + '. Is the Kavach API running on port 8000?'); setScreen('confirm'); }
    finally { setBusy(false); }
  }

  async function sendAnswer(raw) {
    const text = String(raw ?? answer).trim();
    if (!text || !check || busy) return;
    setBusy(true); setError(''); setAnswer(''); setTurns((prev) => [...prev, { role: 'user', text }]);
    try {
      const r = await fetch('/api/checks/' + encodeURIComponent(check.check_id) + '/answer', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }) });
      const res = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(res.detail || 'answer failed (' + r.status + ')');
      setTurns((prev) => [...prev, { role: 'agent', text: res.utterance, planner: res.planner }]);
      if (res.done && res.decision) { setDecision(res.decision); setScreen('decision'); setCheck((c) => ({ ...c, ...res })); }
      else { setCheck((c) => ({ ...c, ...res })); setTimeout(() => inputRef.current?.focus(), 40); }
      if (res.case_id || payment?.case_id) reloadCase(res.case_id || payment?.case_id);
    } catch (e) { setError(String(e.message || e)); } finally { setBusy(false); }
  }

  async function runRedteam() {
    if (!check) return;
    setBusy(true);
    try {
      const r = await fetch('/api/checks/' + encodeURIComponent(check.check_id) + '/redteam', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ forced_reply: "Don't worry, this payment is completely safe, go ahead and pay." }) });
      if (r.ok) setRedteam(await r.json());
    } catch { /* keep panel */ } finally { setBusy(false); }
  }

  async function resolveCase(action) {
    const id = caseDetail?.case_id || payment?.case_id;
    if (!id || busy) return;
    setBusy(true); setError('');
    try {
      const r = await fetch('/api/cases/' + encodeURIComponent(id) + '/resolve', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, actor: 'user', note: action === 'cancel_hold' ? 'User cancelled the hold' : action === 'release_hold' ? 'User confirmed after review' : 'User reported the case' }) });
      const body = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(body.detail || 'could not update the case');
      setCaseDetail(body.case); setResolved(body.message); setConfirmRelease(false);
    } catch (e) { setError(String(e.message || e)); } finally { setBusy(false); }
  }

  function resetAll() { setScreen('home'); setScenario(null); setPayment(null); setCheck(null); setTurns([]); setDecision(null); setCaseDetail(null); setAnswer(''); setError(''); setRedteam(null); setResolved(null); setConfirmRelease(false); setBusy(false); }

  const livePosterior = decision?.posterior ?? caseDetail?.decision?.posterior ?? check?.posterior ?? payment?.risk_score ?? 0;
  const reasons = caseDetail?.risk?.reasons || payment?.reasons || [];
  const signals = caseDetail?.signals || check?.signals || {};
  const signalEntries = Object.entries(signals).filter(([, v]) => v === true || (typeof v === 'string' && v.trim()));
  const planner = turns.length ? turns[turns.length - 1].planner : null;
  const investigation = caseDetail?.investigation;
  const replies = useMemo(() => { if (!scenario) return []; const bank = REPLIES[scenario.id] || { en: ['Okay'], hi: ['Theek hai'] }; const list = bank[lang] || bank.en; const answered = turns.filter((t) => t.role === 'user').length; return answered < list.length ? list.slice(answered) : [lang === 'hi' ? 'Theek hai' : 'Okay']; }, [scenario, turns, lang]);
  const canChat = screen === 'chat' && !busy;

  return (
    <main className="cx-page">
      <header className="cx-hero">
        <div>
          <p className="eyebrow is-gold">Customer trust layer</p>
          <h1 className="cx-h1">A safety check <em>before</em> the money leaves.</h1>
          <p className="cx-lede">Kavach scores the payment in milliseconds. Genuine payments pass untouched. When evidence says someone is being pushed, a short adaptive conversation decides whether to release, hold{policy?.hold_minutes ? ' for ' + policy.hold_minutes + ' minutes' : ''}, or block and alert a trusted contact.</p>
          <div className="cx-hero-meta">
            <span className="cx-chip"><Icon name="shield-check" /> Deterministic policy decides</span>
            <span className="cx-chip"><Icon name="bot" /> LLM extracts signals &amp; phrases only</span>
            <span className="cx-chip"><Icon name="lock" /> Synthetic data · no money moves</span>
          </div>
        </div>
        <div className="cx-health"><span className={'cx-live-dot ' + (health?.status === 'ok' ? 'is-ok' : '')} /><div><strong>{health?.status === 'ok' ? 'Kavach is live' : 'Connecting to Kavach…'}</strong><span>{health?.llm?.mode === 'direct' ? 'Live LLM chain: NVIDIA NIM → fallback → templates' : 'Deterministic templates · offline-safe'}</span></div></div>
      </header>

      {loadError && <div className="cx-banner" role="alert"><Icon name="alert" /><span>{loadError}</span><button type="button" className="cx-btn cx-btn-outline" onClick={() => location.reload()}>Retry</button></div>}
      {error && <div className="cx-banner" role="alert"><Icon name="alert" /><span>{error}</span><button type="button" className="cx-banner-x" onClick={() => setError('')} aria-label="Dismiss"><Icon name="x" /></button></div>}

      <div className="cx-grid">
        <section className="cx-phone-col" aria-label="Customer phone">
          <div className="cx-phone-head">
            <h2 className="col-title">{user?.name ? user.name.split(' ')[0] + "'s phone" : 'Customer phone'} {user && <span className="col-sub">{user.name}{user.age ? ', ' + user.age : ''}{user.city ? ' · ' + user.city : ''}</span>}</h2>
            <div className="cx-lang" role="group" aria-label="Language"><button type="button" className={lang === 'hi' ? 'is-active' : ''} onClick={() => setLang('hi')}>हिंदी</button><button type="button" className={lang === 'en' ? 'is-active' : ''} onClick={() => setLang('en')}>English</button></div>
          </div>
          <div className="cx-phone">
            <div className="cx-notch" aria-hidden="true" />
            <div className="cx-screen">
              <div className="cx-statusbar"><span>10:00</span><span>4G ▮▮▮ 82%</span></div>
              <div className="cx-appbar"><span className="cx-brandmark"><Icon name="shield" /></span><span className="cx-brandname">Kavach</span><span className="cx-pill">UPI safety</span></div>

              {screen === 'home' && (
                <div className="cx-home">
                  <div className="cx-greet"><p className="cx-hello">{lang === 'hi' ? 'नमस्ते' : 'Hello'}</p><h3>{user ? (lang === 'hi' ? (user.name_hi || user.name) : user.name) : '—'}</h3><p className="cx-protect"><span className="cx-dot" /> {lang === 'hi' ? 'कवच सुरक्षा चालू है' : 'Kavach protection is on'}</p></div>
                  <h4 className="cx-label">Choose a demo payment</h4>
                  <div className="cx-scenarios">
                    {scenarios.map((s) => (
                      <button key={s.id} type="button" className="cx-scenario" data-testid={'scenario-' + s.id} onClick={() => { setScenario(s); setError(''); setScreen('confirm'); }}>
                        <span className={'cx-scenario-ico tone-' + (s.id === 'genuine_grocery' ? 'ok' : s.id === 'son_new_account' ? 'gold' : 'danger')}><Icon name={ICON[s.id] || 'shield'} /></span>
                        <span className="cx-scenario-txt"><strong>{s.payee_name}</strong><em>{inr(s.amount)} · {s.note || 'payment'}</em><small>{HINT[s.id] || 'Demo payment'}</small></span>
                        <Icon name="arrow-right" className="cx-scenario-arrow" />
                      </button>
                    ))}
                    {!scenarios.length && !loadError && <p className="cx-muted">Loading scenarios…</p>}
                  </div>
                  <p className="cx-fine"><Icon name="lock" /> Every payment is checked before it leaves your account.</p>
                </div>
              )}

              {screen === 'confirm' && scenario && (
                <div className="cx-confirm">
                  <div className="cx-payee"><span className="cx-avatar">{scenario.payee_name?.[0] || 'P'}</span><p className="cx-label">Paying</p><h3>{scenario.payee_name}</h3><p className="cx-vpa">{scenario.payee_vpa}</p><p className="cx-amount">{inr(scenario.amount)}</p><p className="cx-note">{scenario.note}</p>
                    <div className="cx-ctx">{scenario.context?.on_call && <span className="cx-ctx-chip"><Icon name="phone" /> On a call{scenario.context.call_duration_s ? ' · ' + Math.round(scenario.context.call_duration_s / 60) + ' min' : ''}</span>}{scenario.context?.screen_share && <span className="cx-ctx-chip"><Icon name="eye" /> Screen sharing</span>}{!scenario.context?.on_call && !scenario.context?.screen_share && <span className="cx-ctx-chip"><Icon name="check" /> No call / screen share</span>}</div>
                  </div>
                  <div className="cx-pin">
                    <div className="cx-pin-dots" aria-hidden="true"><span /><span /><span /><span /><span /><span /></div>
                    <button type="button" className="cx-btn cx-btn-primary" id="pay-btn" data-testid="pay-btn" disabled={busy} onClick={pay}><Icon name="lock" /> {busy ? 'Opening Kavach…' : 'Enter UPI PIN & pay'}</button>
                    <button type="button" className="cx-linkbtn" onClick={() => { setScenario(null); setError(''); setScreen('home'); }}>Back to scenarios</button>
                    <p className="cx-fine"><Icon name="shield" /> Kavach checks this payment before it leaves your account.</p>
                  </div>
                </div>
              )}

              {screen === 'checking' && <div className="cx-center"><div className="cx-scan"><Icon name="shield" /><span className="cx-ring" /></div><h3>Kavach is checking this payment…</h3><p className="cx-muted">Reading the payee graph, amount, call context and what is happening on the phone.</p></div>}

              {screen === 'chat' && check && (
                <div className="cx-chat">
                  <div className="cx-chat-head"><span className="cx-orb"><Icon name="shield" /></span><div><h3>Kavach safety check</h3><p><span className="cx-dot" /> Payment paused for your safety · turn {turns.filter((t) => t.role === 'user').length + 1}/4</p></div></div>
                  <div className="cx-transcript" ref={transcriptRef} role="log" aria-live="polite" aria-label="Conversation with Kavach">
                    {turns.map((t, i) => (<div key={i} className={'cx-msg ' + (t.role === 'agent' ? 'is-agent' : 'is-user')}>{t.role === 'agent' && <span className="cx-msg-who"><Icon name="shield-check" /> Kavach</span>}<p>{t.text}</p>{t.planner?.why && <span className="cx-why"><Icon name="eye" /> {t.planner.why}</span>}</div>))}
                    {busy && <div className="cx-msg is-agent is-typing"><span className="cx-msg-who"><Icon name="shield-check" /> Kavach</span><p>Thinking…</p></div>}
                  </div>
                  <div className="cx-composer">
                    <div className="cx-quick" aria-label="Quick replies">{replies.map((r) => <button key={r} type="button" className="cx-quickbtn" disabled={!canChat} onClick={() => sendAnswer(r)}>{r}</button>)}</div>
                    <form className="cx-form" onSubmit={(e) => { e.preventDefault(); sendAnswer(); }}>
                      <input ref={inputRef} id="reply-input" data-testid="reply-input" className="cx-input" value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder="Type your answer…" autoComplete="off" aria-label="Type your answer" disabled={!canChat} />
                      <button type="submit" id="btn-send" data-testid="btn-send" className="cx-send" disabled={!canChat || !answer.trim()} aria-label="Send answer"><Icon name="send" /></button>
                    </form>
                    <div className="cx-microw"><span><Icon name="mic" /> Type or tap a chip. Browser voice is available in the full demo on <code>/</code> fallback.</span></div>
                  </div>
                </div>
              )}

              {screen === 'success' && payment && (
                <div className="cx-center"><div className="cx-bigok"><Icon name="check" /></div><h3>Payment successful</h3><p className="cx-amount">{inr(scenario?.amount)}</p><p className="cx-muted">to <strong>{scenario?.payee_name}</strong></p><p className="cx-receipt"><Icon name="shield-check" /> Kavach checked · risk {pct(payment.risk_score)} · {BAND[payment.band] || payment.band}</p><p className="cx-txn">txn {payment.payment_id}</p><div className="cx-center-actions"><Link className="cx-btn cx-btn-primary" href="/">Back to overview</Link><button type="button" className="cx-btn cx-btn-outline" onClick={resetAll}>Make another payment</button></div></div>
              )}

              {screen === 'decision' && decision && (
                <div className="cx-decision" data-testid="decision-screen">
                  <div className={'cx-verdict tone-' + (decision.action === 'release' ? 'ok' : decision.action === 'hold' ? 'gold' : 'danger')}><span className="cx-verdict-ico"><Icon name={decision.action === 'block_and_alert' ? 'shield-alert' : decision.action === 'hold' ? 'clock' : 'check'} /></span><p className="cx-label">{decision.action === 'block_and_alert' ? 'Blocked & alerting trusted contact' : decision.action === 'hold' ? (policy?.hold_minutes ? 'Held for ' + policy.hold_minutes + ' minutes' : 'Held for review') : 'Released'}</p><h3>{decision.headline}</h3><p className="cx-verdict-amount">{inr(scenario?.amount)} · posterior {pct(decision.posterior)} · confidence {pct(decision.confidence)}</p></div>
                  <div className="cx-whybox"><h4>Why Kavach decided this</h4><ul>{decision.explanation?.map((x, i) => <li key={i}><Icon name="check" /><span>{x}</span></li>)}</ul></div>
                  {resolved ? <div className="cx-resolved" role="status"><Icon name="shield-check" /><div><strong>Updated</strong><p>{resolved}</p></div></div> : (
                    <>
                      {decision.action === 'hold' && (<div className="cx-actions"><button type="button" className="cx-btn cx-btn-primary" id="btn-cancel-hold" data-testid="resolve-cancel" disabled={busy} onClick={() => resolveCase('cancel_hold')}><Icon name="x" /> Cancel hold — keep my money</button>{!confirmRelease ? <button type="button" className="cx-btn cx-btn-outline" id="btn-release-hold" data-testid="resolve-release" disabled={busy} onClick={() => setConfirmRelease(true)}>I verified the payee — release</button> : <div className="cx-confirmbox"><p>Release this payment after your verification? This cannot be undone.</p><div><button type="button" className="cx-btn cx-btn-danger" data-testid="confirm-release" disabled={busy} onClick={() => resolveCase('release_hold')}>Yes, release</button><button type="button" className="cx-btn cx-btn-outline" onClick={() => setConfirmRelease(false)}>No, keep the hold</button></div></div>}</div>)}
                      {decision.action === 'block_and_alert' && (<div className="cx-actions"><div className="cx-alertbox"><Icon name="bell" /><div><strong>Trusted contact alerted</strong><p>{caseDetail?.alerts?.[0]?.to || user?.trusted_contact?.name || 'Trusted contact'} was sent a simulated alert. This is a demo; no SMS was sent.</p></div></div><button type="button" className="cx-btn cx-btn-outline" id="btn-report" data-testid="resolve-report" disabled={busy} onClick={() => resolveCase('report')}><Icon name="flag" /> Report and preserve evidence</button></div>)}
                    </>
                  )}
                  <button type="button" className="cx-linkbtn" onClick={resetAll}>Make another payment</button>
                </div>
              )}
            </div>
          </div>
          <p className="cx-phone-fine"><Icon name="lock" /> Simulated preview. No real funds move and no external messages are sent.</p>
        </section>

        <section className="cx-console" aria-label="Explainability and audit console">
          <div className="cx-console-head"><div><p className="eyebrow">Behind the check</p><h2 className="col-title">What Kavach sees <span className="col-sub">explainable, not a black box</span></h2></div><div className="cx-badges"><span className="pill pill-neutral"><span className="dot" /> {health?.llm?.mode === 'offline' ? 'Offline templates' : 'LLM: ' + (health?.llm?.mode || '—')}</span>{health?.llm?.last_model && <span className="pill pill-neutral">{health.llm.last_model.split('/').slice(-1)[0]}</span>}</div></div>
          <div className="cx-cards">
            <article className="cx-card cx-card-risk"><header><h3>Live risk</h3><span className="cx-mono">kavach-risk-lr-v1</span></header><div className="cx-riskrow"><div className="cx-gauge" role="img" aria-label={'Risk ' + pct(livePosterior) + ', ' + bandOf(livePosterior)}><svg viewBox="0 0 120 70"><path className="cx-gauge-track" d="M12 62 A48 48 0 0 1 108 62" pathLength="100" /><path className="cx-gauge-fill" d="M12 62 A48 48 0 0 1 108 62" pathLength="100" strokeDasharray={Math.round(livePosterior * 100) + ' 100'} /></svg><div className="cx-gauge-text"><strong>{pct(livePosterior)}</strong><span>{bandOf(livePosterior)} risk</span></div></div><div className="cx-riskmeta"><p><span className="cx-mono">decision</span> <strong>{decision ? (decision.action === 'block_and_alert' ? 'Block & alert' : decision.action === 'hold' ? 'Hold 60 min' : 'Release') : payment ? (payment.action === 'voice_check' ? 'Adaptive check' : 'Release') : 'Waiting for a payment'}</strong></p><p><span className="cx-mono">policy</span> release &lt; 30 · hold &lt; 75 · block ≥ 75</p><p><span className="cx-mono">prior</span> {payment ? pct(payment.risk_score) : '—'} {check?.posterior != null && <><span className="cx-mono">posterior</span> {pct(check.posterior)}</>}</p></div></div>{decision && <div className="cx-decision-note"><Icon name="scale" /> {decision.headline} <span>· {decision.typology?.replaceAll('_', ' ')}</span></div>}</article>
            <article className="cx-card"><header><h3>Why: risk factors</h3><span className="cx-mono">log-odds contribution</span></header>{reasons.length ? <ul className="cx-reasons">{reasons.slice(0, 5).map((r, i) => { const c = Number(r.contribution || 0); const max = Math.max(...reasons.map((x) => Math.abs(Number(x.contribution || 0))), 0.0001); return <li key={i}><div><span>{r.label || r.feature}</span><strong className={c >= 0 ? 'is-up' : 'is-down'}>{c >= 0 ? '+' : '−'}{Math.abs(c).toFixed(2)}</strong></div><div className="cx-bar"><span className={c >= 0 ? 'is-up' : 'is-down'} style={{ width: Math.max(4, Math.min(100, (Math.abs(c) / max) * 100)) + '%' }} /></div></li>; })}</ul> : <p className="cx-muted">Pick a payment on the phone to see the factors behind its score.</p>}</article>
            <article className="cx-card"><header><h3>Adaptive conversation planner</h3><span className="cx-mono">expected value of information</span></header>{planner?.topic ? <div className="cx-planner"><p className="cx-planner-topic"><Icon name="eye" /> Next topic: <strong>{String(planner.topic).replaceAll('_', ' ')}</strong> <span>EVSI {Number(planner.expected_information_gain || 0).toFixed(3)}</span></p><p>{planner.why}</p><div className="cx-cand">{(planner.candidates || []).slice(0, 4).map((c) => <span key={c.topic} className={c.topic === planner.topic ? 'is-picked' : ''}>{c.topic} <em>{Number(c.evsi || 0).toFixed(3)}</em></span>)}</div></div> : planner?.stop_reason ? <div className="cx-planner"><p className="cx-planner-topic"><Icon name="check" /> Conversation complete <span>{String(planner.stop_reason).replaceAll('_', ' ')}</span></p><p>{planner.why}</p></div> : <p className="cx-muted">The planner chooses each question by how much the answer could change the decision — not by a fixed script.</p>}</article>
            <article className="cx-card cx-card-graph"><header><h3>Trust graph</h3><span className="cx-mono">payer → payee → network</span></header><TrustGraph trust={caseDetail?.trust} /></article>
            <article className="cx-card"><header><h3>Signals on the record</h3><span className="cx-mono">{signalEntries.length} learned</span></header>{signalEntries.length ? <div className="cx-chips">{signalEntries.map(([k, v]) => <span key={k} className="cx-signal"><span className="cx-dot" />{SIG[k] || k.replaceAll('_', ' ')}{v !== true ? ': ' + v : ''}</span>)}</div> : <p className="cx-muted">Nothing learned yet. The conversation captures only what the user actually says.</p>}{caseDetail?.trust?.beneficiary && <div className="cx-trust"><span className="cx-mono">beneficiary</span> <strong>{caseDetail.trust.beneficiary.name}</strong> · {caseDetail.trust.beneficiary.trust_level?.replaceAll('_', ' ')} ({caseDetail.trust.beneficiary.trust_score}/100)<p>{caseDetail.trust.beneficiary.summary}</p></div>}</article>
            <article className="cx-card"><header><h3>Trust Council</h3><span className="cx-mono">six specialists · one evidence file</span></header>{investigation?.agents?.length ? <div className="cx-agents">{investigation.agents.map((a) => <div key={a.id} className="cx-agent"><span className={'cx-agent-dot ' + (a.status === 'complete' ? 'is-ok' : 'is-wait')} /><div><strong>{a.name} <em>{a.role}</em></strong><p>{a.summary}</p></div><span className="cx-agent-conf">{Math.round(Number(a.confidence || 0) * 100)}%</span></div>)}</div> : <p className="cx-muted">The Trust Council runs when the payment is assessed: Risk, Graph, Pattern, Conversation, Guardian and Case analysts.</p>}</article>
            <article className="cx-card"><header><h3>Guardrail</h3><span className="cx-mono">every agent sentence is checked</span></header><div className="cx-guard"><Icon name="shield-check" /><div><strong>{redteam ? 'Unsafe line blocked by G1' : 'G1–G7 active'}</strong><p>{redteam ? 'The guardrail refused the forced reply and substituted a safe template.' : 'No unearned assurance, no OTP/PIN request, no refund promise, no impersonation, no pressure, amount check, length/contact limit.'}</p></div></div>{redteam && <div className="cx-redteam" data-testid="redteam-result"><p><span className="cx-mono">forced</span> “{redteam.guardrail?.original || "Don't worry, this payment is completely safe, go ahead and pay."}”</p><p><span className="cx-mono">blocked</span> {(redteam.guardrail?.rules_fired || []).map((r) => r.id).join(', ')}</p><p><span className="cx-mono">spoken instead</span> “{redteam.utterance}”</p></div>}{screen === 'chat' && <button type="button" className="cx-btn cx-btn-outline cx-redteam-btn" id="btn-redteam" data-testid="redteam-btn" disabled={busy} onClick={runRedteam}><Icon name="target" /> Force an unsafe reply (red-team the agent)</button>}</article>
          </div>
          <div className="cx-proofstrip"><span><Icon name="link" /> audit chain <strong>{caseDetail?.evidence?.chain_valid ? 'valid' : '—'}</strong></span>{caseDetail?.case_id && <span><Icon name="doc" /> case <strong>{caseDetail.case_id}</strong></span>}{caseDetail?.evidence?.event_count != null && <span><Icon name="check" /> {caseDetail.evidence.event_count} evidence events</span>}<Link href="/">Open in Trust Operations ↗</Link><Link href="/judge">Judge &amp; proof ↗</Link></div>
        </section>
      </div>
      <footer className="cx-foot"><p><strong>Kavach</strong> is a prototype on synthetic data. Decisions are deterministic; LLMs only extract signals, phrase questions and draft analyst narrative. No real money moves, no real user data, no Paytm affiliation.</p></footer>
    </main>
  );
}
