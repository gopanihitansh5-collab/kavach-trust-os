#!/usr/bin/env node
/**
 * Record the Kavach Trust Graph demo video (CDP screencast → ffmpeg).
 *
 *   node demo/record_trust_graph.mjs \
 *     --ui http://127.0.0.1:3000 --api http://127.0.0.1:8000 \
 *     --out demo/kavach-trust-graph-demo.mp4
 *
 * Requires:
 *   - FastAPI on :8000 and the Next.js UI on :3000 (next start, production build)
 *   - playwright-core (repo root devDependency) + Chrome (KAVACH_CHROME_PATH or --chrome)
 *   - ffmpeg on PATH (system ffmpeg is fine; Playwright's own ffmpeg is not needed)
 *
 * What it does, for real:
 *   1. resets + seeds the 6-case demo portfolio through the live API;
 *   2. records the screen through the Chrome DevTools screencast (JPEG frames);
 *   3. drives the product with a visible cursor: /graph (ring inspect, search a
 *      payee, replay money flow, filters), case focus mode, Trust Operations
 *      (open the same case → network evidence → Open in Trust Graph), /judge;
 *   4. title / problem / closing cards are rendered in the same tab so they are
 *      part of the recording;
 *   5. writes the frames + concat list to demo/frames/, encodes H.264 mp4 at
 *      1440x900 / 30 fps, and saves demo/poster.png + demo/recording.json.
 *
 * Everything on screen comes from the live synthetic demo. No secrets, no keys.
 */
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const require = createRequire(import.meta.url);
const argv = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = argv.indexOf("--" + name);
  return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[i + 1] : fallback;
};
const UI = opt("ui", "http://127.0.0.1:3000");
const API = opt("api", "http://127.0.0.1:8000");
const OUT = path.resolve(ROOT, opt("out", "demo/kavach-trust-graph-demo.mp4"));
const FRAMES = path.join(__dirname, "frames");
const POSTER = path.join(__dirname, "poster.png");
const META = path.join(__dirname, "recording.json");
const W = 1440, H = 900;

function chromePath() {
  const candidates = [
    opt("chrome", ""), process.env.KAVACH_CHROME_PATH || "",
    path.join(process.env.HOME || "", ".hermes/tools/chromium-1254/chrome-linux64/chrome"),
    "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium", "/usr/bin/chromium-browser",
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  ].filter(Boolean);
  return candidates.find((c) => existsSync(c)) || null;
}
const exe = chromePath();
if (!exe) { console.error("No Chrome binary found (KAVACH_CHROME_PATH or --chrome)."); process.exit(2); }
const pw = [path.join(ROOT, "node_modules", "playwright-core"), path.join(ROOT, ".qa", "node_modules", "playwright-core")].find((c) => existsSync(c));
if (!pw) { console.error("playwright-core not installed — run: npm ci (repo root)"); process.exit(2); }
const { chromium } = require(pw);
const FFMPEG = process.env.FFMPEG || "ffmpeg";

const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const T0 = Date.now();
const log = (m) => console.log(`[record ${((Date.now() - T0) / 1000).toFixed(1)}s] ` + m);

/* ------------------------------------------------------------------ API prep */
async function api(pathname, init) {
  const r = await fetch(API + pathname, init);
  if (!r.ok) throw new Error("API " + pathname + " -> HTTP " + r.status);
  return r.json();
}
log("resetting + seeding the demo portfolio");
await api("/api/demo/reset", { method: "POST" }).catch(() => {});
const seeded = await api("/api/demo/seed", { method: "POST" });
const cases = await api("/api/cases?limit=50&status=all");
const blocked = (cases.cases || []).find((c) => c.status === "blocked" && c.payee_vpa === "rbi.safe.acct9@okaxis")
  || (cases.cases || []).find((c) => c.status === "blocked") || (cases.cases || [])[0];
if (!blocked) throw new Error("no cases after seed");
const CASE_ID = blocked.case_id;
const CASE_PAYEE = blocked.payee_name || blocked.payee_vpa;
log(`portfolio: ${seeded.created} cases · focus case ${CASE_ID} (${CASE_PAYEE})`);

/* ------------------------------------------------------------------ cards */
const cardHtml = (kicker, title, lede, foot, accent = "#18b6a4") => `<!doctype html><html><head><meta charset="utf-8"><style>
  *{box-sizing:border-box;margin:0;padding:0}
  html,body{width:${W}px;height:${H}px;overflow:hidden}
  body{background:radial-gradient(900px 520px at 12% -10%, rgba(24,182,164,.28), transparent 60%), radial-gradient(900px 520px at 104% 108%, rgba(229,163,59,.18), transparent 55%), #101b2b; color:#e8edf5; font-family:Inter,"Segoe UI",system-ui,-apple-system,sans-serif; display:flex; flex-direction:column; justify-content:center; padding:76px 88px; gap:26px}
  .brand{display:flex; align-items:center; gap:14px; font-weight:700; letter-spacing:.14em; font-size:15px; color:#fff}
  .mark{width:36px;height:36px;border-radius:10px;background:${accent};color:#101b2b;display:flex;align-items:center;justify-content:center;font-size:18px;font-weight:800}
  .brand small{font-weight:500; letter-spacing:.2em; color:#2dd4bf; font-size:11px}
  .kicker{font-family:"Spline Sans Mono",ui-monospace,Menlo,monospace; font-size:12px; letter-spacing:.18em; text-transform:uppercase; color:#2dd4bf}
  h1{font-size:50px; line-height:1.08; letter-spacing:-.025em; font-weight:700; color:#fff; max-width:1000px}
  h1 em{font-style:normal; color:${accent}}
  p.lede{font-size:19px; line-height:1.55; color:#a9b6c9; max-width:940px}
  .foot{margin-top:10px; padding-top:18px; border-top:1px solid #24344e; font-size:13px; color:#7d8da5; display:flex; justify-content:space-between; gap:18px}
  .stats{display:flex; gap:14px; flex-wrap:wrap}
  .stat{padding:14px 18px; border-radius:12px; background:#17253b; border:1px solid #24344e}
  .stat b{display:block; font-size:26px; color:#fff; letter-spacing:-.02em}
  .stat span{font-size:12px; color:#8fa1b8}
</style></head><body>
  <div class="brand"><span class="mark">✓</span><span>KAVACH <small>TRUST OS</small></span></div>
  <div class="kicker">${kicker}</div>
  <h1>${title}</h1>
  <p class="lede">${lede}</p>
  <div class="foot"><span>${foot}</span><span>Paytm Build for India AI Hackathon · 20 Dec 2026</span></div>
</body></html>`;

/* ------------------------------------------------------------------ browser + screencast */
rmSync(FRAMES, { recursive: true, force: true });
mkdirSync(FRAMES, { recursive: true });
mkdirSync(path.dirname(OUT), { recursive: true });

const browser = await chromium.launch({ executablePath: exe, headless: true, args: ["--disable-gpu", "--no-first-run", "--hide-scrollbars", "--force-device-scale-factor=1"] });
const context = await browser.newContext({ viewport: { width: W, height: H } });
context.setDefaultTimeout(6000);
const page = await context.newPage();
page.setDefaultNavigationTimeout(30000);
const errors = [];
page.on("pageerror", (e) => errors.push("pageerror: " + e.message.slice(0, 160)));

await page.addInitScript(() => {
  const add = () => {
    if (document.getElementById("__kvCursor")) return;
    const d = document.createElement("div");
    d.id = "__kvCursor";
    d.style.cssText = "position:fixed;left:-50px;top:-50px;width:20px;height:20px;margin:-10px 0 0 -10px;border-radius:50%;border:2px solid #2dd4bf;background:rgba(45,212,191,.30);box-shadow:0 0 0 5px rgba(45,212,191,.14);pointer-events:none;z-index:2147483647;transition:left .22s cubic-bezier(.2,.7,.2,1), top .22s cubic-bezier(.2,.7,.2,1), transform .09s ease-out, background .12s;";
    document.documentElement.appendChild(d);
    window.addEventListener("mousemove", (e) => { d.style.left = e.clientX + "px"; d.style.top = e.clientY + "px"; }, true);
    window.addEventListener("mousedown", () => { d.style.transform = "scale(.7)"; d.style.background = "rgba(45,212,191,.65)"; d.style.boxShadow = "0 0 0 10px rgba(45,212,191,.18)"; }, true);
    window.addEventListener("mouseup", () => { d.style.transform = "scale(1)"; d.style.background = "rgba(45,212,191,.30)"; d.style.boxShadow = "0 0 0 5px rgba(45,212,191,.14)"; }, true);
  };
  if (document.documentElement) add(); else window.addEventListener("DOMContentLoaded", add);
});

const cdp = await context.newCDPSession(page);
const frames = [];
let recording = false;
cdp.on("Page.screencastFrame", (f) => {
  if (recording) frames.push({ t: f.metadata.timestamp, data: f.data });
  cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {});
});
await cdp.send("Page.startScreencast", { format: "jpeg", quality: 72, maxWidth: W, maxHeight: H, everyNthFrame: 1 });
recording = true;

const scenes = [];
let currentScene = null;
let currentStart = 0;
function beginScene(name) {
  if (currentScene) currentScene.seconds = Math.round((Date.now() - currentStart) / 100) / 10;
  currentScene = { name, seconds: 0 };
  scenes.push(currentScene);
  currentStart = Date.now();
  log("scene · " + name);
}
function closeScene() {
  if (currentScene) currentScene.seconds = Math.round((Date.now() - currentStart) / 100) / 10;
  currentScene = null;
}

async function moveTo(x, y, steps = 1, dur = 420) {
  try { await page.mouse.move(x, y, { steps }); } catch (e) { /* noop */ }
  await pause(dur);
}
async function hoverClick(locator, { hold = 700, settle = 220 } = {}) {
  if (!(await locator.count())) { log("hoverClick: not found — skipping"); return false; }
  let pos = null;
  try {
    pos = await locator.first().evaluate((el) => {
      el.scrollIntoView({ block: "center", inline: "center" });
      const r = el.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    }, { timeout: 4000 });
  } catch (e) { pos = null; }
  if (!pos) { log("hoverClick: no position — skipping"); return false; }
  await moveTo(pos.x, pos.y);
  await pause(settle);
  try { await locator.first().click({ timeout: 4000, force: true, noWaitAfter: true }); } catch (e) { log("hoverClick: click failed " + String(e.message).slice(0, 80)); }
  await pause(hold);
  return true;
}
async function sceneCard(name, html, seconds) {
  beginScene(name);
  await page.setContent(html, { waitUntil: "domcontentloaded" });
  if (!recording) recording = true;
  await pause(seconds * 1000);
}

/* ------------------------------------------------------------------ scenes */
try {
  /* 1 · title */
  await sceneCard(
    "Title card",
    cardHtml(
      "Trust Graph · the fraud network behind every UPI payment",
      "Every payment is a node.<br><em>Fraud lives in the edges.</em>",
      "Kavach checks the <em>why</em> of a UPI payment before the money leaves — and shows the ring behind it: shared handsets, mule hubs, cash-out points, and the one unreported account the graph catches.",
      "Synthetic demo data · no real funds move · 189 tests passing"
    ),
    5.5
  );

  /* 2 · problem */
  await sceneCard(
    "Problem card",
    cardHtml(
      "The problem",
      "Her PIN is right. Her OTP is right. <em>She is the one approving the payment.</em>",
      "A “CBI officer” tells a 67-year-old she is under digital arrest and must transfer ₹48,000 to a “safe custody” account. Every existing check passes — who is paying is fine. The question is <em>why</em>.",
      "₹805 cr reported UPI fraud losses, FY26 to Nov · docs/CASE_STUDY.md",
      "#e5a33b"
    ),
    8.5
  );

  /* 3 · Trust Graph explorer */
  beginScene("Trust Graph · network view");
  await page.goto(UI + "/graph", { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForSelector("canvas", { timeout: 60000 });
  await pause(2500);
  // sweep the pointer across the network
  await moveTo(520, 470);
  await moveTo(760, 520);
  await moveTo(640, 380);
  await pause(500);
  // inspect ring 1
  const inspect = page.locator("button:has-text('Inspect ring')").first();
  await hoverClick(inspect, { hold: 1500 });
  await moveTo(640, 300);
  await moveTo(700, 520);
  await pause(500);

  /* 4 · search → payee file */
  beginScene("Trust Graph · select a payee hub");
  const search = page.locator("input[placeholder*='Search'], input[type='search'], input[aria-label*='Search']").first();
  await hoverClick(search, { hold: 250, settle: 180 });
  await search.fill("");
  await search.type("Safe Custody", { delay: 65 });
  await pause(350);
  await page.keyboard.press("Enter");
  await pause(1600);
  await moveTo(1150, 560);
  await moveTo(1120, 420);
  await moveTo(1160, 640);
  await pause(550);

  /* 5 · replay money flow */
  beginScene("Trust Graph · replay money flow");
  const replay = page.locator("button:has-text('Replay')").first();
  await hoverClick(replay, { hold: 5200 });
  await moveTo(640, 420);
  await pause(500);
  // filter chips
  const rings = page.locator(".tg-seg button:has-text('Rings')").first();
  await hoverClick(rings, { hold: 750 });
  const allBtn = page.locator(".tg-seg button:has-text('All')").first();
  await hoverClick(allBtn, { hold: 650 });

  /* 6 · case focus mode */
  beginScene("Trust Graph · case focus mode");
  await page.goto(UI + "/graph?case=" + encodeURIComponent(CASE_ID), { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForSelector("canvas", { timeout: 60000 });
  await pause(2200);
  await moveTo(1120, 420);
  await moveTo(1150, 560);
  await moveTo(700, 420);
  await pause(700);

  /* 7 · Trust Operations case file via the graph link */
  beginScene("Trust Operations · open the case");
  const opsLink = page.locator("a:has-text('Open in Trust Operations'), a:has-text('Open the full network')").first();
  await hoverClick(opsLink, { hold: 1400, settle: 200 }).catch(async () => {
    await page.goto(UI + "/", { waitUntil: "domcontentloaded" });
    await pause(2000);
  });
  await page.waitForSelector('[data-testid="case-row"]', { timeout: 60000 });
  await pause(1000);
  // open the blocked digital-arrest case row
  const row = page.locator('[data-testid="case-row"][data-case-id="' + CASE_ID + '"]').first();
  const target = (await row.count()) ? row : page.locator('[data-testid="case-row"]').first();
  await hoverClick(target, { hold: 1300 });

  /* 8 · network evidence + back to the graph */
  beginScene("Trust Operations · network evidence");
  const trustPanel = page.locator("#trust-panel");
  if (await trustPanel.count()) {
    await trustPanel.scrollIntoViewIfNeeded();
    await pause(450);
    const link2 = page.locator("#trust-panel a:has-text('Open in Trust Graph')").first();
    if (await link2.count()) {
      const b = await link2.boundingBox();
      if (b) { await moveTo(b.x + b.width / 2, b.y + b.height / 2); await pause(900); }
      await hoverClick(link2, { hold: 1400, settle: 200 });
      await page.waitForSelector("canvas", { timeout: 60000 });
      await pause(1800);
      await moveTo(700, 430);
      await pause(600);
    }
  }

  /* 9 · judge & proof */
  beginScene("Judge & proof");
  await page.goto(UI + "/judge", { waitUntil: "domcontentloaded", timeout: 60000 });
  await pause(1600);
  await moveTo(640, 420);
  await page.mouse.wheel(0, 520);
  await pause(800);
  await page.mouse.wheel(0, 480);
  await pause(800);
  await moveTo(660, 380);

  /* 10 · closing card */
  await sceneCard(
    "Closing card",
    cardHtml(
      "What the graph sees that a single payment cannot",
      "Three rings. One unreported shell caught in the edges.<br><em>One cash-out point serving two rings.</em>",
      "Kavach doesn’t slow down every payment. It asks the one question that matters — and reads the network behind it.",
      "Synthetic data only · github.com/gopanihitansh5-collab/kavach"
    ),
    6.5
  );
} catch (err) {
  console.error("[record] scene error:", err && err.message ? err.message : err);
  errors.push("scene: " + (err && err.message ? err.message : String(err)));
} finally {
  recording = false;
  closeScene();
  await pause(300);
  await browser.close();
}

/* ------------------------------------------------------------------ encode */
const totalSec = frames.length ? Math.max(1, frames[frames.length - 1].t - frames[0].t) : 0;
log(`captured ${frames.length} frames over ${totalSec.toFixed(1)} s`);
if (!frames.length) { console.error("no frames captured"); process.exit(1); }

const listLines = [];
frames.forEach((f, i) => {
  const file = String(i).padStart(5, "0") + ".jpg";
  writeFileSync(path.join(FRAMES, file), Buffer.from(f.data, "base64"));
  const next = frames[i + 1];
  const dt = next ? Math.max(1 / 30, next.t - f.t) : 0.5;
  listLines.push(`file '${file}'`);
  listLines.push(`duration ${dt.toFixed(3)}`);
});
// concat demuxer quirk: repeat the last frame so its duration counts
listLines.push(`file '${String(frames.length - 1).padStart(5, "0")}.jpg'`);
writeFileSync(path.join(FRAMES, "list.txt"), listLines.join("\n"));

const args = ["-y", "-f", "concat", "-safe", "0", "-i", path.join(FRAMES, "list.txt"), "-vf", "fps=30,format=yuv420p", "-c:v", "libx264", "-preset", "medium", "-crf", "21", "-movflags", "+faststart", "-an", OUT];
log("ffmpeg " + args.join(" "));
const ff = spawnSync(FFMPEG, args, { encoding: "utf8" });
if (ff.status !== 0) { console.error(ff.stderr.slice(-800)); process.exit(1); }

// poster: the middle frame
const mid = frames[Math.floor(frames.length * 0.32)];
writeFileSync(POSTER, Buffer.from(mid.data, "base64"));
writeFileSync(META, JSON.stringify({
  recorded_at: new Date().toISOString(),
  ui: UI, api: API, case_id: CASE_ID, payee: CASE_PAYEE,
  size: [W, H], fps: 30, frames: frames.length, duration_s: Math.round(totalSec * 10) / 10,
  file: path.relative(ROOT, OUT), bytes: statSync(OUT).size,
  scenes: scenes.filter((s) => s.name && s.seconds >= 0),
  errors,
}, null, 2));
log(`wrote ${path.relative(ROOT, OUT)} (${(statSync(OUT).size / 1e6).toFixed(1)} MB, ${totalSec.toFixed(1)} s) + poster.png + recording.json`);
if (errors.length) { console.error("errors during recording:", errors); process.exitCode = 1; }
