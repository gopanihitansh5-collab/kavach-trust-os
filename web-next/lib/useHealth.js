'use client';
import { useSyncExternalStore } from 'react';

/* One shared health poll for the whole app, however many components read it. */
let state = { data: null, failed: false };
const initial = state;
const listeners = new Set();
let timer = null;

export async function refreshHealth() {
  let next;
  try {
    const r = await fetch('/api/health', { cache: 'no-store' });
    next = r.ok ? { data: await r.json(), failed: false } : { data: state.data, failed: true };
  } catch { next = { data: state.data, failed: true }; }
  state = next;
  listeners.forEach((l) => l());
}

function subscribe(listener) {
  listeners.add(listener);
  if (!timer) { refreshHealth(); timer = setInterval(() => { if (!document.hidden) refreshHealth(); }, 15000); }
  return () => { listeners.delete(listener); if (!listeners.size) { clearInterval(timer); timer = null; } };
}

export default function useHealth() { return useSyncExternalStore(subscribe, () => state, () => initial); }
