'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import Icon from '@/components/Icon';
import './voice.css';

const TONE = { digital_arrest: 'danger', kyc_refund: 'gold', son_new_account: 'gold', genuine_grocery: 'ok' };
const REPLIES = {
  en: ['Yes, a police officer is on the call and telling me to hurry', 'They told me not to tell anyone; it is for verification', 'Yes', 'Okay'],
  hi: ['Haan, police wale call par hain, jaldi karo', 'Unhone kaha kisi ko mat batana', 'Haan', 'Theek hai'],
};
const inr = (v) => '₹' + Number(v || 0).toLocaleString('en-IN');
const pct = (v) => Math.round(Number(v || 0) * 100) + '%';

export default function VoicePage() {
  const [health, setHealth] = useState(null); const [healthErr, setHealthErr] = useState(false);
  const [scenarios, setScenarios] = useState([]);
  const [policy, setPolicy] = useState(null);
  const [lang, setLang] = useState('en'); const [scenario, setScenario] = useState('');
  const [session, setSession] = useState(null); const [messages, setMessages] = useState([]);
  const [answer, setAnswer] = useState(''); const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const [vox, setVox] = useState(null); const [decision, setDecision] = useState(null); const [signals, setSignals] = useState({});
  const [audio, setAudio] = useState(''); const [turns, setTurns] = useState(0); const [starting, setStarting] = useState(false);
  const audioRef = useRef(null); const logRef = useRef(null);

  const loadHealth = useCallback(async () => {
    try { const r = await fetch('/voice/health', { cache: 'no-store' }); if (!r.ok) throw new Error('voice health ' + r.status); const d = await r.json(); setHealth(d); setHealthErr(false); }
    catch { setHealth(null); setHealthErr(true); }
  }, []);
  useEffect(() => {
    loadHealth();
    Promise.all([
      fetch('/api/demo/scenarios', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
      fetch('/api/ops/summary', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
    ]).then(([sc, sum]) => {
      const list = (sc?.scenarios || []).map((s) => ({
        id: s.id,
        label: s.payee_name || s.label,
        desc: inr(s.amount) + ' · ' + (s.note || s.payee_vpa),
        amount: s.amount,
        tone: TONE[s.id] || 'gold',
      }));
      setScenarios(list);
      if (list.length) {
        const preferred = list.find((x) => x.id === 'digital_arrest') || list[0];
        setScenario((cur) => cur || preferred.id);
      }
      if (sum?.policy) setPolicy(sum.policy);
    });
    const t = setInterval(loadHealth, 15000);
    return () => clearInterval(t);
  }, [loadHealth]);
  useEffect(() => { if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight; }, [messages, busy]);
  const selectedScenario = scenarios.find((s) => s.id === scenario) || null;
  const maxTurns = policy?.max_turns ?? 4;
  const holdMinutes = policy?.hold_minutes ?? null;

  function play(src) { setAudio(src); setTimeout(() => { try { if (audioRef.current) { audioRef.current.src = src; audioRef.current.play().catch(() => {}); } } catch {} }, 60); }
  async function start() {
    if (busy || starting) return;
    setStarting(true); setError(''); setMessages([]); setVox(null); setDecision(null); setSignals({}); setSession(null); setTurns(0);
    try {
      const r = await fetch('/voice/sessions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ lang, scenario }) });
      const body = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(body.detail || 'could not start voice session (' + r.status + ')');
      setSession({ id: body.session_id, prior: body.prior, band: body.band });
      setMessages([{ role: 'agent', text: body.greeting?.text || '…' }]);
      if (body.greeting?.audio_b64) play('data:audio/wav;base64,' + body.greeting.audio_b64);
      loadHealth();
    } catch (e) { setError(String(e.message || e) + ' — is the voice service running on :8010? Start it with .venv-voice\\Scripts\\python.exe -m voice.server'); }
    finally { setStarting(false); }
  }
  async function send(text) {
    const t = String(text ?? answer).trim();
    if (!t || !session || busy || decision) return;
    setBusy(true); setError(''); setAnswer('');
    setMessages((m) => [...m, { role: 'user', text: t }]);
    try {
      const r = await fetch('/voice/turns', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ session_id: session.id, text: t }) });
      const body = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(body.detail || 'voice turn failed (' + r.status + ')');
      setMessages((m) => [...m, { role: 'agent', text: body.reply?.text || '…' }]);
      if (body.reply?.audio_b64) play('data:audio/wav;base64,' + body.reply.audio_b64);
      setSignals(body.signals || {}); setTurns((x) => x + 1);
      if (body.voxgate) setVox(body.voxgate);
      if (body.done && body.decision) setDecision(body.decision);
    } catch (e) { setError(String(e.message || e)); }
    finally { setBusy(false); }
  }
  const tts = health?.tts || {}; const lastTts = tts.last || {};
  const terms = vox?.scorecard?.terms || [];
  return (
    <main className="v3-page">
      <header className="v3-header">
        <div className="v3-header-main">
          <p className="eyebrow">Customer Demo · Voice Lab</p>
          <h1>Approved-script <em>voice check</em></h1>
          <p>{healthErr ? 'Voice service offline (port 8010).' : health?.status === 'ok' ? 'Voice service ready.' : 'Checking voice service…'} Verbatim safety questions with sensitive-input redaction and no audio stored.</p>
        </div>
        <div className="v3-header-actions">
          <Link className="v3-btn v3-btn-outline v3-btn-sm" href="/customer"><Icon name="user" /> Text check</Link>
          <a className="v3-btn v3-btn-outline v3-btn-sm" href="http://127.0.0.1:8010/" target="_blank" rel="noopener"><Icon name="phone" /> Voice UI ↗</a>
        </div>
      </header>
      {error && <div className="v3-error" role="alert" style={{ marginTop: 12 }}><Icon name="alert" /><span>{error}</span></div>}
      {healthErr && (
        <div className="vo-down">
          <Icon name="phone" />
          <div><strong>The local voice service is not running on :8010.</strong><p>Start it with <code>.venv-voice\Scripts\python.exe -m voice.server</code> (or <code>start.py --voice</code>). The text customer check works without it, and the rest of Trust OS is unaffected.</p></div>
          <Link className="v3-btn v3-btn-primary" href="/customer">Use text check →</Link>
          <button type="button" className="v3-btn v3-btn-outline" onClick={loadHealth}>Retry</button>
        </div>
      )}
      <div className="vo-grid">
        <section className="v3-card vo-stage" aria-label="Voice check">
          <div className="v3-card-head"><div><h3>Voice safety check</h3><p>One short conversation before the money leaves · ≤ {maxTurns} turns</p></div><span className="v3-mono">{session ? 'session ' + session.id.slice(0, 14) + '…' : 'new session'}</span></div>
          {!session ? (
            <>
              <div className="vo-setup">
                <div className="vo-field"><span className="v3-mono">Select a payment scenario</span><div className="vo-scenarios">{scenarios.length === 0 ? <p className="v3-mono">Loading scenarios…</p> : scenarios.map((s) => <button key={s.id} type="button" className={'vo-scenario' + (scenario === s.id ? ' is-active' : '')} onClick={() => setScenario(s.id)}><span className={'vo-dot tone-' + s.tone} /><span><strong>{s.label}</strong><em>{s.desc}</em></span></button>)}</div></div>
                <div className="vo-row"><div><span className="v3-mono">Language</span><div className="vo-lang"><button type="button" className={lang === 'en' ? 'is-active' : ''} onClick={() => setLang('en')}>English</button><button type="button" className={lang === 'hi' ? 'is-active' : ''} onClick={() => setLang('hi')}>हिंदी</button></div></div><button type="button" className="v3-btn v3-btn-primary" onClick={start} disabled={starting || healthErr || !scenario} data-testid="voice-start"><Icon name="phone" /> {starting ? 'Opening voice check…' : 'Start voice check'}</button></div>
                <p className="v3-mono">Questions are read from the approved pack verbatim. The audio uses ElevenLabs when configured and falls back to local Piper; no audio is retained.</p>
              </div>
            </>
          ) : (
            <>
              <div className="vo-chat-head"><span className="vo-orb"><Icon name="shield" /></span><div><strong>Kavach voice agent</strong><span><i /> {decision ? 'Check complete' : 'Listening / ready'} · turn {Math.min(turns + 1, maxTurns)}/{maxTurns} · prior {pct(session.prior)}</span></div><span className={'v3-pill ' + (decision?.action === 'block_and_alert' ? 'is-red' : decision?.action === 'hold' ? 'is-amber' : decision ? 'is-ok' : 'is-blue')}>{decision ? (decision.action === 'block_and_alert' ? 'Blocked' : decision.action === 'hold' ? 'On hold' : 'Released') : 'In progress'}</span></div>
              <div className="vo-transcript" ref={logRef} role="log" aria-live="polite">
                {messages.map((m, i) => <div key={i} className={'vo-msg ' + (m.role === 'agent' ? 'is-agent' : 'is-user')}>{m.role === 'agent' && <span className="vo-who"><Icon name="shield-check" /> Kavach · approved pack</span>}<p>{m.text}</p></div>)}
                {busy && <div className="vo-msg is-agent"><span className="vo-who"><Icon name="shield-check" /> Kavach</span><p className="vo-thinking">Thinking and synthesizing voice…</p></div>}
              </div>
              {!decision && (
                <div className="vo-composer">
                  <div className="vo-replies">{(REPLIES[lang] || REPLIES.en).map((r) => <button key={r} type="button" className="vo-reply" disabled={busy} onClick={() => send(r)}>{r}</button>)}</div>
                  <form className="vo-form" onSubmit={(e) => { e.preventDefault(); send(); }}><input value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder="Type your answer (OTP/PIN/card numbers are redacted)…" aria-label="Type your answer" disabled={busy} data-testid="voice-input" /><button type="submit" className="v3-btn v3-btn-primary" disabled={busy || !answer.trim()} data-testid="voice-send"><Icon name="send" /> Send</button></form>
                </div>
              )}
              {decision && (
                <div className={'vo-verdict tone-' + (decision.action === 'block_and_alert' ? 'danger' : decision.action === 'hold' ? 'gold' : 'ok')} data-testid="voice-decision">
                  <div className="vo-verdict-head"><span className="vo-verdict-ico"><Icon name={decision.action === 'block_and_alert' ? 'shield-alert' : decision.action === 'hold' ? 'clock' : 'check'} /></span><div><p className="v3-mono">{decision.action === 'block_and_alert' ? 'Blocked & alerting trusted contact' : decision.action === 'hold' ? (holdMinutes ? 'Held for ' + holdMinutes + ' minutes' : 'Held for review') : 'Released'}</p><h3>{decision.headline}</h3></div></div>
                  <p className="vo-verdict-meta">{selectedScenario ? inr(selectedScenario.amount) + ' · ' : ''}posterior {pct(decision.posterior)} · confidence {pct(decision.confidence)}</p>
                  <ul className="vo-why">{(decision.explanation || []).map((x, i) => <li key={i}><Icon name="check" /><span>{x}</span></li>)}</ul>
                  <div className="vo-actions"><Link className="v3-btn v3-btn-primary" href="/cases"><Icon name="doc" /> Open in case desk</Link><button type="button" className="v3-btn v3-btn-outline" onClick={() => { setSession(null); setMessages([]); setDecision(null); setVox(null); setSignals({}); setTurns(0); }}><Icon name="refresh" /> New voice check</button></div>
                </div>
              )}
            </>
          )}
          {audio && <audio ref={audioRef} src={audio} controls className="vo-audio" aria-label="Latest agent voice reply" />}
        </section>

        <aside className="v3-col">
          <section className="v3-card v3-card-dark">
            <div className="v3-card-head"><div><h3>VoxGate review envelope</h3><p>Approved pack · explained scorecard · human gate</p></div><span className="v3-pill is-ok">{vox?.pack_version || 'voxgate-kavach-1.0'}</span></div>
            <div className="vo-vox-facts">
              <div><span className="v3-mono">Questions</span><strong>Verbatim approved pack</strong></div>
              <div><span className="v3-mono">Sensitive input</span><strong>{vox?.sensitive_input?.redacted ? 'Redacted: ' + vox.sensitive_input.flags.join(', ') : 'None detected'}</strong></div>
              <div><span className="v3-mono">Human review</span><strong>{vox?.review?.human_review_required ? 'Required · ' + vox.review.reviewer : vox ? 'Not required' : 'Pending outcome'}</strong></div>
              <div><span className="v3-mono">Auto-release</span><strong>{vox?.review ? (vox.review.auto_release ? 'Policy release only' : 'No') : '—'}</strong></div>
            </div>
            {vox?.review?.reason && <p className="vo-vox-reason"><Icon name="scale" /> {vox.review.reason}</p>}
            {terms.length > 0 ? (
              <div className="vo-score"><p className="v3-mono">Explained scorecard · additive log-odds</p>{terms.map((t) => <div key={t.signal} className="vo-term"><span>{t.label}</span><b>{(t.log_odds >= 0 ? '+' : '') + t.log_odds}</b></div>)}<div className="vo-term vo-term-total"><span>Prior {pct(vox.scorecard.prior)} → Posterior {pct(vox.scorecard.posterior)}</span><b>{vox.scorecard.band}</b></div></div>
            ) : <p className="v3-mono" style={{ marginTop: 8 }}>Answer a turn to populate the explained scorecard (prior + signal log-odds).</p>}
          </section>
          <section className="v3-card">
            <div className="v3-card-head"><div><h3>Voice pipeline</h3><p>Local-first, with a hosted voice option</p></div><a href="http://127.0.0.1:8010/voice/health" target="_blank" rel="noopener">Health ↗</a></div>
            <div className="vo-pipe">
              {[['1 · Browser', 'Text or mic audio → /voice/sessions & /voice/turns'], ['2 · STT', 'faster-whisper small · ' + (health?.stt?.model || '—') + ' · hi/en'], ['3 · Control plane', 'Verbatim approved questions + bounded LLM extraction + deterministic policy'], ['4 · TTS', (tts.elevenlabs_configured ? 'ElevenLabs ' + (lastTts.provider === 'elevenlabs' ? '(used)' : 'configured') : 'Piper local') + ' → WAV reply'], ['5 · Evidence', 'Signals + posterior + VoxGate envelope; no audio written to audit']].map(([k, d]) => <div key={k} className="vo-pipe-row"><span className="v3-mono">{k}</span><strong>{d}</strong></div>)}
            </div>
          </section>
          <section className="v3-card">
            <div className="v3-card-head"><div><h3>What VoxGate adds</h3><p>Borrowed from regulated voice intake</p></div></div>
            <ul className="cp-rules" style={{ color: 'var(--st-primary)' }}>
              <li><strong>Questions stay approved:</strong> the voice path never lets the LLM reword the safety question; it only interprets the answer and phrases the conversation around it.</li>
              <li><strong>Sensitive input is never accepted:</strong> OTP, PIN, CVV, card and password-like text is redacted before the agent sees it and never stored.</li>
              <li><strong>Explained scorecard:</strong> prior + each signal’s fixed log-odds, additive and auditable.</li>
              <li><strong>Human review gate:</strong> hold/block outcomes are parked for <em>Fraud Operations</em>; no auto-release from voice above the hold threshold.</li>
              <li><strong>Fail safe:</strong> ElevenLabs failure falls back to local Piper; provider outage removes evidence rather than adding reassurance.</li>
            </ul>
            <div className="vf-links"><Link href="/judge">Judge & proof</Link><Link href="/audit">Audit & evidence</Link><Link href="/copilot">Ask Kavach AI</Link></div>
          </section>
        </aside>
      </div>
      <footer className="v3-foot"><p><strong>Voice lab</strong> · Pipecat + Whisper + ElevenLabs/Piper · VoxGate principles · synthetic data, no audio stored.</p><div><Link href="/">Command Centre</Link><Link href="/customer">Text check</Link></div></footer>
    </main>
  );
}
