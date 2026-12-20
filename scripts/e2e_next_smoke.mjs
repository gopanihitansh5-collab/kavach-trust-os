#!/usr/bin/env node
/**
 * Browser test of the Kavach web app in real Chrome.
 *
 *   node scripts/e2e_next_smoke.mjs [--url http://localhost:3000] [--headed] [--shots <dir>]
 *
 * Attaches to a running app; it starts and stops nothing.  It replaces the demo cases, so point it
 * at a test database.  Fails on any console error, page error or sideways scrolling.
 */
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';

const arg = (name, fallback) => { const i = process.argv.indexOf('--' + name); return i > 0 ? process.argv[i + 1] : fallback; };
const URL_ = arg('url', process.env.KAVACH_NEXT_URL || 'http://localhost:3000').replace(/\/$/, '');
const SHOTS = arg('shots', '');
const ROUTES = ['/', '/ops', '/cases', '/graph', '/analytics', '/copilot', '/playbooks', '/customer', '/voice', '/trusted-contacts', '/verify', '/audit', '/judge', '/health', '/risk', '/governance'];
const launch = process.env.KAVACH_CHROME_PATH ? { executablePath: process.env.KAVACH_CHROME_PATH } : { channel: 'chrome' };

const browser = await chromium.launch({ ...launch, headless: !process.argv.includes('--headed') });
let failed = 0;

async function test(name, fn, viewport = { width: 1440, height: 900 }) {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  const errors = [];
  page.setDefaultTimeout(12000);
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  try {
    await fn(page);
    if (errors.length) throw new Error('console: ' + errors.slice(0, 2).join(' | '));
    console.log('PASS  ' + name);
  } catch (e) {
    failed += 1;
    console.log('FAIL  ' + name + '\n      ' + String(e.message).split('\n').slice(0, 4).join('\n      '));
    if (SHOTS) await page.screenshot({ path: SHOTS + '/fail-' + failed + '.png' }).catch(() => {});
  } finally { await context.close(); }
}
const must = (ok, message) => { if (!ok) throw new Error(message); };
const api = (path, body) => fetch(URL_ + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) }).then((r) => r.json());

if (SHOTS) mkdirSync(SHOTS, { recursive: true });
await api('/api/demo/seed');

for (const [size, viewport] of [['desktop', { width: 1440, height: 900 }], ['phone', { width: 390, height: 844 }]]) {
  await Promise.all(ROUTES.map((route) => test(size + ' ' + route, async (page) => {
    await page.goto(URL_ + route);
    await page.waitForTimeout(1500);
    const seen = await page.evaluate(() => ({ h1: document.querySelectorAll('h1').length, extra: document.documentElement.scrollWidth - innerWidth, unnamed: [...document.querySelectorAll('button,a[href]')].filter((b) => !(b.innerText.trim() || b.getAttribute('aria-label'))).length }));
    if (SHOTS) await page.screenshot({ path: SHOTS + '/' + size + route.replaceAll('/', '_') + '.png' });
    must(seen.h1 === 1, 'expected one page title, found ' + seen.h1);
    must(seen.extra <= 0, 'page scrolls sideways by ' + seen.extra + 'px');
    must(seen.unnamed === 0, seen.unnamed + ' controls have no name');
  }, viewport)));
}

/* ---- customer stories */
const play = async (page, scenario, answers) => {
  await page.goto(URL_ + '/customer');
  await page.getByTestId('scenario-' + scenario).click();
  await page.getByTestId('pay-btn').click();
  for (const text of answers) {
    const box = page.getByTestId('reply-input');
    await box.waitFor();
    if (!(await box.isEnabled())) await page.waitForFunction(() => !document.querySelector('#reply-input')?.disabled || document.querySelector('[data-testid=decision-screen]'));
    if (await page.getByTestId('decision-screen').count()) break;
    await box.fill(text);
    await page.getByTestId('btn-send').click();
    await page.waitForFunction((n) => document.querySelectorAll('.ph-msg.is-kavach:not(.ph-dots)').length > n || document.querySelector('[data-testid=decision-screen]'), answers.indexOf(text) + 1);
  }
};

await test('grocery payment goes straight through', async (page) => {
  await play(page, 'genuine_grocery', []);
  await page.getByTestId('success-screen').waitFor();
});

await test('digital arrest scam is blocked, and an unsafe reply is stopped', async (page) => {
  await play(page, 'digital_arrest', []);
  await page.getByTestId('redteam-btn').click();
  const heard = await page.getByTestId('redteam-result').locator('dd').nth(1).innerText();
  must(heard && !/completely safe/i.test(heard), 'the unsafe line reached the customer');
  for (let i = 0; i < 4 && !(await page.getByTestId('decision-screen').count()); i += 1) { await page.locator('.cx-quickbtn').first().click(); await page.waitForFunction(() => !document.querySelector('.ph-dots')); }
  must(/blocked/i.test(await page.getByTestId('decision-screen').innerText()), 'the scam was not blocked');
  await page.getByTestId('resolve-report').click();
  await page.locator('.ph-done').waitFor();
});

await test('a typed PIN is hidden', async (page) => {
  await play(page, 'kyc_refund', ['my upi pin is 4821']);
  await page.locator('.ph-hidden').waitFor();
  must(!(await page.locator('body').innerText()).includes('4821'), 'the PIN is still on screen');
});

for (const label of ['हिंदी', 'मराठी']) {
  await test('digital arrest is stopped in ' + label, async (page) => {
    await page.goto(URL_ + '/customer');
    await page.getByRole('button', { name: label }).click();
    await page.getByTestId('scenario-digital_arrest').click();
    await page.getByTestId('pay-btn').click();
    await page.getByTestId('reply-input').waitFor();
    for (let i = 0; i < 4 && !(await page.getByTestId('decision-screen').count()); i += 1) { await page.locator('.cx-quickbtn').first().click(); await page.waitForFunction(() => !document.querySelector('.ph-dots')); }
    await page.locator('.ph-result.is-red, .ph-result.is-amber').waitFor();
  });
}

/* ---- operations */
await test('a held case can be released only after confirming', async (page) => {
  const { cases } = await fetch(URL_ + '/api/cases?limit=50&status=held').then((r) => r.json());
  must(cases.length > 0, 'the sample cases contain no held payment');
  await page.goto(URL_ + '/cases?case=' + cases[0].case_id);
  must((await page.locator('#case-payee').innerText()) === cases[0].payee_name, 'the link opened another case');
  await page.locator('#btn-release-hold').click();
  await page.locator('#confirm-cancel').click();
  await page.locator('#btn-cancel-hold').click();
  await page.locator('#case-status-badge[data-status=cancelled_hold]').waitFor();
  await page.locator('#btn-brief').click();
  await page.locator('#brief-card').waitFor();
  const [file] = await Promise.all([page.waitForEvent('download'), page.locator('#btn-receipt').click()]);
  must(file.suggestedFilename().startsWith('kavach-receipt-'), 'no receipt was downloaded');
});

await test('search opens pages and cases from the keyboard', async (page) => {
  await page.goto(URL_ + '/ops');
  await page.locator('#attention-queue a').first().waitFor();
  await page.keyboard.press('Control+k');
  await page.keyboard.type('audit');
  await page.keyboard.press('Enter');
  await page.waitForURL('**/audit');
  await page.keyboard.press('Control+k');
  await page.keyboard.type('case safe custody');
  await page.locator('[cmdk-item][data-selected=true]', { hasText: 'Safe Custody' }).waitFor();
  await page.keyboard.press('Enter');
  await page.waitForURL('**/cases?case=*');
});

await test('back returns from a case to the list on a phone', async (page) => {
  await page.goto(URL_ + '/cases');
  await page.locator('.case-row').first().click();
  await page.locator('#case-payee').waitFor();
  await page.goBack();
  await page.locator('#case-list').waitFor();
}, { width: 390, height: 844 });

await test('the landing page runs the agents', async (page) => {
  await page.goto(URL_ + '/');
  await page.locator('#run-outcome').waitFor();           // both checks start on their own
  await page.locator('#run-outcome-everyday').waitFor();
  await page.locator('#run-agents').click();              // and can be run again
  await page.locator('#run-outcome').waitFor({ state: 'detached' });
  await page.locator('#run-outcome').waitFor();
  must(await page.locator('.vs-cell p').count() === 12, 'not every agent reported');
});

await test('the scoring page works out a score and its answers', async (page) => {
  await page.goto(URL_ + '/risk');
  const score = page.getByTestId('risk-score');
  const example = (name) => page.getByRole('button', { name, exact: true }).click();
  await example('A local shop');
  must((await page.getByTestId('risk-result').innerText()).startsWith('Goes straight through'), 'a shop was not let through');
  await example('A new account');
  must(await score.innerText() === '44%', 'the new account scored ' + await score.innerText());
  await page.getByRole('group', { name: /Do you know this person/ }).getByRole('button', { name: /Yes/ }).click();
  must((await page.getByTestId('risk-result').innerText()).startsWith('Let through'), 'a good answer did not lower the risk');
  await example('A digital arrest scam');
  await page.getByRole('group', { name: /Do you know this person/ }).getByRole('button', { name: /Yes/ }).click();
  must((await page.getByTestId('risk-result').innerText()).startsWith('Blocked'), 'a coached answer released a scam');
});

await test('the money flow loops until it is paused', async (page) => {
  await page.goto(URL_ + '/graph');
  const steps = new Set();
  for (let i = 0; i < 16; i += 1) { steps.add((await page.locator('.tg-step').innerText()).slice(0, 6)); await page.waitForTimeout(500); }
  must(steps.size >= 3, 'the flow did not keep moving');
  await page.getByRole('button', { name: 'Pause money flow' }).click();
  must(await page.locator('.tg-step').innerText() === '', 'the flow did not pause');
});

await browser.close();
console.log(failed ? failed + ' failed' : 'All passed');
process.exit(failed ? 1 : 0);
