/* Saved answers must be fast, never outlive a change, and never cover anything safety-critical. */
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { forgetSaved, getSaved } from '../lib/saved.js';

const wait = () => new Promise((r) => setTimeout(r, 5));
const json = async (r) => (await r).json();
let sent; let value;
const load = async () => { sent += 1; return Response.json({ value }); };
const age = (url, ms) => { const k = 'kavach.saved.' + url; const x = JSON.parse(localStorage.getItem(k)); localStorage.setItem(k, JSON.stringify({ ...x, at: x.at - ms })); };
const LIST = '/api/cases?limit=50';
beforeEach(() => {
  const box = {};
  Object.defineProperties(box, { getItem: { value: (k) => box[k] ?? null }, setItem: { value: (k, v) => { box[k] = String(v); } }, removeItem: { value: (k) => { delete box[k]; } } });
  Object.defineProperty(globalThis, 'localStorage', { value: box, configurable: true });
  forgetSaved(); sent = 0; value = 1;
});

test('an older copy shows at once, then the page is told about newer data', async () => {
  await getSaved(LIST, load);
  age(LIST, 60000); value = 2; let told = 0;
  assert.deepEqual(await json(getSaved(LIST, load, () => { told += 1; })), { value: 1 });
  await wait();
  assert.equal(told, 1);
  assert.deepEqual(await json(getSaved(LIST, load)), { value: 2 });
  assert.equal(sent, 2);
});
test('nothing safety-critical is kept', async () => {
  for (const url of ['/api/health', '/api/audit?limit=200', '/api/cases/case_1', '/api/cases/case_1/receipt', '/api/controls', '/api/agents', '/api/checks/x']) {
    sent = 0;
    await getSaved(url, load); await getSaved(url, load);
    assert.equal(sent, 2, url);
  }
  assert.equal(Object.keys(localStorage).length, 0);
});
test('a change clears the copies, and an answer already on its way cannot bring the old one back', async () => {
  let finish;
  const slow = getSaved(LIST, () => new Promise((r) => { finish = () => r(Response.json({ value: 'old' })); }));
  forgetSaved(); finish(); await slow;
  assert.deepEqual(await json(getSaved(LIST, load)), { value: 1 });
});
test('failures are not kept, and two askers share one request', async () => {
  assert.equal((await getSaved(LIST, async () => new Response('{}', { status: 500 }))).status, 500);
  await Promise.all([getSaved(LIST, load), getSaved(LIST, load)]);
  assert.equal(sent, 1);
});
test('copies expire after a day', async () => {
  await getSaved(LIST, load); age(LIST, 25 * 3600 * 1000); value = 2;
  assert.deepEqual(await json(getSaved(LIST, load)), { value: 2 });
});
