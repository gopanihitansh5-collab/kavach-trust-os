#!/usr/bin/env node
/**
 * Capture current screenshots of the deployed Kavach UI for the README.
 *
 *   node scripts/capture_readme_screens.mjs [--url https://kavach-trust-os.vercel.app]
 *
 * Uses real Chrome through playwright-core, waits for client data to arrive, and
 * re-seeds the demo portfolio afterwards so the 6-case showcase is left intact.
 */
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';

const arg = (name, fallback) => { const i = process.argv.indexOf('--' + name); return i > 0 ? process.argv[i + 1] : fallback; };
const URL_ = arg('url', 'https://kavach-trust-os.vercel.app').replace(/\/$/, '');
const OUT = arg('out', 'docs/screenshots/readme');
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const api = (path, body) => fetch(URL_ + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) }).then((r) => r.json());

async function open(path, viewport = { width: 1440, height: 900 }) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  await page.goto(URL_ + path, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1800);
  return { context, page };
}

async function shot(name, path, setup, viewport) {
  const { context, page } = await open(path, viewport);
  try {
    if (setup) await setup(page);
    await page.waitForTimeout(900);
    await page.screenshot({ path: `${OUT}/${name}.png` });
    console.log('captured ' + name + ' ← ' + path);
  } finally {
    await context.close();
  }
}

await api('/api/demo/seed');

await shot('01-landing', '/', async (page) => {
  await page.locator('#run-outcome').waitFor({ timeout: 15000 }).catch(() => {});
  await page.evaluate(() => window.scrollTo(0, 0));
});

await shot('02-judge', '/judge');

await shot('04-ops', '/ops', async (page) => {
  await page.locator('#attention-queue, main').first().waitFor().catch(() => {});
});

const cases = await fetch(URL_ + '/api/cases?limit=50&status=held').then((r) => r.json()).catch(() => ({ cases: [] }));
const held = (cases.cases || [])[0];
await shot('05-case-desk', held ? '/cases?case=' + held.case_id : '/cases', async (page) => {
  await page.locator('#case-payee').waitFor({ timeout: 15000 }).catch(() => {});
});

await shot('06-trust-graph', '/graph');
await shot('07-governance', '/governance');

/* Customer flow runs last because it adds a case to the portfolio; re-seed afterwards. */
await shot('03-customer-decision', '/customer', async (page) => {
  await page.getByTestId('scenario-digital_arrest').click();
  await page.getByTestId('pay-btn').click();
  await page.getByTestId('reply-input').waitFor();
  for (let i = 0; i < 5 && !(await page.getByTestId('decision-screen').count()); i += 1) {
    const box = page.getByTestId('reply-input');
    if (!(await box.isEnabled())) {
      await page.waitForFunction(() => !document.querySelector('#reply-input')?.disabled || document.querySelector('[data-testid=decision-screen]'));
    }
    if (await page.getByTestId('decision-screen').count()) break;
    await page.locator('.cx-quickbtn').first().click();
    await page.waitForFunction((n) => document.querySelectorAll('.ph-msg.is-kavach:not(.ph-dots)').length > n || document.querySelector('[data-testid=decision-screen]'), i);
  }
  await page.getByTestId('decision-screen').waitFor({ timeout: 20000 }).catch(() => {});
});

await shot('08-customer-mobile', '/customer', async (page) => {
  await page.getByTestId('scenario-digital_arrest').click().catch(() => {});
}, { width: 390, height: 844 });

await browser.close();
await api('/api/demo/seed');
console.log('done; demo re-seeded');
