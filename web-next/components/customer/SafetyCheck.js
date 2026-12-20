'use client';
import { useEffect, useRef, useState } from 'react';
import Icon from '@/components/Icon';
import { call, newKey } from '@/lib/api';
import { inr } from '@/lib/ops';
import BankView from './BankView';
import { LANGS, REPLIES, T } from './copy';
import useVoice from './useVoice';
import './phone.css';

const ICON = { genuine_grocery: 'shield-check', digital_arrest: 'phone', son_new_account: 'user', kyc_refund: 'eye' };
const MAX_TURNS = 4;

/* The customer's phone, with what the bank sees beside it.  `voice` starts with sound on. */
export default function SafetyCheck({ voice = false }) {
  const [scenarios, setScenarios] = useState([]);
  const [user, setUser] = useState(null);
  const [lang, setLang] = useState('en');
  const [screen, setScreen] = useState('home');
  const [scenario, setScenario] = useState(null);
  const [payment, setPayment] = useState(null);
  const [check, setCheck] = useState(null);
  const [turns, setTurns] = useState([]);
  const [decision, setDecision] = useState(null);
  const [detail, setDetail] = useState(null);
  const [answer, setAnswer] = useState('');
  const [unsure, setUnsure] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [resolved, setResolved] = useState('');
  const [confirming, setConfirming] = useState(false);
  const payKey = useRef('');
  const log = useRef(null);
  const t = T[lang];
  const speech = useVoice(lang, { onSure: (text) => send(text), onUnsure: setUnsure });

  function loadScenarios() {
    setError('');
    call('/api/demo/scenarios').then((d) => { setScenarios(d.scenarios || []); setUser(d.user || null); }).catch((e) => setError(e.message));
  }
  useEffect(loadScenarios, []);
  useEffect(() => { if (voice) speech.setMuted(false); }, [voice]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (log.current) log.current.scrollTop = log.current.scrollHeight; }, [turns, unsure]);

  const spoken = (text) => { if (!speech.muted) speech.say(text); };
  const refresh = (id) => call('/api/cases/' + encodeURIComponent(id)).then((d) => setDetail(d.case)).catch(() => {});

  function open(s) { payKey.current = newKey('pay'); setScenario(s); setError(''); setScreen('confirm'); }

  async function pay() {
    if (busy) return;
    setBusy(true); setError(''); setScreen('checking');
    try {
      // The same key on a retry means a flaky connection can never pay twice.
      const p = await call('/api/payments/assess', { idempotencyKey: payKey.current, body: { user_id: 'u_kamla', payee_vpa: scenario.payee_vpa, payee_name: scenario.payee_name, amount: scenario.amount, note: scenario.note, lang, context: scenario.context } });
      setPayment(p); refresh(p.case_id);
      if (p.action === 'release') { setScreen('success'); return; }
      const c = await call('/api/checks/start', { idempotencyKey: payKey.current + '-check', body: { payment_id: p.payment_id, lang } });
      setCheck(c); setTurns([{ who: 'kavach', text: c.utterance, planner: c.planner }]); setScreen('chat'); spoken(c.utterance);
    } catch (e) { setError(e.message); setScreen('confirm'); }
    finally { setBusy(false); }
  }

  async function send(raw) {
    const text = String(raw ?? answer).trim();
    if (!text || !check || busy) return;
    speech.quiet(); setBusy(true); setError(''); setAnswer(''); setUnsure('');
    setTurns((x) => [...x, { who: 'me', text }]);
    try {
      const r = await call('/api/checks/' + encodeURIComponent(check.check_id) + '/answer', { body: { text } });
      const hidden = Array.isArray(r.sensitive_input) ? r.sensitive_input.length > 0 : !!r.sensitive_input;
      setTurns((x) => [...(hidden ? [...x.slice(0, -1), { who: 'me', hidden: true }] : x), { who: 'kavach', text: r.utterance, planner: r.planner }]);
      setCheck((c) => ({ ...c, ...r }));
      if (r.done && r.decision) { setDecision(r.decision); setScreen('decision'); spoken(r.decision.headline || r.utterance); } else spoken(r.utterance);
      refresh(payment.case_id);
    } catch (e) { setError(e.message); setAnswer(text); setTurns((x) => x.slice(0, -1)); }
    finally { setBusy(false); }
  }

  async function resolve(action) {
    setBusy(true); setError('');
    try { const r = await call('/api/cases/' + encodeURIComponent(payment.case_id) + '/resolve', { body: { action, actor: 'user', note: '' } }); setDetail(r.case); setResolved(action); setConfirming(false); }
    catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }

  function reset() {
    speech.quiet(); setScreen('home'); setScenario(null); setPayment(null); setCheck(null); setTurns([]); setDecision(null); setDetail(null); setAnswer(''); setUnsure(''); setError(''); setResolved(''); setConfirming(false);
  }

  const asked = turns.filter((x) => x.who === 'me').length;
  const example = (REPLIES[scenario?.id]?.[lang] || [])[asked];
  const tone = decision?.action === 'block_and_alert' ? 'is-red' : decision?.action === 'hold' && resolved !== 'release_hold' ? 'is-amber' : 'is-ok';
  const paid = screen === 'success' || resolved === 'release_hold' || decision?.action === 'release';
  const contact = detail?.alerts?.[0]?.to || user?.trusted_contact?.name;

  return (
    <div className="ph-grid">
      <section className="ph" aria-label="Customer phone" lang={lang}>
        <div className="ph-top">
          <div className="k-seg" role="group" aria-label="Language">{LANGS.map(([id, label]) => <button key={id} type="button" lang={id} aria-pressed={lang === id} disabled={screen === 'chat' || screen === 'decision'} onClick={() => setLang(id)}>{label}</button>)}</div>
          <button type="button" className="k-icon-btn" aria-pressed={!speech.muted} aria-label={speech.muted ? t.readAloud : t.soundOff} title={speech.muted ? t.readAloud : t.soundOff} onClick={() => { if (!speech.muted) speech.quiet(); else if (screen === 'chat') speech.say(turns.filter((x) => x.who === 'kavach').at(-1)?.text); speech.setMuted(!speech.muted); }}><Icon name={speech.muted ? 'mute' : 'speaker'} /></button>
        </div>

        {error && <div className="ph-error" role="alert"><Icon name="alert" /><span>{error}</span>{!scenarios.length && <button type="button" className="v3-btn v3-btn-outline v3-btn-sm" onClick={loadScenarios}>Try again</button>}</div>}

        {screen === 'home' && (
          <div className="ph-body">
            <p className="ph-soft">{t.hello}{user ? ', ' + (lang === 'en' ? user.name : user.name_hi || user.name) : ''}</p>
            <h2>{t.choose}</h2>
            <div className="ph-list">
              {scenarios.map((s) => <button key={s.id} type="button" data-testid={'scenario-' + s.id} onClick={() => open(s)}><span className="ph-ico"><Icon name={ICON[s.id] || 'user'} /></span><span><strong>{s.payee_name}</strong><em>{s.note}</em></span><b>{inr(s.amount)}</b></button>)}
            </div>
          </div>
        )}

        {screen === 'confirm' && scenario && (
          <div className="ph-body is-center">
            <span className="ph-avatar" aria-hidden="true">{scenario.payee_name[0]}</span>
            <p className="ph-soft">{t.paying}</p><h2>{scenario.payee_name}</h2><p className="ph-soft">{scenario.payee_vpa}</p>
            <p className="ph-amount">{inr(scenario.amount)}</p>
            {scenario.context?.on_call && <p className="ph-note"><Icon name="phone" />{t.onCall}</p>}
            {scenario.context?.screen_share && <p className="ph-note"><Icon name="eye" />{t.sharing}</p>}
            <div className="ph-foot"><button type="button" className="ph-btn" id="pay-btn" data-testid="pay-btn" disabled={busy} onClick={pay}>{t.pay} {inr(scenario.amount)}</button><button type="button" className="ph-btn is-quiet" onClick={reset}>{t.back}</button></div>
          </div>
        )}

        {screen === 'checking' && <div className="ph-body is-center is-mid" role="status"><span className="ph-pulse"><Icon name="shield" /></span><h2>{t.checking}</h2><p className="ph-soft">{t.checkingSub}</p></div>}

        {screen === 'chat' && (
          <div className="ph-body is-chat">
            <div className="ph-progress"><strong>{t.paused}</strong><span>{t.question} {Math.min(asked + 1, MAX_TURNS)} {t.of} {MAX_TURNS}</span><div aria-hidden="true">{[0, 1, 2, 3].map((i) => <i key={i} className={i <= asked ? 'is-on' : ''} />)}</div></div>
            <div className="ph-log" ref={log} role="log" aria-live="polite">
              {turns.map((x, i) => x.hidden ? <p key={i} className="ph-hidden"><Icon name="lock" />{t.hidden}</p> : <p key={i} className={'ph-msg is-' + x.who}>{x.text}</p>)}
              {busy && <p className="ph-msg is-kavach ph-dots" aria-label={t.checking}><i /><i /><i /></p>}
              {unsure && <div className="ph-unsure" role="alertdialog" aria-label={t.sure}><p>{t.sure}</p><strong>{unsure}</strong><div><button type="button" className="ph-btn" onClick={() => send(unsure)}>{t.yesSend}</button><button type="button" className="ph-btn is-quiet" onClick={() => { setUnsure(''); speech.listen(); }}>{t.again}</button></div></div>}
            </div>
            {speech.problem && <p className="ph-hint" role="status">{t[speech.problem]}</p>}
            <div className="ph-quick">{[...(example ? [example] : []), ...t.quick].map((q, i) => <button key={q} type="button" className={'cx-quickbtn' + (example && i === 0 ? ' is-example' : '')} disabled={busy} onClick={() => send(q)}>{q}</button>)}</div>
            <form className="ph-form" onSubmit={(e) => { e.preventDefault(); send(); }}>
              {speech.canListen && <button type="button" className={'ph-mic' + (speech.listening ? ' is-on' : '')} aria-label={speech.listening ? t.listening : t.speak} title={t.speak} disabled={busy} onClick={speech.listening ? speech.stop : speech.listen}><Icon name="mic" /></button>}
              <input id="reply-input" data-testid="reply-input" value={speech.listening ? speech.heard : answer} readOnly={speech.listening} onChange={(e) => setAnswer(e.target.value)} placeholder={speech.listening ? t.listening : t.type} aria-label={t.type} autoComplete="off" disabled={busy} />
              <button type="submit" id="btn-send" data-testid="btn-send" className="ph-send" aria-label={t.send} disabled={busy || speech.listening || !answer.trim()}><Icon name="send" /></button>
            </form>
          </div>
        )}

        {(screen === 'success' || screen === 'decision') && (
          <div className="ph-body is-center" data-testid={decision ? 'decision-screen' : 'success-screen'}>
            <span className={'ph-result ' + tone}><Icon name={tone === 'is-red' ? 'shield-alert' : tone === 'is-amber' ? 'clock' : 'check'} /></span>
            <h2>{paid ? t.success : tone === 'is-red' ? t.blockedTitle : t.held}</h2>
            <p className="ph-amount">{inr(scenario?.amount)}</p>
            <p className="ph-soft">{paid ? t.to + ' ' + scenario?.payee_name : t.safe}</p>
            {decision && !paid && decision.explanation?.length > 0 && <div className="ph-why"><h3>{t.why}</h3><ul>{decision.explanation.slice(0, 3).map((x, i) => <li key={i}>{x}</li>)}</ul></div>}
            {decision?.action === 'block_and_alert' && contact && <div className="ph-told"><Icon name="bell" /><span><strong>{contact} {t.told}</strong>{t.toldSub}</span></div>}
            {tone === 'is-red' && <p className="ph-soft">{t.call}</p>}
            <div className="ph-foot">
              {decision?.action === 'hold' && !resolved && !confirming && <><button type="button" className="ph-btn" id="btn-cancel-hold" data-testid="resolve-cancel" disabled={busy} onClick={() => resolve('cancel_hold')}>{t.cancel}</button><button type="button" className="ph-btn is-quiet" id="btn-release-hold" data-testid="resolve-release" disabled={busy} onClick={() => setConfirming(true)}>{t.release}</button></>}
              {confirming && <><p>{t.sureRelease}</p><button type="button" className="ph-btn" onClick={() => setConfirming(false)}>{t.keep}</button><button type="button" className="ph-btn is-red" data-testid="confirm-release" disabled={busy} onClick={() => resolve('release_hold')}>{t.yesPay}</button></>}
              {decision?.action === 'block_and_alert' && !resolved && <button type="button" className="ph-btn" id="btn-report" data-testid="resolve-report" disabled={busy} onClick={() => resolve('report')}>{t.report}</button>}
              {resolved && <p className="ph-done" role="status"><Icon name="check" />{{ cancel_hold: t.safe, release_hold: t.success, report: t.report }[resolved]}</p>}
              {!confirming && <button type="button" className="ph-btn is-quiet" onClick={reset}>{t.another}</button>}
            </div>
          </div>
        )}
      </section>
      <BankView payment={payment} check={check} decision={decision} detail={detail} planner={turns.filter((x) => x.planner).at(-1)?.planner} asking={screen === 'chat'} />
    </div>
  );
}
