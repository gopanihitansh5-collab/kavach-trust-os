'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import { call, ensureDemo } from '@/lib/api';
import { hasBriefContent, inr } from '@/lib/ops';

const DONE = {
  cancel_hold: 'Hold cancelled. The money stays in the account.',
  release_hold: 'Payment released.',
  report: 'Case reported.',
  alert: 'Alert recorded for the trusted contact.',
  brief: 'Brief ready.',
};

/* All data and actions for the case desk.  The URL (?case=) is the only record of what is selected,
   so links, the back button and the search palette behave the same way. */
export default function useCaseDesk() {
  const picked = useSearchParams().get('case');
  const [cases, setCases] = useState(null);
  const [playbooks, setPlaybooks] = useState([]);
  const [policy, setPolicy] = useState(null);
  const [detail, setDetail] = useState(null);
  const [error, setError] = useState('');
  const [detailError, setDetailError] = useState('');
  const [busy, setBusy] = useState('');
  const [confirm, setConfirm] = useState(null);
  const latest = useRef('');

  const selectedId = picked || cases?.[0]?.case_id || '';

  const select = useCallback((id) => {
    window.history.pushState(null, '', id ? '/cases?case=' + encodeURIComponent(id) : '/cases');
  }, []);

  const loadList = useCallback(async () => {
    try {
      const [list, summary] = await Promise.all([call('/api/cases?limit=50&status=all'), call('/api/ops/summary')]);
      setCases(list.cases || []); setPolicy(summary.policy || null); setError('');
      return list.cases || [];
    } catch (e) { setError(e.message); return null; }
  }, []);

  const loadCase = useCallback(async (id) => {
    latest.current = id;
    try {
      const { case: c } = await call('/api/cases/' + encodeURIComponent(id));
      if (latest.current === id) { setDetail(c); setDetailError(''); }
    } catch (e) {
      if (latest.current === id) setDetailError(e.status === 404 ? 'This case no longer exists.' : e.message);
    }
  }, []);

  useEffect(() => {
    loadList().then(async (list) => { if (list && !list.length && await ensureDemo()) loadList(); });
    call('/api/playbooks').then((d) => setPlaybooks(d.playbooks || [])).catch(() => {});
    const tick = () => { if (!document.hidden) { loadList(); if (latest.current) loadCase(latest.current); } };
    const timer = setInterval(tick, 8000);
    window.addEventListener('kavach:data', tick);
    return () => { clearInterval(timer); window.removeEventListener('kavach:data', tick); };
  }, [loadList, loadCase]);

  useEffect(() => {
    if (!selectedId) { latest.current = ''; setDetail(null); return; }
    setDetailError('');
    loadCase(selectedId);
  }, [selectedId, loadCase]);

  const ask = useCallback((request) => new Promise((resolve) => setConfirm({ ...request, resolve })), []);
  const settle = useCallback((ok) => setConfirm((c) => { c?.resolve(ok); return null; }), []);

  async function act(action) {
    const c = detail;
    if (!c || busy) return;
    const payer = c.user?.name || c.user_name || 'the customer';
    if (action === 'release_hold' && !(await ask({
      title: 'Release ' + inr(c.amount) + ' to ' + c.payee_name + '?',
      body: 'The payment will go through. You cannot undo this from the case desk.',
      line: [payer, inr(c.amount)], accept: 'Release payment', cancel: 'Keep on hold', danger: true,
    }))) return;
    if (action === 'alert' && !(await ask({
      title: 'Alert the trusted contact?',
      body: 'This records an alert for ' + payer + '’s trusted contact. In this demo no real message is sent.',
      line: [c.payee_name, inr(c.amount)], accept: 'Send alert',
    }))) return;
    setBusy(action);
    const base = '/api/cases/' + encodeURIComponent(c.case_id);
    try {
      let res;
      if (action === 'alert') res = await call(base + '/alert', { body: { channel: 'trusted_contact', message: '' } });
      else if (action === 'brief') res = await call(base + '/brief', { body: {} });
      else res = await call(base + '/resolve', { body: { action, note: '', actor: 'user' } });
      const next = res.case || (hasBriefContent(res.brief) ? { ...c, brief: res.brief } : null);
      if (next && latest.current === c.case_id) setDetail(next);
      toast.success(DONE[action]);
    } catch (e) {
      toast.error(e.status === 409 ? 'This case changed while you were looking at it. It has been refreshed.' : e.message);
      loadCase(c.case_id);
    } finally { setBusy(''); loadList(); }
  }

  const current = detail?.case_id === selectedId ? detail : null;
  return { cases, playbooks, policy, detail: current, picked: !!picked, selectedId, select, error, detailError, busy, act, confirm, settle, reload: loadList };
}
