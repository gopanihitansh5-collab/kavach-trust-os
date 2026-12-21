/* The rules sealed on Terminal 3 must be asked, and silence or a wrong answer must never pay. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runTask } from '../lib/agents/run.js';
import { handleRpc } from '../lib/agents/mcp.js';
import { openPracticeVault } from '../lib/vault/session.js';
import { GENESIS, computeHead } from '../lib/vault/receipts.js';
import { CONTRACT, askSealed } from '../lib/vault/sealed.js';

const PAYMENT = { amount_cents: 48000, currency: 'INR', merchant: 'sharma-kirana', category: 'groceries', payment_id: 'pay_1' };
const answer = (verdict, input = PAYMENT, reasons = ['auto_approve']) => {
  const r = { seq: 1, at: 1797600625, verdict, ...input, prev_head: GENESIS };
  return { verdict, reasons, receipt: { ...r, head: computeHead(GENESIS, r) } };
};

test('the contract is asked with the exact payment and nothing that could approve it', async () => {
  let sent;
  const r = await askSealed({ ...PAYMENT, guardian_approved: true }, async (o) => { sent = o; return answer('ALLOW'); });
  assert.equal(r.verdict, 'ALLOW');
  assert.equal(r.contract.id, 1315);
  assert.equal(sent.request.function_name, 'check-payment');
  assert.equal(sent.request.contract_id, CONTRACT.name);
  assert.deepEqual(sent.request.input, PAYMENT);
});
test('no answer, a strange answer or a receipt for another payment is an error', async () => {
  const wrong = answer('ALLOW', { ...PAYMENT, amount_cents: 1 });
  const forged = answer('ALLOW'); forged.receipt.head = 'f'.repeat(64);
  for (const out of [undefined, {}, { verdict: 'YES', reasons: [] }, { verdict: 'ALLOW', reasons: [], receipt: null }, wrong, forged]) {
    await assert.rejects(askSealed(PAYMENT, async () => out), /Do not pay/);
  }
  await assert.rejects(askSealed(PAYMENT, async () => { throw new Error('secret detail'); }), (e) => e.public && !/secret/.test(e.message));
});

async function agentRun(sealed, amount = 480) {
  const m = new Map();
  const vault = openPracticeVault('s', { store: { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) },
    rules: { currency: 'INR', auto_approve_cents: 100000, hold_limit_cents: 300000, monthly_limit_cents: 500000, allowed_categories: ['groceries'] } });
  await vault.ready;
  const api = async (path) => path.endsWith('read-task')
    ? { payments: [{ payee_name: 'Sharma Kirana', payee_vpa: 's@ptys', amount, category: 'groceries' }] }
    : { action: 'release', risk_score: 0.1, case_id: 'c', payment_id: 'pay_1', reasons: [] };
  let paid = 0;
  for await (const e of runTask({ task: 't', agentId: 'grocer', vault, api, sealed, askOwner: async () => true })) if (e.tool === 'pay' && e.state === 'ok') paid += 1;
  return paid;
}
test('our agents pay only when the sealed rules say ALLOW', async () => {
  let asked;
  assert.equal(await agentRun(async (p) => { asked = p; return { verdict: 'ALLOW', reasons: ['auto_approve'] }; }), 1);
  assert.deepEqual(asked, PAYMENT);
  for (const verdict of ['HOLD', 'BLOCK']) assert.equal(await agentRun(async () => ({ verdict, reasons: ['merchant_blocked'] })), 0);
  assert.equal(await agentRun(async () => { throw new Error('down'); }), 0);
});
test('outside agents get the sealed answer through check_payment', async () => {
  const ask = (sealed, action = 'release') => handleRpc({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'check_payment', arguments: { payee_vpa: 's@ptys', payee_name: 'Sharma Kirana', amount: 480 } } },
    async () => ({ action, case_id: 'c', payment_id: 'PAY_1', risk_score: 0.1 }), sealed).then((r) => r.result);
  const yes = await ask(async (p) => askSealed(p, async (o) => answer('ALLOW', o.request.input)));
  assert.equal(yes.structuredContent.allowed, true);
  assert.equal(yes.structuredContent.owner_rules.receipt.payment_id, 'pay_1');
  assert.equal((await ask(async () => ({ verdict: 'HOLD', reasons: [] }))).structuredContent.allowed, false);
  assert.equal((await ask(async () => { throw new TypeError('fetch failed'); })).isError, true);
  let asked = false;
  assert.equal((await ask(async () => { asked = true; }, 'voice_check')).structuredContent.allowed, false);
  assert.equal(asked, false, 'a risky payee never reaches the sealed rules');
});
