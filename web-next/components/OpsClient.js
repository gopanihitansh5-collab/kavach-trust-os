'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import Icon from './Icon';
import CaseFile from './OpsCaseFile';
import { Age, HoldCd } from './OpsBits';
import {
  ACTION_VERB, ACTION_NOTE, DEFAULT_QUESTIONS, FILTERS, RESOLVE_FALLBACK, STATUS,
  actionTitle, actionsFor, agentStatusInfo, alertStatusInfo, api, ApiError, bandOf, clamp, filteredCases,
  filterCounts, fmtClock, fmtClockSec, fmtDateTime, fmtMs, hasBriefContent, healthParts, holdDeadline, holdText,
  inr, inrCompact, num, pct, pretty, relAge, rowSig, rowSigFromCase, splitParagraphs, typologyRowLabel, typologyLabel,
} from '../lib/ops';

const reduceMotion = () => !!(typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

const KPI_DEFS = [
  { key: 'payments_screened', label: 'Payments screened', idx: '01', cap: 'Assessed by the risk graph and policy before any money moved.' },
  { key: 'value_protected', label: 'Value protected', idx: '02', cap: 'Sum of blocked, cancelled-hold and reported cases — kept from release in this demo.', cls: 'kpi-value-ok' },
  { key: 'threats_detected', label: 'Threats stopped', idx: '03', cap: 'Payments flagged by the risk model and held or blocked before release.' },
  { key: 'active_holds', label: 'Active holds', idx: '04', cap: 'Cases on hold, waiting for an analyst decision.' },
  { key: 'avg_decision_ms', label: 'Avg decision time', idx: '05', cap: 'Risk + policy latency, excluding optional LLM narrative calls.' },
  { key: 'guardrail_blocks', label: 'Guardrail blocks', idx: '06', cap: 'Unsafe LLM lines withheld by the deterministic guardrail.' },
];

function kpiModel(summary) {
  const values = { payments_screened: '—', value_protected: '—', threats_detected: '—', active_holds: '—', avg_decision_ms: '—', guardrail_blocks: '—' };
  const titles = {};
  if (!summary || typeof summary !== 'object') return { values, titles, holdsWarn: false, cap: 'Cases on hold, waiting for an analyst decision.' };
  const k = summary.kpis && typeof summary.kpis === 'object' ? summary.kpis : {};
  const screened = num(k.payments_screened, null);
  if (screened != null) { values.payments_screened = screened.toLocaleString('en-IN'); titles.payments_screened = 'Payments assessed by the risk graph and policy in this demo session'; }
  const pv = num(k.value_protected, null);
  if (pv != null) { values.value_protected = inrCompact(pv); titles.value_protected = 'Value protected: ' + inr(pv) + ' — blocked, cancelled-hold and reported cases (demo definition)'; }
  let threats = num(k.threats_detected, null);
  if (threats == null) {
    const parts = [num(k.blocked, null), num(k.held, null), num(k.cancelled_hold, null)].filter((x) => x != null);
    threats = parts.length ? parts.reduce((a, b) => a + b, 0) : null;
  }
  if (threats != null) { values.threats_detected = threats.toLocaleString('en-IN'); titles.threats_detected = 'Payments flagged by the risk model and held or blocked before release (demo)'; }
  const holds = num(k.active_holds, null);
  if (holds != null) { values.active_holds = holds.toLocaleString('en-IN'); titles.active_holds = 'Cases currently on hold, waiting for an analyst decision'; }
  const ms = num(k.avg_decision_ms, null);
  if (ms != null) { values.avg_decision_ms = fmtMs(ms); titles.avg_decision_ms = 'Average decision time: ' + fmtMs(ms) + ' (risk + policy, excluding optional LLM narrative calls)'; }
  const gb = num(k.guardrail_blocks, null);
  if (gb != null) { values.guardrail_blocks = gb.toLocaleString('en-IN'); titles.guardrail_blocks = 'Unsafe LLM lines withheld by the deterministic guardrail'; }
  const policy = summary.policy && typeof summary.policy === 'object' ? summary.policy : {};
  const holdMin = num(policy.hold_minutes, null);
  return {
    values, titles, holdsWarn: holds != null && holds > 0,
    cap: holdMin ? 'Cases on hold, waiting for an analyst decision (' + holdMin + '-min hold window).' : 'Cases on hold, waiting for an analyst decision.',
  };
}

function healthPillModel(store) {
  if (store.connError) return { cls: 'health-pill is-offline', text: 'API offline', model: '', title: "Can't reach the Kavach API. " + (store.connError.message || 'Retrying automatically every 5 seconds.') };
  if (!store.healthOk) {
    if (!store.initialLoaded) return { cls: 'health-pill is-loading', text: 'Connecting…', model: '', title: 'Checking the live provider status.' };
    return { cls: 'health-pill is-warn', text: 'Status unavailable', model: '', title: 'The health endpoint is unavailable; portfolio data may still be live.' };
  }
  const hp = healthParts(store.health);
  const degraded = hp.status && hp.status !== 'ok';
  const off = /offline|determin|template|mock|disabled/i.test(hp.mode);
  const text = (degraded ? 'Degraded' : 'Live') + ' · ' + (hp.mode ? (off ? 'LLM ' + hp.mode : hp.mode) : 'connected');
  const model = hp.lastModel || 'no model call yet';
  return {
    cls: 'health-pill' + (degraded ? ' is-warn' : ' is-live'), text, model,
    title: 'Provider mode: ' + (hp.mode || '—') + ' · last model: ' + (hp.lastModel || 'none yet') + (hp.chain.length ? ' · chain: ' + hp.chain.join(' → ') : ''),
  };
}

function connBannerText(store) {
  const e = store.connError;
  if (!e) return '';
  const stale = store.lastRefresh ? 'Showing the last data received at ' + fmtClockSec(store.lastRefresh) + '.' : 'No portfolio data has loaded yet.';
  if (e.status === 0) return "Can't reach the Kavach API. " + stale + ' Retrying automatically every 5 seconds.';
  return 'A live refresh failed (' + (e.message || 'server error') + '). ' + stale;
}

/* ------------------------------------------------------------------ small presentational pieces */
function Typologies({ summary, playbooks }) {
  if (!summary || typeof summary !== 'object') {
    return <p className="intel-empty"><Icon name="graph" /><span>Loading typology distribution…</span></p>;
  }
  const list = (Array.isArray(summary.typologies) ? summary.typologies : []).filter((t) => t && num(t.count, 0) > 0);
  if (!list.length) return <p className="intel-empty"><Icon name="graph" /><span>No typologies have been flagged yet — seed the demo portfolio to see the mix.</span></p>;
  const max = Math.max.apply(null, list.map((t) => num(t.count, 0)).concat([1]));
  return (
    <>
      {list.map((t, i) => {
        const label = t.label || typologyLabel(t.typology, playbooks);
        const count = num(t.count, 0);
        const val = num(t.value, null);
        return (
          <div className="t-row" key={t.typology || i}>
            <div className="t-top">
              <span className="t-label" title={label}>{label}</span>
              <span className="t-nums">
                <span className="t-count" title={count + ' case(s)'}>{String(count)}</span>
                {val != null ? <span className="t-val" title={'Amount at stake: ' + inr(val)}>{inrCompact(val)}</span> : null}
              </span>
            </div>
            <div className="t-bar" aria-hidden="true"><span style={{ width: clamp((count / max) * 100, 5, 100).toFixed(1) + '%' }} /></div>
          </div>
        );
      })}
      <p className="intel-fine">Case count per typology; value is the amount at stake in those cases.</p>
    </>
  );
}

function Funnel({ summary }) {
  if (!summary || typeof summary !== 'object') return <p className="intel-empty"><Icon name="scale" /><span>Loading funnel…</span></p>;
  const list = (Array.isArray(summary.funnel) ? summary.funnel : []).filter((f) => f && f.stage != null);
  if (!list.length) return <p className="intel-empty"><Icon name="scale" /><span>No screening activity yet — the funnel fills as payments are assessed.</span></p>;
  const max = Math.max.apply(null, list.map((f) => num(f.count, 0)).concat([1]));
  const cls = (stage) => {
    const s = String(stage || '').toLowerCase();
    if (s.indexOf('block') !== -1) return 'is-blocked';
    if (s.indexOf('held') !== -1 || s.indexOf('hold') !== -1) return 'is-held';
    if (s.indexOf('check') !== -1) return 'is-checked';
    return '';
  };
  return (
    <>
      {list.map((f, i) => {
        const count = num(f.count, 0);
        return (
          <div className="f-row" key={(f.stage || i) + '-' + i}>
            <div className="f-top">
              <span className="f-label">{String(f.stage)}</span>
              <span className="f-count" title={count + ' case(s)'}>{String(count)}</span>
            </div>
            <div className="f-bar" aria-hidden="true"><span className={cls(f.stage)} style={{ width: clamp((count / max) * 100, 4, 100).toFixed(1) + '%' }} /></div>
          </div>
        );
      })}
      <p className="intel-fine">Held and blocked are outcomes inside checked payments — stages overlap, so counts are not additive.</p>
    </>
  );
}

const OUTCOME_COLOR = {
  blocked: 'var(--danger-strong)', reported: '#8a2a14', failed: '#8a2a14',
  held: 'var(--warn-strong)', in_review: 'var(--conv)',
  released: 'var(--ok-strong)', released_after_hold: 'var(--ok-strong)',
  cancelled_hold: '#8a7a5e',
};

function Outcomes({ summary }) {
  if (!summary || typeof summary !== 'object') return <p className="intel-empty"><Icon name="flag" /><span>Loading outcomes…</span></p>;
  const list = (Array.isArray(summary.outcomes) ? summary.outcomes : []).filter((o) => o && o.status != null && (num(o.count, 0) > 0 || num(o.value, 0) > 0));
  if (!list.length) return <p className="intel-empty"><Icon name="flag" /><span>No lifecycle outcomes yet — seed the demo portfolio to see where cases land.</span></p>;
  const max = Math.max.apply(null, list.map((o) => num(o.count, 0)).concat([1]));
  return (
    <>
      {list.map((o, i) => {
        const count = num(o.count, 0);
        const val = num(o.value, null);
        const color = OUTCOME_COLOR[o.status] || 'var(--indigo)';
        const label = (STATUS[o.status] && STATUS[o.status].label) || pretty(o.status);
        return (
          <div className="o-row" key={(o.status || i) + '-' + i}>
            <div className="o-top">
              <span className="o-label"><span className="o-dot" style={{ background: color }} aria-hidden="true" />{label}</span>
              <span className="o-nums">
                <span className="o-count" title={count + ' case(s)'}>{String(count)}</span>
                {val != null ? <span className="o-val" title={'Amount across these cases: ' + inr(val)}>{inrCompact(val)}</span> : null}
              </span>
            </div>
            <div className="o-bar" aria-hidden="true"><span style={{ width: clamp((count / max) * 100, 4, 100).toFixed(1) + '%', background: color }} /></div>
          </div>
        );
      })}
    </>
  );
}

function ActiveHolds({ summary, cases, casesOk, initialLoaded, policy, playbooks, onOpen }) {
  const k = summary && summary.kpis && typeof summary.kpis === 'object' ? summary.kpis : {};
  const held = cases.filter((c) => c && c.status === 'held');
  const inReview = cases.filter((c) => c && c.status === 'in_review');
  const activeCount = num(k.active_holds, null);
  const count = activeCount != null ? activeCount : held.length;
  const heldValue = held.reduce((a, c) => a + (num(c.amount, 0) || 0), 0);
  const holdMin = num(summary && summary.policy && summary.policy.hold_minutes, null);
  const metaItems = [];
  if (holdMin != null) metaItems.push(<span className="hold-pill" key="win">Hold window <strong>{holdMin} min</strong></span>);
  if (num(k.open_cases, null) != null) metaItems.push(<span className="hold-pill" key="open">Open cases <strong>{String(num(k.open_cases, 0))}</strong></span>);
  if (num(k.active_alerts, null) != null) metaItems.push(<span className="hold-pill" key="alerts">Active alerts <strong>{String(num(k.active_alerts, 0))}</strong></span>);
  let body;
  if (!casesOk && !cases.length) {
    body = <p className="intel-empty"><Icon name="clock" /><span>{initialLoaded ? 'Active holds are unavailable until the case list loads.' : 'Loading active holds…'}</span></p>;
  } else {
    body = (
      <>
        <div className="holds-summary">
          <span className={'holds-big' + (count > 0 ? ' has-holds' : '')}>{String(count)}</span>
          <span className="holds-text">
            <strong>{count === 1 ? 'hold open' : 'holds open'}</strong>
            {held.length ? ' · ' + inrCompact(heldValue) + ' held' : ''}
            {count > 0 && !held.length ? ' in the summary; none in the loaded list window' : ''}
          </span>
        </div>
        {held.length ? (
          <div className="hold-rows">
            {held.map((c) => {
              const hd = holdDeadline(c, policy);
              const payee = c.payee_name || c.payee_vpa || 'Unknown payee';
              const subParts = [c.user_name, typologyRowLabel(c.typology, playbooks)].filter(Boolean);
              return (
                <div className="hold-row" key={c.case_id}>
                  <div className="hold-who">
                    <span className="hold-payee" title={payee}>{payee}</span>
                    <span className="hold-sub" title={subParts.join(' · ')}>{subParts.join(' · ') || 'Held case'}</span>
                  </div>
                  <HoldCd hold={hd} />
                  <span className="hold-amt">{inr(c.amount)}</span>
                  <button type="button" className="btn btn-outline btn-sm" data-open-case={c.case_id} data-testid="hold-open-case" aria-label={'Open case for ' + payee} onClick={() => onOpen(c.case_id)}>Open case</button>
                </div>
              );
            })}
          </div>
        ) : count === 0 ? (
          <div className="empty-inline">
            <Icon name="shield-check" />
            <span>{inReview.length ? 'No holds on the clock — ' + inReview.length + ' case' + (inReview.length === 1 ? ' is' : 's are') + ' still in review.' : 'No active holds — nothing is waiting on an analyst.'}</span>
          </div>
        ) : null}
        {count > 0 && held.length < count ? <p className="holds-note">Showing the {held.length} held case{held.length === 1 ? '' : 's'} loaded in the current list window; the summary reports {count} active hold{count === 1 ? '' : 's'}.</p> : null}
        {held.length ? <p className="holds-note">Releasing a hold asks for confirmation; cancelling a hold keeps the money in the account. Both are audit-logged.</p> : null}
      </>
    );
  }
  return (
    <article className="panel intel-card intel-holds" id="active-holds" aria-labelledby="holds-title">
      <header className="intel-head">
        <div>
          <p className="eyebrow">On the clock</p>
          <h3 className="intel-title" id="holds-title">Active holds</h3>
        </div>
        <div className="holds-head-meta" id="holds-meta">{metaItems}</div>
      </header>
      <div className="intel-body" id="active-holds-body">{body}</div>
    </article>
  );
}

function PlaybookCard({ p, i }) {
  const sevRaw = String(p.severity == null ? '' : p.severity).toLowerCase();
  const sev = ['critical', 'high', 'medium', 'low'].indexOf(sevRaw) !== -1 ? sevRaw : 'neutral';
  const sevLabel = sev === 'neutral' ? (p.severity ? pretty(p.severity) : 'Unrated') : sev.charAt(0).toUpperCase() + sev.slice(1);
  const flags = (Array.isArray(p.red_flags) ? p.red_flags : []).filter(Boolean).map(String);
  const signals = (Array.isArray(p.signals) ? p.signals : []).filter(Boolean).map(String);
  return (
    <article className="pbook-card" data-severity={sev} data-playbook-id={p.id || ''} data-testid="playbook-card" style={{ animationDelay: Math.min(i * 40, 240) + 'ms' }}>
      <div className="pbook-top">
        <span className={'sev-pill is-' + sev}><Icon name={sev === 'critical' || sev === 'high' ? 'alert' : 'flag'} />{sevLabel}</span>
        <span className="pbook-index" aria-hidden="true">{String(i + 1).padStart(2, '0')}</span>
      </div>
      <h3 className="pbook-name">{p.name || pretty(p.id || 'Untitled playbook')}</h3>
      {flags.length ? (
        <div>
          <span className="pbook-flags-label">Red flags</span>
          <ul className="pbook-flags">{flags.map((f, k) => <li key={k}>{f}</li>)}</ul>
        </div>
      ) : null}
      {p.advice ? (
        <div className="pbook-advice">
          <span className="advice-label">Advice for the customer</span>
          <p>{String(p.advice)}</p>
        </div>
      ) : null}
      {signals.length ? (
        <div className="pbook-signals" aria-label="Typical signals">{signals.map((s, k) => <span className="pbook-signal" key={k}>{s}</span>)}</div>
      ) : null}
    </article>
  );
}

/* ------------------------------------------------------------------ initial store */
const INITIAL = {
  health: null, healthOk: false,
  summary: null,
  cases: [], casesOk: false, initialLoaded: false,
  lastRefresh: null, connError: null, refreshing: false,
  selectedId: null, caseData: null, detailLoading: true, detailError: null,
  filter: 'all', search: '',
  demoLoaded: false, autoSeeding: false, seeding: false, resetting: false, busyAction: null,
  playbooks: null, playbooksLoading: false, playbooksError: null, playbooksVersion: '',
  copilot: { loading: false, useCase: true, chips: DEFAULT_QUESTIONS, result: null, error: null },
  copilotInput: '',
  confirm: null, toast: null, navActive: 'workspace',
};

export default function OpsClient() {
  const [store, setStore] = useState(INITIAL);
  const storeRef = useRef(INITIAL);
  const patch = useCallback((p) => {
    const cur = storeRef.current;
    const next = typeof p === 'function' ? p(cur) : { ...cur, ...p };
    storeRef.current = next;
    setStore(next);
  }, []);

  const [liveMsg, setLiveMsg] = useState('');
  const [focusReq, setFocusReq] = useState(null);

  const autoSeedAttemptedRef = useRef(false);
  const refreshingRef = useRef(false);
  const seedingRef = useRef(false);
  const resettingRef = useRef(false);
  const autoSeedingRef = useRef(false);
  const detailSeqRef = useRef(0);
  const selectedRowSigRef = useRef(null);
  const playbooksLoadingRef = useRef(false);
  const requestedCaseRef = useRef(null);
  const requestedCaseCheckedRef = useRef(false);
  if (!requestedCaseCheckedRef.current && typeof window !== 'undefined') {
    requestedCaseCheckedRef.current = true;
    try { requestedCaseRef.current = new URLSearchParams(window.location.search).get('case'); } catch {}
  }
  const confirmResolverRef = useRef(null);
  const confirmReturnFocusRef = useRef(null);
  const dialogRef = useRef(null);
  const acceptRef = useRef(null);
  const cancelRef = useRef(null);
  const searchRef = useRef(null);
  const toastTimerRef = useRef(null);
  const liveTimerRef = useRef(null);
  const latestRef = useRef({});

  /* ------------------------------------------------------------------ helpers */
  function announce(msg) {
    clearTimeout(liveTimerRef.current);
    setLiveMsg('');
    liveTimerRef.current = setTimeout(() => setLiveMsg(msg), 40);
  }
  function showToast(message, kind) {
    clearTimeout(toastTimerRef.current);
    const isErr = kind === 'error';
    patch({ toast: { message, kind: isErr ? 'error' : 'ok', id: Date.now() + Math.random() } });
    toastTimerRef.current = setTimeout(() => { patch({ toast: null }); }, isErr ? 6500 : 4400);
  }
  function requestFocus(kind, target) { setFocusReq({ kind, target: target || null, id: Date.now() + Math.random() }); }
  function scrollToWorkspace() {
    const ws = document.getElementById('workspace');
    if (!ws) return;
    try { ws.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'start' }); } catch (e) { ws.scrollIntoView(); }
  }

  /* ------------------------------------------------------------------ playbooks */
  async function loadPlaybooks(force) {
    if (playbooksLoadingRef.current) return;
    if (storeRef.current.playbooks && !force) return;
    playbooksLoadingRef.current = true;
    patch({ playbooksLoading: true, playbooksError: null });
    try {
      const data = await api('/api/playbooks', { timeout: 15000 });
      const list = Array.isArray(data.playbooks) ? data.playbooks.filter(Boolean) : [];
      playbooksLoadingRef.current = false;
      patch({ playbooks: list, playbooksVersion: data.version ? String(data.version) : '', playbooksError: null, playbooksLoading: false });
    } catch (e) {
      playbooksLoadingRef.current = false;
      patch({ playbooksLoading: false, playbooksError: e instanceof ApiError ? e : new ApiError(e && e.message ? e.message : "The playbook library couldn't load.", 0) });
    }
  }

  /* ------------------------------------------------------------------ dialog */
  function askConfirm(opts) {
    return new Promise((resolve) => {
      const ae = document.activeElement;
      confirmReturnFocusRef.current = opts.returnFocus || (ae && ae.id ? ae.id : null);
      if (confirmResolverRef.current) { const prev = confirmResolverRef.current; confirmResolverRef.current = null; try { prev(false); } catch (e) {} }
      confirmResolverRef.current = resolve;
      patch({ confirm: { ...opts, focusCancel: !!opts.focusCancel } });
    });
  }
  function settleConfirm(value) {
    const resolve = confirmResolverRef.current;
    confirmResolverRef.current = null;
    const rf = confirmReturnFocusRef.current;
    confirmReturnFocusRef.current = null;
    patch({ confirm: null });
    document.body.classList.remove('modal-open');
    if (!value && rf) {
      setTimeout(() => {
        const n = document.getElementById(rf);
        if (n && !n.disabled) { try { n.focus({ preventScroll: true }); } catch (e) {} }
      }, 40);
    }
    if (resolve) resolve(!!value);
  }

  /* ------------------------------------------------------------------ case loading + selection */
  async function loadCase(id, opts) {
    const o = opts || {};
    const seq = ++detailSeqRef.current;
    try {
      const data = await api('/api/cases/' + encodeURIComponent(id), { timeout: 20000 });
      if (seq !== detailSeqRef.current || storeRef.current.selectedId !== id) return;
      const c = data && (data.case || data);
      if (!c || !c.case_id) throw new ApiError('The case file came back empty.', 0);
      const row = storeRef.current.cases.find((x) => x && x.case_id === id);
      selectedRowSigRef.current = row ? rowSig(row) : rowSigFromCase(c);
      patch({ caseData: c, detailLoading: false, detailError: null });
    } catch (e) {
      if (seq !== detailSeqRef.current || storeRef.current.selectedId !== id) return;
      const cur = storeRef.current;
      const hadCase = !!(cur.caseData && cur.caseData.case_id === id);
      if (hadCase) {
        patch({ detailLoading: false });
        if (o.userInitiated) showToast("Couldn't refresh this case file: " + (e && e.message ? e.message : 'request failed'), 'error');
        return;
      }
      const err = e instanceof ApiError ? e : new ApiError(e && e.message ? e.message : "The case file couldn't be loaded.", 0);
      patch({ detailLoading: false, caseData: null, detailError: err });
      if (o.userInitiated) showToast("Couldn't open this case file: " + err.message, 'error');
      if (e && e.status === 404) {
        detailSeqRef.current++;
        patch({ selectedId: null, caseData: null, detailError: null, detailLoading: false });
        if (latestRef.current.refreshPortfolio) await latestRef.current.refreshPortfolio({ noAutoSeed: true });
      }
    }
  }

  async function selectCase(id, opts) {
    const o = opts || {};
    const cur = storeRef.current;
    if (!id || cur.busyAction || cur.seeding || cur.resetting || cur.confirm) return;
    if (cur.selectedId === id && cur.caseData && cur.caseData.case_id === id && !cur.detailError) { if (o.scroll) scrollToWorkspace(); return; }
    detailSeqRef.current++;
    selectedRowSigRef.current = null;
    patch({ selectedId: id, caseData: null, detailError: null, detailLoading: true });
    if (o.scroll) scrollToWorkspace();
    const row = cur.cases.find((c) => c && c.case_id === id);
    announce('Opening case file: ' + (row ? (row.payee_name || row.payee_vpa || id) : id));
    await loadCase(id, { silent: false, userInitiated: true });
    if (o.focusDetail) requestFocus('payee');
  }

  async function syncSelection() {
    const cur = storeRef.current;
    if (cur.confirm || cur.busyAction) return;
    const list = cur.cases;
    const has = (id) => list.some((c) => c && c.case_id === id);
    const requested = requestedCaseRef.current;
    if (requested && has(requested)) {
      requestedCaseRef.current = null;
      detailSeqRef.current++;
      selectedRowSigRef.current = null;
      patch({ selectedId: requested, caseData: null, detailError: null, detailLoading: true });
      await loadCase(requested, { silent: false });
      return;
    }
    if (cur.selectedId && has(cur.selectedId)) {
      const row = list.find((c) => c && c.case_id === cur.selectedId);
      const sig = rowSig(row);
      const hadCase = !!(cur.caseData && cur.caseData.case_id === cur.selectedId);
      if (!hadCase || selectedRowSigRef.current !== sig) {
        if (!hadCase) { detailSeqRef.current++; patch({ detailLoading: true, detailError: null, caseData: null }); }
        await loadCase(cur.selectedId, { silent: hadCase });
      }
      return;
    }
    const first = list.length ? (list[0] && list[0].case_id) : null;
    if (first) {
      detailSeqRef.current++;
      selectedRowSigRef.current = null;
      patch({ selectedId: first, caseData: null, detailError: null, detailLoading: true });
      await loadCase(first, { silent: false });
    } else {
      detailSeqRef.current++;
      selectedRowSigRef.current = null;
      patch({ selectedId: null, caseData: null, detailError: null, detailLoading: false });
    }
  }

  /* ------------------------------------------------------------------ portfolio refresh */
  async function refreshPortfolio(opts) {
    const o = opts || {};
    if (refreshingRef.current) return false;
    const cur0 = storeRef.current;
    if (o.poll && (cur0.confirm || cur0.busyAction || cur0.seeding || cur0.resetting)) return false;
    refreshingRef.current = true;
    patch({ refreshing: true });
    let autoSeed = false;
    let err = null;
    try {
      const results = await Promise.allSettled([
        api('/api/health', { timeout: 12000 }),
        api('/api/ops/summary', { timeout: 15000 }),
        api('/api/cases?limit=50&status=all', { timeout: 20000 }),
      ]);
      const h = results[0], s = results[1], c = results[2];
      const u = {};
      if (h.status === 'fulfilled') { u.health = h.value || {}; u.healthOk = true; } else { u.healthOk = false; }
      if (s.status === 'fulfilled') { u.summary = s.value || {}; }
      else { err = err || (s.reason instanceof ApiError ? s.reason : new ApiError("The portfolio summary didn't refresh.", 0)); }
      if (c.status === 'fulfilled') {
        const data = c.value || {};
        const list = Array.isArray(data.cases) ? data.cases.filter(Boolean) : [];
        u.cases = list;
        u.casesOk = true;
        u.initialLoaded = true;
        u.lastRefresh = new Date();
        const total = num(data.total, list.length) || list.length;
        if (total === 0 && list.length === 0 && !autoSeedAttemptedRef.current && !o.noAutoSeed) {
          autoSeedAttemptedRef.current = true;
          autoSeedingRef.current = true;
          autoSeed = true;
          u.autoSeeding = true;
        } else {
          autoSeedingRef.current = false;
          u.autoSeeding = false;
        }
      } else {
        autoSeedingRef.current = false;
        u.casesOk = false;
        u.initialLoaded = true;
        u.autoSeeding = false;
        err = err || (c.reason instanceof ApiError ? c.reason : new ApiError("The case list didn't refresh.", 0));
        if (!storeRef.current.caseData) { u.detailLoading = false; u.detailError = err; }
      }
      u.connError = err ? { message: err.message || 'A live refresh failed.', status: err.status || 0 } : null;
      patch(u);
      if (!autoSeed && u.casesOk) await syncSelection();
    } catch (e) {
      const ae = e instanceof ApiError ? e : new ApiError(e && e.message ? e.message : 'A live refresh failed.', 0);
      autoSeedingRef.current = false;
      const u = { connError: { message: ae.message, status: ae.status || 0 }, initialLoaded: true, autoSeeding: false };
      if (!storeRef.current.caseData) { u.detailLoading = false; u.detailError = ae; }
      patch(u);
    } finally {
      refreshingRef.current = false;
      patch({ refreshing: false });
    }
    if (autoSeed) await seedPortfolio({ auto: true });
    return !storeRef.current.connError;
  }

  async function retryPortfolio() {
    if (refreshingRef.current) return;
    await refreshPortfolio({ manual: true });
    if (!storeRef.current.playbooks || storeRef.current.playbooksError) loadPlaybooks(true);
  }
  function retryDetail() {
    const cur = storeRef.current;
    if (cur.selectedId) {
      detailSeqRef.current++;
      selectedRowSigRef.current = null;
      patch({ detailLoading: true, detailError: null, caseData: null });
      loadCase(cur.selectedId, { silent: false, userInitiated: true });
    } else refreshPortfolio({});
  }

  /* ------------------------------------------------------------------ seed + reset */
  async function seedPortfolio(opts) {
    const o = opts || {};
    const auto = !!o.auto;
    if (seedingRef.current || resettingRef.current || storeRef.current.busyAction) return;
    seedingRef.current = true;
    autoSeedingRef.current = auto;
    patch({ seeding: true, autoSeeding: auto });
    try {
      await api('/api/demo/seed', { method: 'POST', body: {}, timeout: 60000 });
      detailSeqRef.current++;
      selectedRowSigRef.current = null;
      patch({ demoLoaded: true, selectedId: null, caseData: null, detailError: null, detailLoading: true, filter: 'all', search: '' });
      await refreshPortfolio({ noAutoSeed: true });
      showToast(auto ? 'Demo portfolio loaded — six scripted cases are on the desk.' : 'Demo portfolio seeded — six scripted cases are on the desk.', 'ok');
      announce('Demo portfolio loaded. ' + storeRef.current.cases.length + ' cases on the desk.');
    } catch (e) {
      seedingRef.current = false;
      autoSeedingRef.current = false;
      patch({ seeding: false, autoSeeding: false });
      showToast((auto ? "Couldn't auto-load the demo portfolio — " : "Couldn't seed the demo portfolio — ") + (e && e.message ? e.message : 'the request failed.'), 'error');
      if (auto) await refreshPortfolio({ noAutoSeed: true });
    } finally {
      seedingRef.current = false;
      autoSeedingRef.current = false;
      patch({ seeding: false, autoSeeding: false });
    }
  }

  async function resetPortfolio() {
    const cur = storeRef.current;
    if (cur.busyAction || seedingRef.current || resettingRef.current) return;
    const ok = await askConfirm({
      eyebrow: 'Reset demo',
      title: 'Clear the desk and start fresh?',
      body: 'This removes all demo cases, trusted-contact alerts, AI briefs and the audit chain for this session. The empty desk will wait for you to seed a new portfolio.',
      caseLine: cur.cases.length ? { left: cur.cases.length + (cur.cases.length === 1 ? ' case' : ' cases') + ' in the current demo portfolio', right: 'will be cleared' } : null,
      fine: 'This resets the demo only. The playbook library remains available, and auto-seed will not run again this session.',
      confirmLabel: 'Reset demo', cancelLabel: 'Keep cases', tone: 'danger', icon: 'refresh', focusCancel: true, returnFocus: 'reset-btn',
    });
    if (!ok) return;
    resettingRef.current = true;
    autoSeedAttemptedRef.current = true;
    patch({ resetting: true });
    try {
      await api('/api/demo/reset', { method: 'POST', body: {}, timeout: 30000 });
      detailSeqRef.current++;
      selectedRowSigRef.current = null;
      autoSeedingRef.current = false;
      patch({
        cases: [], casesOk: true, summary: null, lastRefresh: null, connError: null, demoLoaded: false, autoSeeding: false,
        selectedId: null, caseData: null, detailLoading: false, detailError: null, filter: 'all', search: '',
      });
      announce('Demo reset. The desk is clear.');
      await refreshPortfolio({ noAutoSeed: true });
      showToast("Demo reset. The desk is clear — seed a portfolio when you're ready.", 'ok');
    } catch (e) {
      showToast("Couldn't reset the demo — " + (e && e.message ? e.message : 'request failed'), 'error');
      await refreshPortfolio({ noAutoSeed: true });
    } finally {
      resettingRef.current = false;
      patch({ resetting: false });
    }
  }

  /* ------------------------------------------------------------------ actions */
  function applyCase(c) {
    if (!c || typeof c !== 'object' || !c.case_id) return;
    detailSeqRef.current++;
    selectedRowSigRef.current = null;
    patch({ caseData: c, selectedId: c.case_id, detailLoading: false, detailError: null });
  }
  function actionErrorMessage(action, e) {
    const msg = e && e.message ? e.message : 'The request failed.';
    const verb = ACTION_VERB[action] || action;
    if (e && e.status === 409) return "That action isn't available right now — " + msg + ' The case has been refreshed to its latest state.';
    if (e && e.status === 404) return 'This case could not be found — ' + msg + ' The desk has been refreshed.';
    return "Couldn't " + verb + ' — ' + msg;
  }
  async function runAction(action) {
    const cur = storeRef.current;
    const id = cur.selectedId, c = cur.caseData;
    if (!id || !c || c.case_id !== id) return;
    if (cur.busyAction || cur.seeding || cur.resetting || cur.confirm) return;
    patch({ busyAction: action });
    let ok = false, message = '';
    try {
      let res;
      if (action === 'cancel_hold' || action === 'release_hold' || action === 'report') {
        res = await api('/api/cases/' + encodeURIComponent(id) + '/resolve', { method: 'POST', body: { action, note: '', actor: 'user' }, timeout: 30000 });
        if (res && res.case) applyCase(res.case);
        message = (res && res.message) || RESOLVE_FALLBACK[action] || 'Case updated.';
      } else if (action === 'alert') {
        res = await api('/api/cases/' + encodeURIComponent(id) + '/alert', { method: 'POST', body: { channel: 'trusted_contact', message: '' }, timeout: 30000 });
        let nextCase = res && res.case ? res.case : null;
        if (nextCase) applyCase(nextCase);
        const a = (res && res.alert) || (nextCase && Array.isArray(nextCase.alerts) ? nextCase.alerts[nextCase.alerts.length - 1] : null);
        message = a && a.to ? 'Trusted-contact alert sent to ' + a.to + ' (simulated).' : 'Trusted-contact alert recorded (simulated).';
      } else if (action === 'brief') {
        res = await api('/api/cases/' + encodeURIComponent(id) + '/brief', { method: 'POST', body: {}, timeout: 60000 });
        let nextCase = res && res.case ? res.case : (res && res.brief ? { ...storeRef.current.caseData, brief: res.brief } : null);
        if (nextCase && res && res.brief && !hasBriefContent(nextCase.brief)) nextCase = { ...nextCase, brief: res.brief };
        if (nextCase) applyCase(nextCase);
        const b = (res && res.brief) || (nextCase && nextCase.brief) || {};
        const src = String(b.source == null ? '' : b.source).toLowerCase();
        message = /llm/.test(src) && src !== 'deterministic' ? 'AI brief generated with ' + (b.model || 'the configured LLM') + '.' : 'AI brief generated from the deterministic template.';
      }
      ok = true;
    } catch (e) {
      message = actionErrorMessage(action, e);
    } finally {
      patch({ busyAction: null });
    }
    if (ok) {
      showToast(message, 'ok');
      announce(message);
      await refreshPortfolio({ afterAction: true });
      if (action === 'brief') requestFocus('brief');
      else if (action === 'alert') requestFocus('btn', 'btn-alert');
      else requestFocus('payee');
    } else {
      showToast(message, 'error');
      await refreshPortfolio({ afterAction: true });
    }
  }
  function handleAction(action) {
    const cur = storeRef.current;
    if (!cur.caseData || cur.busyAction || cur.seeding || cur.resetting || cur.confirm) return;
    if (action === 'release_hold') return confirmRelease();
    if (action === 'alert') return confirmAlert();
    return runAction(action);
  }
  async function confirmRelease() {
    const c = storeRef.current.caseData;
    if (!c || storeRef.current.busyAction || storeRef.current.confirm) return;
    const payee = c.payee_name || c.payee_vpa || 'the payee';
    const ok = await askConfirm({
      eyebrow: 'Release confirmation',
      title: 'Release ' + inr(c.amount) + ' to ' + payee + '?',
      body: 'This lets the held payment through. Only release if you are confident the payment is genuine — the hold exists because the risk model flagged it for review.',
      caseLine: { left: ((c.user && c.user.name) || c.user_name || 'Payer') + ' → ' + payee, right: inr(c.amount) },
      fine: 'A release is recorded in the hash-chained audit trail and cannot be undone from this desk.',
      confirmLabel: 'Release hold', cancelLabel: 'Keep hold', tone: 'warn', icon: 'arrow-right', focusCancel: true, returnFocus: 'btn-release-hold',
    });
    if (ok) await runAction('release_hold');
  }
  async function confirmAlert() {
    const c = storeRef.current.caseData;
    if (!c || storeRef.current.busyAction || storeRef.current.confirm) return;
    const payee = c.payee_name || c.payee_vpa || 'this case';
    const prev = Array.isArray(c.alerts) ? c.alerts.length : 0;
    const ok = await askConfirm({
      eyebrow: 'Trusted-contact alert',
      title: 'Alert the trusted contact for ' + payee + '?',
      body: (prev ? 'An alert was already recorded for this case — resending is safe. ' : '') + "Kavach will record a simulated alert to the customer's trusted contact for this payment. No real SMS is sent in this demo.",
      caseLine: { left: ((c.user && c.user.name) || c.user_name || 'Customer') + ' · ' + payee, right: inr(c.amount) },
      fine: 'The alert and its message are appended to the audit trail. This is a simulation for the demo.',
      confirmLabel: prev ? 'Send another alert' : 'Send alert', cancelLabel: 'Cancel', tone: 'info', icon: 'bell', focusCancel: false, returnFocus: 'btn-alert',
    });
    if (ok) await runAction('alert');
  }

  async function openCaseFromIntel(id) {
    const cur = storeRef.current;
    if (!id || cur.busyAction || cur.seeding || cur.resetting || cur.confirm) return;
    if (cur.filter !== 'all' || cur.search) patch({ filter: 'all', search: '' });
    scrollToWorkspace();
    if (cur.selectedId === id && cur.caseData && cur.caseData.case_id === id && !cur.detailError) { requestFocus('payee'); return; }
    await selectCase(id, { scroll: false });
    requestFocus('payee');
  }

  /* ------------------------------------------------------------------ copilot */
  async function submitCopilot(raw) {
    const cur = storeRef.current;
    if (cur.copilot.loading || cur.resetting || cur.seeding) return;
    const q = String(raw != null ? raw : cur.copilotInput).trim();
    if (!q) { const i = document.getElementById('copilot-input'); if (i) i.focus(); return; }
    const c = cur.caseData && cur.selectedId && cur.caseData.case_id === cur.selectedId ? cur.caseData : null;
    const caseId = cur.copilot.useCase && c ? c.case_id : null;
    patch({ copilot: { ...storeRef.current.copilot, loading: true, error: null }, copilotInput: q });
    try {
      const res = await api('/api/copilot/ask', { method: 'POST', body: { question: q, case_id: caseId }, timeout: 45000 });
      if (!res || typeof res !== 'object') throw new ApiError('The copilot returned an empty response.', 0);
      const src = String(res.source == null ? '' : res.source).toLowerCase();
      const evidence = Array.isArray(res.evidence) ? res.evidence.filter((x) => x != null).map(String) : [];
      const suggested = Array.isArray(res.suggested_questions) ? res.suggested_questions.filter((x) => typeof x === 'string' && x.trim()).slice(0, 3) : [];
      const result = {
        question: q,
        answer: String(res.answer == null ? '' : res.answer).trim() || 'The copilot returned no answer text.',
        source: src === 'llm' ? 'llm' : 'deterministic',
        model: res.model ? String(res.model) : '',
        latency_ms: num(res.latency_ms, null),
        evidence,
        caseName: caseId ? (c.payee_name || c.payee_vpa || c.case_id) : null,
      };
      const prev = storeRef.current.copilot;
      patch({ copilot: { ...prev, loading: false, error: null, result, chips: suggested.length ? suggested : prev.chips }, copilotInput: '' });
      announce('Copilot answered. Source: ' + (result.source === 'llm' ? 'LLM' : 'deterministic') + '.');
      setTimeout(() => { const i = document.getElementById('copilot-input'); if (i) { try { i.focus({ preventScroll: true }); } catch (e) {} } }, 60);
    } catch (e) {
      const prev = storeRef.current.copilot;
      patch({ copilot: { ...prev, loading: false, error: { message: e && e.message ? e.message : 'The copilot request failed.', question: q, caseId } } });
      announce('Copilot request failed.');
    }
  }

  /* ------------------------------------------------------------------ derived render values */
  const summary = store.summary;
  const playbooks = store.playbooks;
  const policy = summary && summary.policy && typeof summary.policy === 'object' ? summary.policy : {};
  const counts = useMemo(() => filterCounts(store.cases), [store.cases]);
  const filtered = useMemo(() => filteredCases(store.cases, store.filter, store.search, playbooks), [store.cases, store.filter, store.search, playbooks]);
  const kpi = useMemo(() => kpiModel(summary), [summary]);
  const hp = healthPillModel(store);
  const connText = connBannerText(store);
  const holdCases = store.cases.filter((c) => c && c.status === 'held');
  const inReview = store.cases.filter((c) => c && c.status === 'in_review');
  const selectedHeld = store.cases.filter((c) => c && c.status === 'held');
  const cReady = !!(store.caseData && store.selectedId && store.caseData.case_id === store.selectedId);
  const copilotCase = cReady ? store.caseData : null;
  const copilotCaseName = copilotCase ? (copilotCase.payee_name || copilotCase.payee_vpa || copilotCase.case_id) : '';
  const askDisabled = store.copilot.loading || !store.copilotInput.trim();
  const busyAny = !!store.busyAction || store.seeding || store.resetting;
  const listLoading = !store.initialLoaded || (store.autoSeeding && !store.cases.length);
  const detailSkeleton = store.autoSeeding || (store.detailLoading && !store.caseData) || (!store.initialLoaded && !store.caseData && !store.detailError);
  const showDetailError = !detailSkeleton && !store.caseData && !!store.detailError;
  const showEmpty = !detailSkeleton && !store.caseData && !store.detailError;
  const caseCountText = listLoading ? '…' : (!store.cases.length ? (store.casesOk === false ? '—' : '0') : (filtered.length === store.cases.length ? store.cases.length + (store.cases.length === 1 ? ' case' : ' cases') : filtered.length + ' of ' + store.cases.length));
  const genAt = summary && summary.generated_at ? fmtClock(summary.generated_at) : '';
  const chips = (store.copilot.chips && store.copilot.chips.length ? store.copilot.chips : DEFAULT_QUESTIONS).slice(0, 3);
  const confirm = store.confirm;
  const toast = store.toast;

  /* ------------------------------------------------------------------ effects */
  useEffect(() => {
    latestRef.current = { refreshPortfolio, seedPortfolio, resetPortfolio, loadPlaybooks };
  });

  // mount: initial load, polling, listeners
  useEffect(() => {
    let pollId = null;
    const onScroll = () => {
      const ids = ['workspace', 'intelligence', 'playbooks', 'ask'];
      let active = 'workspace';
      for (const id of ids) {
        const n = document.getElementById(id);
        if (!n) continue;
        const top = n.getBoundingClientRect().top + window.scrollY - 170;
        if (top <= window.scrollY) active = id;
      }
      if (storeRef.current.navActive !== active) patch({ navActive: active });
    };
    let raf = null;
    const onScrollRaf = () => { if (raf) return; raf = window.requestAnimationFrame(() => { raf = null; onScroll(); }); };
    const poll = () => {
      if (document.hidden) return;
      const cur = storeRef.current;
      if (cur.confirm || cur.busyAction || cur.seeding || cur.resetting || refreshingRef.current) return;
      if (latestRef.current.refreshPortfolio) latestRef.current.refreshPortfolio({ poll: true });
    };
    const onVisibility = () => {
      if (document.hidden) return;
      const cur = storeRef.current;
      if (cur.confirm || cur.busyAction || cur.seeding || cur.resetting) return;
      if (latestRef.current.refreshPortfolio) latestRef.current.refreshPortfolio({ poll: true });
    };
    const onOnline = () => {
      const cur = storeRef.current;
      if (!cur.confirm && !cur.busyAction && !cur.seeding && !cur.resetting && latestRef.current.refreshPortfolio) latestRef.current.refreshPortfolio({ poll: true });
    };
    const onOffline = () => {
      if (storeRef.current.cases.length) patch({ connError: { message: 'The browser is offline.', status: 0 } });
    };
    const onKey = (ev) => {
      if (ev.key !== '/' || ev.ctrlKey || ev.metaKey || ev.altKey) return;
      const t = ev.target;
      const tag = t && t.tagName ? t.tagName.toLowerCase() : '';
      const editable = t && (t.isContentEditable || tag === 'input' || tag === 'textarea' || tag === 'select');
      if (editable || storeRef.current.confirm) return;
      if (searchRef.current) { ev.preventDefault(); try { searchRef.current.focus(); if (searchRef.current.select) searchRef.current.select(); } catch (e) {} }
    };
    if (latestRef.current.loadPlaybooks) latestRef.current.loadPlaybooks();
    if (latestRef.current.refreshPortfolio) latestRef.current.refreshPortfolio({ initial: true });
    pollId = setInterval(poll, 5000);
    window.addEventListener('scroll', onScrollRaf, { passive: true });
    window.addEventListener('resize', onScrollRaf, { passive: true });
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    document.addEventListener('visibilitychange', onVisibility);
    document.addEventListener('keydown', onKey);
    window.requestAnimationFrame(onScroll);
    return () => {
      clearInterval(pollId);
      window.removeEventListener('scroll', onScrollRaf);
      window.removeEventListener('resize', onScrollRaf);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      document.removeEventListener('visibilitychange', onVisibility);
      document.removeEventListener('keydown', onKey);
      if (raf) window.cancelAnimationFrame(raf);
    };
  }, [patch]);

  // dialog open/close + focus
  useEffect(() => {
    const dlg = dialogRef.current;
    document.body.classList.toggle('modal-open', !!confirm);
    if (!dlg) return;
    if (confirm) {
      if (!dlg.open) { try { dlg.showModal(); } catch (e) { try { dlg.setAttribute('open', ''); } catch (e2) {} } }
      const t = setTimeout(() => {
        const target = confirm.focusCancel ? cancelRef.current : acceptRef.current;
        if (target) { try { target.focus(); } catch (e) {} }
      }, 30);
      return () => clearTimeout(t);
    }
    if (dlg.open) { try { dlg.close(); } catch (e) {} }
    return undefined;
  }, [confirm]);

  // focus requests after actions
  useEffect(() => {
    if (!focusReq) return undefined;
    if (focusReq.kind === 'brief') {
      const card = document.getElementById('brief-card');
      if (card) { try { card.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'nearest' }); } catch (e) {} }
      const h = document.getElementById('brief-title');
      if (h) { h.setAttribute('tabindex', '-1'); setTimeout(() => { try { h.focus({ preventScroll: true }); } catch (e) {} }, reduceMotion() ? 0 : 260); }
    } else if (focusReq.kind === 'payee') {
      const h = document.getElementById('case-payee');
      if (h) { h.setAttribute('tabindex', '-1'); try { h.focus({ preventScroll: true }); } catch (e) {} }
    } else if (focusReq.kind === 'btn') {
      const b = document.getElementById(focusReq.target || '');
      if (b && !b.disabled) { try { b.focus({ preventScroll: true }); } catch (e) {} }
    } else if (focusReq.kind === 'search') {
      if (searchRef.current) searchRef.current.focus();
    }
    setFocusReq(null);
    return undefined;
  }, [focusReq]);

  // cleanup timers on unmount
  useEffect(() => () => {
    clearTimeout(toastTimerRef.current);
    clearTimeout(liveTimerRef.current);
    document.body.classList.remove('modal-open');
  }, []);

  /* ------------------------------------------------------------------ event handlers */
  function onListKeyDown(e) {
    const row = e.target && e.target.closest ? e.target.closest('.case-row') : null;
    if (!row) return;
    const rows = Array.from(e.currentTarget.querySelectorAll('.case-row'));
    const idx = rows.indexOf(row);
    let next = -1;
    if (e.key === 'ArrowDown') next = Math.min(rows.length - 1, idx + 1);
    else if (e.key === 'ArrowUp') next = Math.max(0, idx - 1);
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = rows.length - 1;
    else return;
    e.preventDefault();
    if (next >= 0 && rows[next]) rows[next].focus();
  }
  function clearFilters() {
    patch({ filter: 'all', search: '' });
    requestFocus('search');
  }
  function onSearchKeyDown(e) {
    if (e.key === 'Escape' && store.search) { e.preventDefault(); patch({ search: '' }); }
  }
  function onCopilotToggle(e) {
    patch({ copilot: { ...storeRef.current.copilot, useCase: !!e.target.checked } });
  }
  function backToTop(e) {
    e.preventDefault();
    window.scrollTo({ top: 0, behavior: reduceMotion() ? 'auto' : 'smooth' });
    const brand = document.querySelector('.brand');
    if (brand) { try { brand.focus({ preventScroll: true }); } catch (err) {} }
  }

  /* ------------------------------------------------------------------ render */
  return (
    <>
      <header className="topbar" role="banner">
        <div className="topbar-inner">
          <div className="topbar-row">
            <Link className="brand" href="/" aria-label="Kavach Trust Operations Center — operations desk home">
              <span className="brand-mark" aria-hidden="true"><Icon name="shield-check" /></span>
              <span className="brand-text">
                <span className="brand-kicker">Kavach <span className="brand-sep" aria-hidden="true">·</span> Pre-payment trust layer</span>
                <span className="brand-title">Trust Operations Center</span>
              </span>
            </Link>
            <div className="topbar-right">
              <div className="topbar-status">
                <span className={hp.cls} id="health-pill" role="status" aria-live="polite" title={hp.title}>
                  <span className="health-dot" aria-hidden="true" />
                  <span className="health-text" id="health-text">{hp.text}</span>
                  <span className="health-model" id="health-model" title={hp.title} hidden={!hp.model}>{hp.model}</span>
                </span>
                <span className={'refresh-meta' + (store.connError || (!store.lastRefresh && store.initialLoaded) ? ' is-stale' : '')} id="refresh-meta">
                  <span className="refresh-label">Last refresh</span>
                  <time id="last-refreshed" dateTime={store.lastRefresh instanceof Date && isFinite(store.lastRefresh.getTime()) ? store.lastRefresh.toISOString() : ''} title={store.lastRefresh instanceof Date ? 'Last successful refresh: ' + fmtDateTime(store.lastRefresh.toISOString()) : 'No successful refresh yet'}>
                    {store.lastRefresh instanceof Date && isFinite(store.lastRefresh.getTime()) ? fmtClockSec(store.lastRefresh) : '—'}
                  </time>
                </span>
                <span className="demo-badge" id="demo-badge" data-testid="demo-badge" hidden={!store.demoLoaded}>
                  <Icon name="check" /><span>Demo portfolio loaded</span>
                </span>
              </div>
              <div className="topbar-actions">
                <Link className="btn btn-ghost" href="/customer" id="customer-demo-link" title="Open the customer-facing Kavach demo">
                  <span>Customer demo</span><Icon name="arrow-up-right" />
                </Link>
                <button className={'btn btn-ghost' + (store.resetting ? ' is-busy' : '')} id="reset-btn" data-testid="reset-btn" type="button" title="Clear the demo portfolio, audit chain and briefs" disabled={busyAny} aria-busy={store.resetting ? 'true' : 'false'} onClick={() => resetPortfolio()}>
                  <Icon name="refresh" /><span>Reset</span>
                </button>
                <button className={'btn btn-gold' + (store.seeding ? ' is-busy' : '')} id="seed-btn" data-testid="seed-btn" type="button" title="Run the deterministic six-case demo portfolio" disabled={busyAny} aria-busy={store.seeding ? 'true' : 'false'} onClick={() => seedPortfolio({ auto: false })}>
                  <Icon name="spark" /><span>Seed demo portfolio</span>
                </button>
              </div>
            </div>
          </div>
          <div className="topbar-nav-row">
            <nav className="topnav" aria-label="Operations sections">
              {[
                ['workspace', 'Case desk'], ['intelligence', 'Intelligence'], ['playbooks', 'Playbooks'], ['ask', 'Ask Kavach AI'],
              ].map(([id, label]) => (
                <a key={id} className={'topnav-link' + (store.navActive === id ? ' is-active' : '')} href={'#' + id} data-nav={id} aria-current={store.navActive === id ? 'true' : undefined} onClick={() => patch({ navActive: id })}>{label}</a>
              ))}
            </nav>
            <p className="topbar-note"><Icon name="lock" /><span>Demo environment · synthetic portfolio · no real money moves</span></p>
          </div>
        </div>
      </header>

      <div className="v3-cases-bar">
        <header className="v3-header" style={{ marginBottom: 0 }}>
          <div className="v3-header-main">
            <p className="eyebrow">Operations · Case Desk</p>
            <h1>Investigate &amp; resolve <em>flagged transfers</em></h1>
            <p>Review risk signals, multi-agent findings, active hold timers, and AI-drafted analyst briefs.</p>
          </div>
          <div className="v3-header-actions">
            <button
              className="v3-btn v3-btn-outline v3-btn-sm"
              type="button"
              disabled={busyAny}
              onClick={() => resetPortfolio()}
            >
              <Icon name="refresh" /> Clear session
            </button>
            <button
              className="v3-btn v3-btn-primary v3-btn-sm"
              type="button"
              disabled={busyAny}
              onClick={() => seedPortfolio({ auto: false })}
            >
              <Icon name="spark" /> {store.seeding ? 'Loading…' : 'Load sample portfolio'}
            </button>
          </div>
        </header>
      </div>

      <main className="page" id="main">
        <div className="conn-banner" id="connection-banner" role="alert" hidden={!store.connError}>
          <Icon name="alert" className="conn-icon" />
          <p className="conn-text" id="connection-text">{connText}</p>
          <button className={'btn btn-banner' + (store.refreshing ? ' is-busy' : '')} id="retry-btn" data-testid="retry-btn" type="button" disabled={store.refreshing} onClick={() => retryPortfolio()}>
            <Icon name="refresh" /><span>Retry connection</span>
          </button>
        </div>

        {/* ---------------- portfolio pulse ---------------- */}
        <section className="pulse" id="pulse" aria-labelledby="pulse-title">
          <div className="section-head">
            <div className="section-head-main">
              <div className="section-head-title">
                <h2 className="section-title" id="pulse-title">Portfolio pulse</h2>
                <span className="stamp">Demo portfolio</span>
              </div>
              <p className="section-note">A live read of this session's synthetic cases — not field accuracy or production volume.</p>
            </div>
            <p className="section-meta" id="pulse-meta">{summary ? (genAt ? 'Summary generated ' + genAt : 'Live read') : (!store.initialLoaded ? 'Loading portfolio…' : (store.connError ? 'Summary unavailable — see connection notice.' : 'Summary unavailable.'))}</p>
          </div>
          <div className="kpi-band" id="kpis" aria-label="Portfolio key performance indicators">
            {KPI_DEFS.map((d) => {
              const val = kpi.values[d.key];
              const extra = d.key === 'value_protected' ? ' ' + d.cls : d.key === 'active_holds' && kpi.holdsWarn ? ' is-warn' : '';
              return (
                <article className="kpi" data-testid={'kpi-' + d.key} data-kpi={d.key} data-empty={val === '—' ? 'true' : 'false'} key={d.key}>
                  <div className="kpi-top"><span className="kpi-label">{d.label}</span><span className="kpi-index" aria-hidden="true">{d.idx}</span></div>
                  <div className={'kpi-value' + extra} id={'kpi-' + d.key} title={kpi.titles[d.key] || ''}>{val}</div>
                  <p className="kpi-cap" id={d.key === 'active_holds' ? 'kpi-active-holds-cap' : undefined}>{d.key === 'active_holds' ? kpi.cap : d.cap}</p>
                </article>
              );
            })}
          </div>
          <div className="trust-path" role="group" aria-label="How Kavach works">
            <div className="trust-path-head">
              <p className="eyebrow is-gold">How it works</p>
              <p className="trust-path-sub">Four layers, one decision record</p>
            </div>
            <ol className="trust-steps">
              {[
                ['Risk graph', 'Explainable risk score + beneficiary graph'],
                ['Adaptive check', 'The planner asks the question that moves the decision'],
                ['Trust Council', 'Six specialists build a traceable investigation file'],
                ['Policy & audit', 'Deterministic call, hash-chained evidence trail'],
              ].map(([t, s], i) => (
                <li className="trust-step" key={t}>
                  <span className="trust-n" aria-hidden="true">{i + 1}</span>
                  <div className="trust-step-txt"><strong>{t}</strong><span>{s}</span></div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* ---------------- case desk ---------------- */}
        <section className="workspace" id="workspace" aria-label="Case desk">
          <aside className="panel pipeline" aria-labelledby="pipeline-title">
            <header className="pipeline-head">
              <div className="pipeline-title-row">
                <div>
                  <p className="eyebrow">The desk</p>
                  <h2 className="panel-title" id="pipeline-title">Case pipeline</h2>
                </div>
                <span className="count-badge" id="case-count" aria-live="off" aria-label={listLoading ? 'Loading cases' : (store.cases.length ? (filtered.length === store.cases.length ? store.cases.length + ' cases' : filtered.length + ' of ' + store.cases.length + ' cases shown') : 'No cases')}>{caseCountText}</span>
              </div>
              <p className="pipeline-sub">Newest first. Select a case to open its file.</p>
              <div className="search-wrap">
                <Icon name="search" className="search-icon" />
                <label className="sr-only" htmlFor="case-search">Search cases by payee, VPA, typology, user or case ID</label>
                <input className="search-input" id="case-search" ref={searchRef} type="search" placeholder="Search payee, VPA, typology…" autoComplete="off" spellCheck="false" aria-keyshortcuts="/" value={store.search} onChange={(e) => patch({ search: e.target.value })} onKeyDown={onSearchKeyDown} />
                <kbd className="search-kbd" aria-hidden="true">/</kbd>
              </div>
              <div className="filter-chips" id="case-filters" role="group" aria-label="Filter cases by status">
                {FILTERS.map((f) => {
                  const n = counts[f.key];
                  const hidden = f.key === 'cancelled' && n === 0;
                  const active = store.filter === f.key;
                  return (
                    <button key={f.key} type="button" className={'filter-chip' + (active ? ' is-active' : '')} data-filter={f.key} aria-pressed={active ? 'true' : 'false'} hidden={hidden} onClick={() => { if (store.filter !== f.key) patch({ filter: f.key }); }}>
                      {f.label} <span className="chip-count" data-count={f.key}>{String(n == null ? '–' : n)}</span>
                    </button>
                  );
                })}
              </div>
            </header>
            <div className="case-list" id="case-list" aria-busy={listLoading ? 'true' : 'false'} aria-label="Cases" onKeyDown={onListKeyDown}>
              {listLoading ? (
                <>
                  {store.autoSeeding ? <div className="list-loading"><span className="spinner" aria-hidden="true" /><span>Loading the demo portfolio…</span></div> : null}
                  <div className="skel-case" aria-hidden="true"><span className="skel skel-rail" /><div className="skel-case-body"><span className="skel skel-line w60" /><span className="skel skel-line w40" /><span className="skel skel-line w80" /></div></div>
                  <div className="skel-case" aria-hidden="true"><span className="skel skel-rail" /><div className="skel-case-body"><span className="skel skel-line w70" /><span className="skel skel-line w50" /><span className="skel skel-line w65" /></div></div>
                  <div className="skel-case" aria-hidden="true"><span className="skel skel-rail" /><div className="skel-case-body"><span className="skel skel-line w55" /><span className="skel skel-line w35" /><span className="skel skel-line w75" /></div></div>
                </>
              ) : !store.cases.length ? (
                store.casesOk === false ? (
                  <div className="list-error" role="alert">
                    <span className="list-error-mark" aria-hidden="true"><Icon name="alert" /></span>
                    <h3>Couldn't load the case pipeline.</h3>
                    <p>{store.connError && store.connError.message ? store.connError.message : "The Kavach API didn't answer. Check the connection and retry."}</p>
                    <button type="button" className="btn btn-outline btn-sm" id="pipeline-retry" data-testid="pipeline-retry" onClick={() => retryPortfolio()}><Icon name="refresh" />Retry</button>
                  </div>
                ) : (
                  <div className="list-empty" id="pipeline-empty">
                    <span className="list-empty-mark" aria-hidden="true"><Icon name="shield-check" /></span>
                    <h3>The desk is clear.</h3>
                    <p>No payments have been screened in this session. Seed the six-case demo portfolio to walk the full trust flow.</p>
                    <button type="button" className="btn btn-gold btn-sm" id="seed-btn-empty" data-testid="seed-btn-empty" onClick={() => seedPortfolio({ auto: false })}><Icon name="spark" />Seed demo portfolio</button>
                  </div>
                )
              ) : !filtered.length ? (
                <div className="list-empty" id="pipeline-nomatch">
                  <span className="list-empty-mark" aria-hidden="true"><Icon name="search" /></span>
                  <h3>No cases match.</h3>
                  <p>Try a different payee, VPA or typology — or clear the search and filters.</p>
                  <button type="button" className="btn btn-outline btn-sm" id="clear-filters-btn" data-testid="clear-filters-btn" onClick={clearFilters}><Icon name="x" />Clear search &amp; filters</button>
                </div>
              ) : filtered.map((c) => {
                const st = c.status || 'unknown';
                const si = (STATUS[st] && STATUS[st]) || { label: pretty(st), cls: 'cancelled' };
                const score = num(c.risk_score, null);
                const band = c.band || (score != null ? bandOf(score) : 'medium');
                const typo = typologyRowLabel(c.typology, playbooks);
                const payee = c.payee_name || c.payee_vpa || 'Unknown payee';
                const selected = c.case_id === store.selectedId;
                const age = relAge(c.created_at);
                const label = payee + ' — ' + inr(c.amount) + ', risk ' + (score != null ? pct(score) : 'unknown') + ', ' + si.label + ', ' + typo + ', ' + age + '. ' + (selected ? 'Currently open. ' : '') + 'Open case file.';
                return (
                  <button type="button" key={c.case_id} className={'case-row' + (selected ? ' is-selected' : '')} data-case-id={c.case_id || ''} data-status={st} data-band={band} data-testid="case-row" aria-label={label} aria-current={selected ? 'true' : undefined} title={c.headline || payee} onClick={() => selectCase(c.case_id, { userInitiated: true })}>
                    <span className="row-rail" aria-hidden="true" />
                    <span className="row-main">
                      <span className="row-top">
                        <span className="row-payee">{payee}</span>
                        <span className="row-amount">{inr(c.amount)}</span>
                      </span>
                      <span className="row-mid">
                        <span className="row-typo" title={typo}>{typo}</span>
                        <span className="row-risk" title="Risk score"><span className="risk-dot" aria-hidden="true" />{score != null ? pct(score) + ' risk' : 'risk —'}</span>
                      </span>
                      <span className="row-bot">
                        <span className="row-user" title={c.user_name || ''}>{c.user_name || 'Unknown payer'}</span>
                        <span className="row-dot-sep" aria-hidden="true" />
                        <Age iso={c.created_at} />
                        <span className={'status-badge status-' + si.cls} data-status={st}><span className="badge-dot" aria-hidden="true" />{si.label}</span>
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
            <footer className="pipeline-foot">
              <span className="pipeline-foot-item"><span className="legend-swatch legend-held" aria-hidden="true" />Held / in review</span>
              <span className="pipeline-foot-item"><span className="legend-swatch legend-blocked" aria-hidden="true" />Blocked / reported</span>
              <span className="pipeline-foot-item"><span className="legend-swatch legend-released" aria-hidden="true" />Released</span>
            </footer>
          </aside>

          <div className="case-column" id="case-column">
            <div className="case-detail" id="case-detail" role="region" aria-label="Selected case file" tabIndex={-1} aria-busy={detailSkeleton ? 'true' : 'false'} data-case-id={store.caseData && store.caseData.case_id ? store.caseData.case_id : ''}>
              {detailSkeleton ? (
                <div className="detail-skeleton">
                  <div className="list-loading" style={{ padding: '0 2px 2px' }}><span className="spinner" aria-hidden="true" /><span>{store.autoSeeding ? 'Loading the demo portfolio…' : 'Opening case file…'}</span></div>
                  <div className="skel skel-hero" aria-hidden="true" />
                  <div className="skel-row" aria-hidden="true"><div className="skel skel-card" /><div className="skel skel-card" /></div>
                  <div className="skel skel-card skel-tall" aria-hidden="true" />
                </div>
              ) : showDetailError ? (
                <div className="empty-desk panel is-error" id="detail-error">
                  <span className="empty-mark" aria-hidden="true"><Icon name="alert" /></span>
                  <p className="eyebrow">{store.connError ? 'Connection trouble' : 'Case file unavailable'}</p>
                  <h3>{store.selectedId ? "We couldn't open this case file." : "We can't open the case desk."}</h3>
                  <p>{store.selectedId ? 'The case may be temporarily unavailable. ' + (store.detailError && store.detailError.message ? store.detailError.message : 'The API did not answer.') + ' Your selection is kept — retry to load it again.' : "Couldn't reach the Kavach API to load the portfolio. Check that the server is running on this origin, then retry."}</p>
                  <div className="empty-actions">
                    <button type="button" className="btn btn-ink" id="detail-retry-btn" data-testid="detail-retry-btn" onClick={() => retryDetail()}><Icon name="refresh" />Retry</button>
                  </div>
                  <p className="empty-fine">No placeholder data is shown — the desk only displays live case records.</p>
                </div>
              ) : showEmpty ? (
                <div className="empty-desk panel" id="empty-desk">
                  <span className="empty-mark" aria-hidden="true"><Icon name="shield-check" /></span>
                  <p className="eyebrow">The desk is clear</p>
                  <h3>No case files open.</h3>
                  <p>Seed the six-case demo portfolio to see the full trust flow — risk graph, adaptive check, Trust Council trace, policy decision and the audit trail. Every case is scored by the real pipeline.</p>
                  <div className="empty-actions">
                    <button type="button" className="btn btn-gold" id="empty-seed-btn" data-testid="empty-seed-btn" onClick={() => seedPortfolio({ auto: false })}><Icon name="spark" />Seed demo portfolio</button>
                    <Link className="btn btn-outline" href="/customer">Run a payment in the customer demo<Icon name="arrow-up-right" /></Link>
                  </div>
                  <p className="empty-fine">Synthetic payments only · alerts are simulated · no real money moves</p>
                </div>
              ) : (
                <CaseFile c={store.caseData} playbooks={playbooks || []} policy={policy} busyAction={store.busyAction} onAction={handleAction} />
              )}
            </div>
          </div>
        </section>

        {/* ---------------- intelligence ---------------- */}
        <section className="intel" id="intelligence" aria-labelledby="intel-title">
          <div className="section-head">
            <div className="section-head-main">
              <p className="eyebrow">Portfolio intelligence</p>
              <div className="section-head-title">
                <h2 className="section-title" id="intel-title">What the portfolio is telling you</h2>
                <span className="stamp">Demo portfolio</span>
              </div>
              <p className="section-note">Typology mix, screening funnel, lifecycle outcomes and the holds still on the clock — computed from this session's cases.</p>
            </div>
            <p className="section-meta" id="intel-meta">{summary && genAt ? 'Generated ' + genAt : (!store.initialLoaded ? 'Loading…' : '')}</p>
          </div>
          <div className="intel-grid">
            <article className="panel intel-card intel-typo" aria-labelledby="typo-title">
              <header className="intel-head">
                <div><p className="eyebrow">Typology mix</p><h3 className="intel-title" id="typo-title">Scam patterns detected</h3></div>
                <span className="intel-meta" id="typo-meta">{summary && Array.isArray(summary.typologies) ? summary.typologies.filter((t) => t && num(t.count, 0) > 0).reduce((a, t) => a + (num(t.count, 0) || 0), 0) + ' flagged' : '—'}</span>
              </header>
              <div className="intel-body" id="typology-bars" aria-live="off"><Typologies summary={summary} playbooks={playbooks} /></div>
            </article>
            <article className="panel intel-card intel-funnel" aria-labelledby="funnel-title">
              <header className="intel-head">
                <div><p className="eyebrow">Screening funnel</p><h3 className="intel-title" id="funnel-title">Screened → outcomes</h3></div>
              </header>
              <div className="intel-body" id="funnel-bars"><Funnel summary={summary} /></div>
            </article>
            <article className="panel intel-card intel-outcomes" aria-labelledby="outcomes-title">
              <header className="intel-head">
                <div><p className="eyebrow">Lifecycle outcomes</p><h3 className="intel-title" id="outcomes-title">Where cases landed</h3></div>
                <span className="intel-meta" id="outcomes-meta">{summary && Array.isArray(summary.outcomes) ? summary.outcomes.reduce((a, o) => a + (num(o.count, 0) || 0), 0) + ' cases' : '—'}</span>
              </header>
              <div className="intel-body" id="outcome-bars"><Outcomes summary={summary} /></div>
            </article>
            <ActiveHolds summary={summary} cases={store.cases} casesOk={store.casesOk} initialLoaded={store.initialLoaded} policy={policy} playbooks={playbooks} onOpen={openCaseFromIntel} />
          </div>
        </section>

        {/* ---------------- playbooks ---------------- */}
        <section className="playbooks" id="playbooks" aria-labelledby="playbooks-title">
          <div className="section-head">
            <div className="section-head-main">
              <p className="eyebrow">Playbook library</p>
              <div className="section-head-title"><h2 className="section-title" id="playbooks-title">The scam patterns, on the record</h2></div>
              <p className="section-note">Every case is matched against this library. Red flags raise risk; the advice is what the customer is told in plain language.</p>
            </div>
            <p className="section-meta" id="playbooks-meta">{store.playbooksLoading ? 'Loading library…' : store.playbooksError ? 'Unavailable' : (Array.isArray(playbooks) ? playbooks.length + (playbooks.length === 1 ? ' playbook' : ' playbooks') + (store.playbooksVersion ? ' · v' + store.playbooksVersion : '') : '—')}</p>
          </div>
          <div className="playbook-grid" id="playbook-grid" aria-live="polite" aria-busy={store.playbooksLoading ? 'true' : 'false'}>
            {store.playbooksLoading ? (
              <><div className="skel skel-pbook" aria-hidden="true" /><div className="skel skel-pbook" aria-hidden="true" /><div className="skel skel-pbook" aria-hidden="true" /></>
            ) : store.playbooksError ? (
              <div className="play-error" role="alert">
                <Icon name="alert" />
                <span>Couldn't load the playbook library — {(store.playbooksError && store.playbooksError.message) || "the API didn't answer."}</span>
                <button type="button" className="btn btn-outline btn-sm" id="playbooks-retry" data-testid="playbooks-retry" onClick={() => loadPlaybooks(true)}><Icon name="refresh" />Retry library</button>
              </div>
            ) : !Array.isArray(playbooks) || !playbooks.length ? (
              <div className="play-empty"><Icon name="flag" /><span>No playbooks are available from the server right now.</span></div>
            ) : (
              playbooks.map((p, i) => <PlaybookCard p={p} i={i} key={p.id || i} />)
            )}
          </div>
        </section>

        {/* ---------------- ask kavach AI ---------------- */}
        <section className="ask" id="ask" aria-labelledby="ask-title">
          <div className="ask-intro">
            <p className="eyebrow is-gold">Analyst copilot</p>
            <h2 className="ask-title" id="ask-title">Ask Kavach AI</h2>
            <p className="ask-lede">Interrogate the live portfolio in plain language. Answers are grounded in a compact facts snapshot — and every answer says whether an LLM or the deterministic template wrote it.</p>
            <ul className="ask-facts">
              <li><Icon name="graph" /><span><strong>Portfolio facts only.</strong> No outside data, no invented cases.</span></li>
              <li><Icon name="doc" /><span><strong>Optional case context.</strong> Switch on the selected case for a case-specific read.</span></li>
              <li><Icon name="scale" /><span><strong>Advice, not authority.</strong> The copilot never changes a decision or a case status.</span></li>
            </ul>
          </div>
          <div className="ask-console">
            <form className="ask-form" id="copilot-form" noValidate onSubmit={(e) => { e.preventDefault(); submitCopilot(); }}>
              <label className="sr-only" htmlFor="copilot-input">Ask a question about the demo portfolio</label>
              <div className="ask-input-row">
                <input className="ask-input" id="copilot-input" data-testid="copilot-input" type="text" placeholder="e.g. What is our biggest exposure right now?" autoComplete="off" maxLength={400} aria-describedby="copilot-hint" value={store.copilotInput} onChange={(e) => patch({ copilotInput: e.target.value })} disabled={store.copilot.loading} />
                <button className={'btn btn-gold ask-submit' + (store.copilot.loading ? ' is-busy' : '')} id="copilot-ask" data-testid="copilot-ask" type="submit" disabled={askDisabled || store.copilot.loading}>
                  <Icon name="spark" /><span>Ask Kavach</span>
                </button>
              </div>
              <p className="ask-hint" id="copilot-hint">Press Enter to ask. Suggested questions:</p>
              <div className="ask-chips" id="copilot-chips" role="group" aria-label="Suggested questions">
                {chips.map((q, qi) => (
                  <button key={q + '-' + qi} type="button" className="ask-chip" data-question={q} data-testid="copilot-chip" disabled={store.copilot.loading} onClick={() => submitCopilot(q)}>{q}</button>
                ))}
              </div>
              <div className="ask-options">
                <label className="toggle" htmlFor="copilot-case-toggle">
                  <input type="checkbox" id="copilot-case-toggle" data-testid="copilot-case-toggle" checked={!!(store.copilot.useCase && copilotCase)} disabled={!copilotCase || store.copilot.loading} onChange={onCopilotToggle} />
                  <span className="toggle-track" aria-hidden="true"><span className="toggle-knob" /></span>
                  <span className="toggle-text">Use selected case as context <em id="copilot-case-label">{!copilotCase ? 'no case selected' : (store.copilot.useCase ? copilotCaseName : 'portfolio only')}</em></span>
                </label>
                <span className="ask-options-note" id="copilot-context-note">{!copilotCase ? 'Portfolio summary only until a case is selected.' : (store.copilot.useCase ? "Answers will include this case's facts alongside the portfolio." : 'Answers will use the portfolio summary only.')}</span>
              </div>
            </form>
            <div className="ask-result" id="copilot-result" aria-live="polite" aria-atomic="false">
              {store.copilot.loading ? (
                <div className="ask-loading" role="status"><span className="spinner" aria-hidden="true" /><span>Reading the live facts snapshot…</span></div>
              ) : store.copilot.error ? (
                <div className="ask-error" id="copilot-error" role="alert">
                  <Icon name="alert" />
                  <div className="ask-error-body">
                    <span>Couldn't answer that question. {store.copilot.error.message || 'The copilot request failed.'} No answer is shown rather than a guess.</span>
                    <button type="button" className="btn btn-outline btn-sm" id="copilot-retry" data-testid="copilot-retry" onClick={() => submitCopilot(store.copilot.error.question)}><Icon name="refresh" />Try again</button>
                  </div>
                </div>
              ) : store.copilot.result ? (() => {
                const r = store.copilot.result;
                const isLLM = r.source === 'llm';
                const paras = splitParagraphs(r.answer);
                return (
                  <div className="ask-answer">
                    <p className="ask-q">{r.question}</p>
                    <div className="ask-answer-meta">
                      <span className={'src-badge ' + (isLLM ? 'is-llm' : 'is-det')} id="copilot-source" data-testid="copilot-source" data-source={r.source} title={isLLM ? 'Written by the configured LLM from the facts snapshot' : 'Written by the deterministic template (no LLM needed)'}>
                        <Icon name={isLLM ? 'spark' : 'shield-check'} />{isLLM ? 'LLM-assisted' : 'Deterministic'}
                      </span>
                      <span className="ask-meta-item" id="copilot-model" title={r.model ? 'Model: ' + r.model : 'Model not reported'}><Icon name="bot" />{r.model || (isLLM ? 'model not reported' : 'template')}</span>
                      <span className="ask-meta-dot" aria-hidden="true" />
                      <span className="ask-meta-item" id="copilot-latency" title="Server-side answer latency"><Icon name="clock" />{r.latency_ms != null ? fmtMs(r.latency_ms) : '—'}</span>
                      <span className="ask-meta-dot" aria-hidden="true" />
                      <span className="ask-meta-item" id="copilot-context-used" title="What the answer was grounded in"><Icon name="doc" />{r.caseName ? 'Context: ' + r.caseName : 'Context: portfolio only'}</span>
                    </div>
                    <div className="ask-text" id="copilot-answer">{(paras.length ? paras : [r.answer || 'The copilot returned no answer text.']).map((p, i) => <p key={i}>{p}</p>)}</div>
                    <div className="ask-evidence" id="copilot-evidence" data-testid="copilot-evidence">
                      <div className="ask-ev-title"><Icon name="link" />Evidence used</div>
                      {r.evidence.length ? <ul className="ask-ev-list">{r.evidence.map((e, i) => <li key={i}>{e}</li>)}</ul> : <p className="ask-placeholder-text">No evidence items were returned with this answer.</p>}
                    </div>
                    <div className="ask-foot">
                      <Icon name={isLLM ? 'spark' : 'shield-check'} />
                      <span>Grounded in a compact facts snapshot{r.caseName ? ' plus the selected case' : ''}. Answers never change a decision or case status.</span>
                    </div>
                  </div>
                );
              })() : (
                <div className="ask-placeholder" id="copilot-placeholder">
                  <span className="ask-placeholder-icon" aria-hidden="true"><Icon name="bot" /></span>
                  <div>
                    <p className="ask-placeholder-title">Ask the desk.</p>
                    <p className="ask-placeholder-text">Try one of the suggested questions, or ask about exposure, holds, outcomes or the selected case. Answers cite the evidence they used.</p>
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>
      </main>

      <div className="v3-cases-links" aria-label="Related views">
        <span>Explore more:</span>
        <Link className="v3-btn v3-btn-outline v3-btn-sm" href="/graph"><Icon name="network" /> Trust Graph</Link>
        <Link className="v3-btn v3-btn-outline v3-btn-sm" href="/analytics"><Icon name="graph" /> Analytics</Link>
        <Link className="v3-btn v3-btn-outline v3-btn-sm" href="/playbooks"><Icon name="flag" /> Playbooks</Link>
        <Link className="v3-btn v3-btn-outline v3-btn-sm" href="/copilot"><Icon name="bot" /> Ask Kavach AI</Link>
      </div>

      <footer className="foot" role="contentinfo">
        <div className="foot-inner">
          <div className="foot-brand">
            <span className="foot-mark" aria-hidden="true"><Icon name="shield-check" /></span>
            <div>
              <p className="foot-title">Kavach <span>Trust Operations Center</span></p>
              <p className="foot-fine">Demo environment — synthetic portfolio, simulated alerts, no real money moves. Decisions are deterministic; LLMs draft narrative only. Not production, not field accuracy.</p>
            </div>
          </div>
          <nav className="foot-links" aria-label="Footer links">
            <Link href="/customer">Customer demo <Icon name="arrow-up-right" /></Link>
            <a href="#playbooks">Playbooks</a>
            <a href="/api/audit/export?limit=500" target="_blank" rel="noopener">Audit export <Icon name="download" /></a>
            <a href="#top" id="back-to-top" onClick={backToTop}>Back to top <Icon name="arrow-up-right" /></a>
          </nav>
        </div>
      </footer>

      <dialog className="confirm-dialog" id="confirm-dialog" ref={dialogRef} aria-labelledby="confirm-title" aria-describedby="confirm-body" onCancel={(e) => { e.preventDefault(); settleConfirm(false); }} onClick={(e) => { if (e.target === e.currentTarget) settleConfirm(false); }}>
        <div className="confirm-card" id="confirm-card" data-tone={(confirm && confirm.tone) || 'info'}>
          <div className="confirm-top">
            <span className="confirm-icon" aria-hidden="true"><Icon name={(confirm && confirm.icon) || 'alert'} /></span>
            <div className="confirm-heading">
              <p className="eyebrow" id="confirm-eyebrow">{(confirm && confirm.eyebrow) || 'Please confirm'}</p>
              <h2 className="confirm-title" id="confirm-title">{(confirm && confirm.title) || 'Confirm action'}</h2>
            </div>
          </div>
          <p className="confirm-body" id="confirm-body">{(confirm && confirm.body) || ''}</p>
          {confirm && confirm.caseLine ? (
            <div className="confirm-case" id="confirm-case"><strong>{confirm.caseLine.left || ''}</strong><span>{confirm.caseLine.right || ''}</span></div>
          ) : null}
          {confirm && confirm.fine ? <p className="confirm-fine" id="confirm-fine"><Icon name="lock" /><span>{confirm.fine}</span></p> : null}
          <div className="confirm-actions">
            <button className="btn btn-outline" id="confirm-cancel" ref={cancelRef} type="button" onClick={() => settleConfirm(false)}>{(confirm && confirm.cancelLabel) || 'Cancel'}</button>
            <button className={'btn ' + (confirm && confirm.tone === 'danger' ? 'btn-danger' : confirm && confirm.tone === 'warn' ? 'btn-gold' : 'btn-ink')} id="confirm-accept" ref={acceptRef} type="button" onClick={() => settleConfirm(true)}>{(confirm && confirm.confirmLabel) || 'Confirm'}</button>
          </div>
        </div>
      </dialog>

      <div className="toast-region" id="toast-region" role="status" aria-live="polite" aria-atomic="true">
        <div className={'toast ' + (toast && toast.kind === 'error' ? 'is-error' : 'is-ok')} id="toast" key={toast ? toast.id : 'none'} hidden={!toast}>
          <span className="toast-icon" aria-hidden="true"><Icon name={toast && toast.kind === 'error' ? 'alert' : 'check'} /></span>
          <span className="toast-msg" id="toast-msg">{toast ? toast.message : ''}</span>
        </div>
      </div>
      <div className="sr-only" id="sr-live" role="status" aria-live="polite" aria-atomic="true">{liveMsg}</div>
    </>
  );
}
