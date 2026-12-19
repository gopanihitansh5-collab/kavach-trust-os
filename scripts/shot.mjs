#!/usr/bin/env node
/**
 * Screenshot helper for visual QA (playwright-core + local Chrome for Testing).
 *
 *   node scripts/shot.mjs --url http://127.0.0.1:3000/graph --out .tmp/graph.png --w 1440 --h 900 --wait 2500
 *
 * Reads KAVACH_CHROME_PATH or --chrome; falls back to the Hermes chromium build.
 * Captures console errors and page errors and prints them.
 */
import { createRequire } from "node:module";
import { existsSync, mkdirSync } from "node:fs";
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
const url = opt("url", "http://127.0.0.1:3000/graph");
const out = opt("out", path.join(ROOT, ".tmp", "shot.png"));
const W = Number(opt("w", "1440"));
const H = Number(opt("h", "900"));
const wait = Number(opt("wait", "2800"));
const full = argv.includes("--full");
const dpr = Number(opt("dpr", "1"));

function chromePath() {
  const candidates = [
    opt("chrome", ""), process.env.KAVACH_CHROME_PATH || "",
    path.join(process.env.HOME || "", ".hermes/tools/chromium-1254/chrome-linux64/chrome"),
    "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium", "/usr/bin/chromium-browser",
  ].filter(Boolean);
  return candidates.find((c) => existsSync(c)) || null;
}
const exe = chromePath();
if (!exe) { console.error("no chrome binary"); process.exit(1); }
const candidates = [
  path.join(ROOT, "node_modules", "playwright-core"),
  path.join(ROOT, ".qa", "node_modules", "playwright-core"),
];
const pw = candidates.find((c) => existsSync(c));
if (!pw) { console.error("playwright-core not installed (npm ci at repo root)"); process.exit(1); }
const { chromium } = require(pw);

mkdirSync(path.dirname(out), { recursive: true });
const browser = await chromium.launch({ executablePath: exe, headless: true, args: ["--disable-gpu", "--no-first-run", "--hide-scrollbars", "--force-device-scale-factor=" + dpr] });
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: dpr });
const errors = [];
page.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text()); });
page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
page.on("requestfailed", (r) => errors.push("requestfailed: " + r.url() + " " + (r.failure()?.errorText || "")));
const resp = await page.goto(url, { waitUntil: "networkidle", timeout: 45000 }).catch((e) => { errors.push("goto: " + e.message); return null; });
if (opt("selector", "")) { await page.waitForSelector(opt("selector", ""), { timeout: Number(opt("seltimeout", "45000")) }).catch((e) => errors.push("selector: " + e.message)); }
await page.waitForTimeout(wait);
await page.screenshot({ path: out, fullPage: full });
const title = await page.title().catch(() => "");
console.log(JSON.stringify({ url, status: resp ? resp.status() : null, title, out, bytes: existsSync(out) ? require("node:fs").statSync(out).size : 0, errors }, null, 1));
await browser.close();
