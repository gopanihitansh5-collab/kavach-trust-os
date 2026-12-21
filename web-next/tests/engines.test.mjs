/* The two engines brought in from other repos must behave exactly as they did there. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { analyze } from '../lib/shield/analyze.js';
import { sha256 } from '../lib/vault/sha256.js';
import { MockVaultWorld } from '../lib/vault/rules.js';
import { verifyChain } from '../lib/vault/receipts.js';

const read = (f) => JSON.parse(readFileSync(new URL('./fixtures/' + f, import.meta.url), 'utf8'));

test('sha256 matches node:crypto at every padding boundary and for Hindi text', () => {
  for (const s of ['', 'abc', 'भुगतान रोकें', ...Array.from({ length: 140 }, (_, i) => 'x'.repeat(i))]) {
    assert.equal(sha256(s), createHash('sha256').update(s, 'utf8').digest('hex'));
  }
});

test('vault rules give the same reply as the Rust contract on all 40 recorded steps', async () => {
  const { steps } = read('parity_scenario.json');
  const expected = read('parity_expected.json');
  assert.equal(steps.length, expected.length);
  let now = 0;
  const world = new MockVaultWorld({ clock: () => now });
  const receipts = [];
  for (const [i, s] of steps.entries()) {
    now = s.now;
    let got;
    try { got = { ok: true, result: await world[s.caller]().invoke(s.call, s.input) }; }
    catch (e) { got = { ok: false, error: { code: e.code, message: e.message } }; }
    assert.deepEqual(got, expected[i], `step ${i + 1}: ${s.call} as ${s.caller}`);
    if (got.result?.receipt) receipts.push(got.result.receipt);
  }
  assert.equal(verifyChain(receipts).ok, true);
  assert.equal(verifyChain(receipts.map((r, i) => (i === 3 ? { ...r, amount_cents: r.amount_cents + 1 } : r))).ok, false);
});

test('message analyzer keeps every label from the scam-shield regression set', () => {
  const set = read('messages.json');
  assert.equal(set.length, 60);
  for (const m of set) assert.equal(analyze(m.text, m.language === 'hi' ? 'hi' : 'en').verdict, m.expected ?? m.verdict ?? m.label, m.text);
});

test('message analyzer refuses empty, oversized and unsupported input', () => {
  assert.throws(() => analyze('  '), RangeError);
  assert.throws(() => analyze('x'.repeat(5001)), RangeError);
  assert.throws(() => analyze('hello', 'gu'), RangeError);
});
