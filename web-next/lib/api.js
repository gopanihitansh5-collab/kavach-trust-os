'use client';
/* Every browser call to the API goes through here: it adds the operator key (held for this tab
   only, never persisted) and turns failures into one error shape. */
import { forgetSaved, getSaved } from './saved.js';

const KEY = 'kavach.operatorKey';

export function operatorKey() { try { return sessionStorage.getItem(KEY) || ''; } catch { return ''; } }
export function setOperatorKey(value) {
  forgetSaved();
  try { if (value) sessionStorage.setItem(KEY, value); else sessionStorage.removeItem(KEY); } catch { /* private mode */ }
}

export async function kfetch(url, { live, ...opts } = {}) {
  const headers = { 'X-Kavach-Client': 'web', ...(opts.headers || {}) };
  const key = operatorKey();
  if (key) headers['X-Kavach-Key'] = key;
  const send = () => fetch(url, { ...opts, headers });
  if ((opts.method || 'GET') !== 'GET') { const r = await send(); forgetSaved(); return r; }
  if (key || live) return send();
  return getSaved(url, send, () => window.dispatchEvent(new CustomEvent('kavach:data')));
}

export function friendlyError(status, detail) {
  if (status === 0) return 'Can’t reach Kavach. Check the connection and try again.';
  if (status === 401) return 'This action needs an operator key. Add yours in System health.';
  if (status === 403) return 'Your role does not allow this action.';
  if (status === 429) return 'Too many requests. Wait a moment and try again.';
  if (status >= 500) return 'Something went wrong on our side. Try again in a moment.';
  return typeof detail === 'string' ? detail : 'That request could not be completed.';
}

export async function call(url, { body, method, idempotencyKey, client, ...rest } = {}) {
  let r;
  const headers = { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}), ...(client ? { 'X-Kavach-Client': client } : {}) };
  try { r = await kfetch(url, { cache: 'no-store', method: method || (body ? 'POST' : 'GET'), headers, body: body ? JSON.stringify(body) : undefined, ...rest }); }
  catch { throw Object.assign(new Error(friendlyError(0)), { status: 0 }); }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(friendlyError(r.status, data.detail)), { status: r.status });
  return data;
}

export const newKey = (prefix) => prefix + '-' + (globalThis.crypto?.randomUUID?.() || Date.now() + '-' + Math.random().toString(36).slice(2));

/* Downloads need the key header too, so they cannot be plain links. */
export async function download(url, filename) {
  const r = await kfetch(url, { cache: 'no-store' });
  if (!r.ok) throw new Error(friendlyError(r.status));
  const href = URL.createObjectURL(await r.blob());
  Object.assign(document.createElement('a'), { href, download: filename }).click();
  setTimeout(() => URL.revokeObjectURL(href), 2000);
}

/* An empty demo gets sample cases once per tab.  Never runs where sign-in is required. */
export async function ensureDemo() {
  try {
    if (sessionStorage.getItem('kavach.seeded')) return false;
    sessionStorage.setItem('kavach.seeded', '1');
    if ((await call('/api/health')).features?.auth_required) return false;
    await call('/api/demo/seed', { method: 'POST' });
    return true;
  } catch { return false; }
}
