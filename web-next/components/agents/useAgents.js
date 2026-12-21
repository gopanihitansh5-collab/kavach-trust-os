'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { call } from '@/lib/api';
import { runTask } from '@/lib/agents/run';
import { openPracticeVault } from '@/lib/vault/session';

const api = (path, { body, client } = {}) => call(path, { body, client });

/* Every agent's session: its log, its vault, whether it is working, and the owner's answers. */
export default function useAgents() {
  const [agents, setAgents] = useState(null);
  const [usage, setUsage] = useState(null);
  const [error, setError] = useState('');
  const [sessions, setSessions] = useState({});
  const vaults = useRef({});
  const runs = useRef({});

  const patch = useCallback((id, change) => setSessions((all) => {
    const now = all[id] || { log: [], busy: false, status: null };
    return { ...all, [id]: { ...now, ...(typeof change === 'function' ? change(now) : change) } };
  }), []);
  const refresh = useCallback(async () => {
    try { const d = await call('/api/agents'); setAgents(d.agents); setUsage(d.usage); setError(''); return d.agents; }
    catch (e) { setError(e.message); return []; }
  }, []);

  useEffect(() => {
    let live = true;
    refresh().then(async (list) => {
      for (const a of list) {
        const vault = openPracticeVault('agent.' + a.id, { rules: a.rules });
        await vault.ready;
        const status = await vault.status();
        if (!live) return;
        vaults.current[a.id] = vault;
        patch(a.id, { status });
      }
    });
    const active = runs.current;
    return () => { live = false; Object.values(active).forEach((r) => r.stop()); };
  }, [refresh, patch]);

  const start = useCallback(async (id, tasks) => {
    if (runs.current[id] || !vaults.current[id]) return;
    let halted = false;
    let answer = null;
    runs.current[id] = {
      stop() { halted = true; answer?.(false); },
      answer(yes) { const a = answer; answer = null; a?.(yes); },
    };
    patch(id, { busy: true });
    /* If we cannot tell whether the sealed rules are connected, ask them anyway: a failed check never pays. */
    const { live } = await call('/api/vault/check', { live: true }).catch(() => ({ live: true }));
    const sealed = live ? (payment) => call('/api/vault/check', { body: payment }) : null;
    for (const task of tasks) {
      if (halted) break;
      patch(id, (s) => ({ log: [...s.log, { type: 'task', id: 't' + s.log.length, text: task }] }));
      const run = runTask({ task, agentId: id, vault: vaults.current[id], api, sealed, stopped: () => halted, askOwner: () => new Promise((done) => { answer = done; }) });
      const at = Date.now();
      for await (const e of run) {
        const key = at + (e.id || 'say');
        patch(id, (s) => {
          const seen = s.log.findIndex((x) => x.id === key);
          const entry = { ...e, id: key };
          return { log: seen < 0 ? [...s.log, entry] : s.log.map((x, i) => (i === seen ? entry : x)) };
        });
      }
    }
    if (halted) patch(id, (s) => ({ log: [...s.log.map((x) => (x.state === 'waiting' ? { ...x, state: 'declined' } : x.state === 'running' ? { ...x, state: 'warn', summary: 'Stopped' } : x)), { type: 'say', tone: 'warn', id: 'h' + s.log.length, text: 'Stopped. Nothing more was paid.' }] }));
    delete runs.current[id];
    patch(id, { busy: false, status: await vaults.current[id].status() });
    refresh();
  }, [patch, refresh]);

  return {
    agents, usage, error, sessions, start,
    stop: (id) => runs.current[id]?.stop(),
    answer: (id, yes) => runs.current[id]?.answer(yes),
    clear: (id) => patch(id, { log: [] }),
  };
}
