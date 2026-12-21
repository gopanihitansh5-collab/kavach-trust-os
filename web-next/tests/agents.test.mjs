/* A buyer agent must never pay what has not been cleared, whatever the task or the service says. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runTask } from '../lib/agents/run.js';
import { handleRpc } from '../lib/agents/mcp.js';
import { TOOLS } from '../lib/agents/tools.js';
import { openPracticeVault, slug } from '../lib/vault/session.js';

const RULES = { currency: 'INR', auto_approve_cents: 100000, hold_limit_cents: 300000, monthly_limit_cents: 500000, allowed_categories: ['groceries'], daily_limit: 5 };
const shelf = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };
const pay = (amount, over = {}) => ({ payee_name: 'Sharma Kirana', payee_vpa: 'sharma@ptys', amount, category: 'groceries', ...over });

async function run({ payments = [], message = '', ask = '', action = 'release', yes = true, fail, stopped }) {
  const vault = openPracticeVault('t', { store: shelf(), rules: RULES });
  await vault.ready;
  let n = 0;
  const calls = [];
  const events = [];
  const api = async (path, opts) => {
    calls.push([path, opts]);
    if (fail === path) throw new Error('Can’t reach Kavach.');
    return path.endsWith('read-task') ? { payments, message, ask } : { action, risk_score: 0.1, case_id: 'case_1', payment_id: 'pay_' + (n += 1), reasons: [] };
  };
  for await (const e of runTask({ task: 't', agentId: 'grocer', vault, api, askOwner: async () => yes, stopped })) events.push(e);
  return { events, calls, vault, paid: events.filter((e) => e.tool === 'pay' && e.state === 'ok').length, said: events.findLast((e) => e.type === 'say')?.text };
}

test('small cleared payment goes through, labelled as ours', async () => {
  const r = await run({ payments: [pay(480)] });
  assert.equal(r.paid, 1);
  assert.equal(r.calls[1][1].client, 'house:grocer');
  assert.equal((await r.vault.status()).spent_cents, 48000);
});
test('a payee that fails the safety check is never paid and never reaches the rules', async () => {
  const r = await run({ payments: [pay(480)], action: 'voice_check' });
  assert.equal(r.paid, 0);
  assert.equal(r.vault.receipts().length, 0);
});
test('an unreachable check means no payment', async () => {
  for (const fail of ['/api/payments/assess', '/api/agents/read-task']) assert.equal((await run({ payments: [pay(480)], fail })).paid, 0);
});
test('the owner decides on larger payments', async () => {
  assert.equal((await run({ payments: [pay(1450)], yes: true })).paid, 1);
  const no = await run({ payments: [pay(1450)], yes: false });
  assert.equal(no.paid, 0);
  assert.match(no.said, /You declined it/);
});
test('rules block amounts, categories and the monthly total', async () => {
  assert.equal((await run({ payments: [pay(3001)] })).paid, 0);
  assert.equal((await run({ payments: [pay(100, { category: 'gambling' })] })).paid, 0);
  assert.equal((await run({ payments: [pay(2000), pay(2000), pay(1500)] })).paid, 2);
});
test('a scam message stops the whole task', async () => {
  const r = await run({ payments: [pay(480)], message: 'Your KYC expires today. Share your OTP to keep your bank account active.' });
  assert.equal(r.paid, 0);
  assert.equal(r.calls.length, 1);
});
test('stopping ends the run before the next step', async () => {
  let n = 0;
  assert.equal((await run({ payments: [pay(480)], stopped: () => (n += 1) > 1 })).paid, 0);
});
test('the vault survives a reload with its receipts intact', async () => {
  const store = shelf();
  const payment = { amount_cents: 48000, currency: 'INR', merchant: 'sharma', category: 'groceries', payment_id: 'p1' };
  const a = openPracticeVault('x', { store, rules: RULES });
  await a.ready;
  await a.check(payment);
  const b = openPracticeVault('x', { store, rules: RULES });
  await b.ready;
  assert.equal((await b.status()).spent_cents, 48000);
  assert.equal(b.verify().ok, true);
  assert.deepEqual((await b.check(payment)).reasons, ['duplicate_payment']);
  assert.equal(slug(' Big Basket & Co. '), 'big-basket-co');
});

const rpc = (method, params, api) => handleRpc({ jsonrpc: '2.0', id: 1, method, params }, api);
const tool = (name, args, api) => rpc('tools/call', { name, arguments: args }, api).then((r) => r.result);
const textOf = (r) => r.content[0].text;

test('MCP handshake, tool list and protocol errors', async () => {
  assert.equal((await rpc('initialize', { protocolVersion: '2025-03-26' })).result.protocolVersion, '2025-03-26');
  assert.equal((await rpc('initialize', { protocolVersion: '1999-01-01' })).result.protocolVersion, '2025-06-18');
  assert.deepEqual((await rpc('tools/list')).result.tools.map((t) => t.name), ['check_payment', 'check_message', 'test_rules', 'get_case', 'get_receipt']);
  assert.ok(!TOOLS.some((t) => /release|approve|resolve|^pay/.test(t.name)));
  assert.equal((await rpc('nope')).error.code, -32601);
  assert.equal((await handleRpc([], null)).error.code, -32600);
  assert.equal(await handleRpc({ jsonrpc: '2.0', method: 'notifications/initialized' }), null);
});
test('MCP tools check their arguments and fail closed', async () => {
  const good = { payee_vpa: 'a@ybl', payee_name: 'A', amount: 5 };
  assert.match(textOf(await tool('check_payment', { payee_vpa: 'a@ybl', payee_name: 'A' })), /Missing: amount/);
  assert.match(textOf(await tool('check_payment', { ...good, amount: '5' })), /must be a number/);
  assert.match(textOf(await tool('check_message', { text: 'x', constructor: 1 })), /Unknown field/);
  const down = await tool('check_payment', good, async () => { throw new TypeError('fetch failed 10.0.0.1'); });
  assert.equal(down.isError, true);
  assert.equal(textOf(down), 'Kavach could not be reached. Do not pay until the check succeeds.');
  const risky = await tool('check_payment', good, async () => ({ action: 'voice_check', case_id: 'c', risk_score: 0.9 }));
  assert.equal(risky.structuredContent.allowed, false);
  const payment = { amount_cents: 200000, currency: 'INR', merchant: 'x', category: 'groceries' };
  assert.equal((await tool('test_rules', { rules: RULES, payment })).structuredContent.verdict, 'HOLD');
  assert.match(textOf(await tool('test_rules', { rules: { ...RULES, auto_approve_cents: 400000 }, payment })), /must not exceed/);
});
