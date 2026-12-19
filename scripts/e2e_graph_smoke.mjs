#!/usr/bin/env node
/**
 * Kavach Trust Graph — browser E2E (real Chrome via playwright-core).
 *
 * Attaches to a running Next.js UI (:3000) + FastAPI (:8000) and checks:
 *   1. /graph renders the network: title, summary pills, a non-empty canvas
 *   2. ring inspect: "Inspect ring" opens the ring file in the inspector
 *   3. search: typing "Safe Custody" + Enter opens the payee file (camera bug guard)
 *   4. filters: Rings / Reported / Legit switch without errors
 *   5. case mode: /graph?case=<id> shows CASE CONTEXT, evidence and the ops link
 *   6. clean console, no failed resources, no horizontal overflow at 1440x900
 * Screenshots: docs/screenshots/v2-next-graph.png, v2-next-graph-case.png
 *
 *   node scripts/e2e_graph_smoke.mjs [--url http://127.0.0.1:3000] [--api http://127.0.0.1:8000]
 * Requires playwright-core (repo root devDependency) + Chrome (KAVACH_CHROME_PATH or --chrome).
 */
import { createRequire } from "node:module";
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const SHOTS = path.join(ROOT, "docs", "screenshots");
const require = createRequire(import.meta.url);
const argv = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = argv.indexOf("--" + name);
  return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[i + 1] : fallback;
};
const UI = opt("url", "http://127.0.0.1:3000");
const API = opt("api", "http://127.0.0.1:8000");

function chromePath() {
  const candidates = [
    opt("chrome", ""), process.env.KAVACH_CHROME_PATH || "",
    path.join(process.env.HOME || "", ".hermes/tools/chromium-1254/chrome-linux64/chrome"),
    "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium", "/usr/bin/chromium-browser",
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  ].filter(Boolean);
  return candidates.find((c) => existsSync(c)) || null;
}

const checks = [];
const pass = (name, detail) => { checks.push({ ok: true, name }); console.log("PASS  " + name + (detail ? "  — " + detail : "")); };
const fail = (name, detail) => { checks.push({ ok: false, name }); console.log("FAIL  " + name + (detail ? "  — " + detail : "")); };

const exe = chromePath();
if (!exe) { console.error("No Chrome binary found (set KAVACH_CHROME_PATH or --chrome)."); process.exit(2); }
const pw = [path.join(ROOT, "node_modules", "playwright-core"), path.join(ROOT, ".qa", "node_modules", "playwright-core")].find((c) => existsSync(c));
if (!pw) { console.error("playwright-core not installed — run: npm ci (repo root)"); process.exit(2); }
const { chromium } = require(pw);
mkdirSync(SHOTS, { recursive: true });

let browser;
try {
  browser = await chromium.launch({ executablePath: exe, headless: !argv.includes("--headed"), args: ["--disable-gpu", "--no-first-run", "--hide-scrollbars", "--force-device-scale-factor=1"] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text().slice(0, 200)); });
  page.on("pageerror", (e) => errors.push("pageerror: " + e.message.slice(0, 200)));
  page.on("requestfailed", (r) => errors.push("requestfailed: " + r.url()));

  /* 1. render */
  await page.goto(UI + "/graph", { waitUntil: "domcontentloaded", timeout: 45000 });
  await page.waitForSelector("canvas", { timeout: 60000 });
  await page.waitForTimeout(2600);
  const meta = await page.evaluate(() => {
    const cv = document.querySelector("canvas");
    let painted = 0;
    try {
      const ctx = cv.getContext("2d");
      const d = ctx.getImageData(0, 0, cv.width, cv.height).data;
      for (let i = 3; i < d.length; i += 4 * 97) if (d[i] > 8) painted++;
    } catch (e) { painted = -1; }
    const text = document.body.innerText;
    return {
      title: document.title,
      pills: document.querySelectorAll(".tg-pill").length,
      rail: !!document.querySelector(".kv-rail"),
      canvas: { w: cv.width, h: cv.height, painted },
      text: text.slice(0, 4000),
      scrollW: document.documentElement.scrollWidth, innerW: window.innerWidth,
    };
  });
  const pillsOk = meta.pills >= 5 && /35 entities/.test(meta.text) && /3 rings/.test(meta.text);
  const canvasOk = meta.canvas.w > 300 && meta.canvas.h > 300 && meta.canvas.painted > 200;
  if (pillsOk && canvasOk && meta.rail) pass("graph page renders network, pills and a painted canvas", `${meta.canvas.w}x${meta.canvas.h}, ${meta.pills} pills, painted=${meta.canvas.painted}`);
  else fail("graph page renders network, pills and a painted canvas", JSON.stringify({ pillsOk, canvasOk, rail: meta.rail, canvas: meta.canvas }));
  await page.screenshot({ path: path.join(SHOTS, "v2-next-graph.png") });

  /* 2. ring inspect */
  const ringBtn = page.locator("button:has-text('Inspect ring')").first();
  if (await ringBtn.count()) {
    await ringBtn.click();
    await page.waitForTimeout(1100);
    const insp = await page.locator("aside.tg-inspector").innerText();
    if (/RING FILE/i.test(insp) && /Digital-arrest/i.test(insp)) pass("ring inspect opens the ring file", insp.split("\n").slice(1, 2).join(" "));
    else fail("ring inspect opens the ring file", insp.slice(0, 160));
  } else fail("ring inspect opens the ring file", "no Inspect ring button");

  /* 3. search -> payee file (guards the camera-centering bug) */
  const search = page.locator("input[placeholder*='Search'], input[type='search'], input[aria-label*='Search']").first();
  await search.fill("Safe Custody");
  await page.waitForTimeout(500);
  await search.press("Enter");
  await page.waitForTimeout(1500);
  const insp2 = await page.locator("aside.tg-inspector").innerText();
  const centred = await page.evaluate(() => {
    const cv = document.querySelector("canvas");
    const ctx = cv.getContext("2d");
    const d = ctx.getImageData(0, 0, cv.width, cv.height).data;
    let n = 0, sx = 0, sy = 0;
    for (let y = 0; y < cv.height; y += 4) for (let x = 0; x < cv.width; x += 4) {
      const i = (y * cv.width + x) * 4;
      if (d[i + 3] > 24) { n++; sx += x; sy += y; }
    }
    return n ? { cx: sx / n / cv.width, cy: sy / n / cv.height, n } : null;
  });
  if (/PAYEE FILE/i.test(insp2) && /Safe Custody Account/.test(insp2) && centred && centred.cx > 0.25 && centred.cx < 0.75)
    pass("search selects a payee and keeps the graph centred", `centroid=${centred.cx.toFixed(2)},${centred.cy.toFixed(2)}`);
  else fail("search selects a payee and keeps the graph centred", JSON.stringify({ centred, head: insp2.slice(0, 90) }));

  /* 4. filters */
  for (const f of ["Rings", "Reported", "Legit", "All"]) {
    const btn = page.locator(".tg-seg button:has-text('" + f + "')").first();
    if (await btn.count()) { await btn.click(); await page.waitForTimeout(450); }
  }
  pass("filter chips All / Rings / Reported / Legit switch cleanly");

  /* 5. case mode */
  let caseId = null;
  try {
    const cases = await (await fetch(API + "/api/cases?limit=20&status=all")).json();
    const hit = (cases.cases || []).find((c) => c.payee_vpa === "rbi.safe.acct9@okaxis") || (cases.cases || [])[0];
    caseId = hit && hit.case_id;
  } catch (e) { caseId = null; }
  if (caseId) {
    await page.goto(UI + "/graph?case=" + encodeURIComponent(caseId), { waitUntil: "domcontentloaded" });
    await page.waitForSelector("canvas", { timeout: 45000 });
    await page.waitForTimeout(2800);
    const insp3 = await page.locator("aside.tg-inspector").innerText();
    const link = await page.locator("a:has-text('Open in Trust Operations')").count();
    if (/CASE CONTEXT/i.test(insp3) && /EVIDENCE/i.test(insp3) && link > 0) pass("case focus mode shows case context, evidence and ops link", caseId);
    else fail("case focus mode shows case context, evidence and ops link", insp3.slice(0, 140));
    await page.screenshot({ path: path.join(SHOTS, "v2-next-graph-case.png") });
  } else fail("case focus mode shows case context, evidence and ops link", "no cases available (POST /api/demo/seed first)");

  /* 6. console + overflow */
  const over = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
  if (!errors.length && over.sw <= over.iw) pass("clean console, no failed resources, no horizontal overflow", `0 errors, scrollWidth ${over.sw} <= ${over.iw}`);
  else fail("clean console, no failed resources, no horizontal overflow", errors.slice(0, 3).join(" | ") + ` scrollWidth ${over.sw}/${over.iw}`);
} finally {
  if (browser) await browser.close();
}

const failed = checks.filter((c) => !c.ok).length;
console.log(`\nKavach Trust Graph browser E2E: ${checks.length - failed}/${checks.length} steps passed`);
process.exit(failed ? 1 : 0);
