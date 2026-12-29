// Draws the comparison pictures from the pages of compare/run.mjs and the results.json of compare/measure.mjs.
// Usage: node compare/picture.mjs <dir of run.mjs> [<where the pictures go, compare/results by default>]
// phone.png / phone-narrow.png and desktop.png show the typical run of each side; all-runs.png shows every run, so nothing is hidden.
import { chromium } from "playwright-core";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { launch } from "../lib/browser.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const dir = process.argv[2] && path.resolve(process.argv[2]);
if (!dir) { console.error("usage: node compare/picture.mjs <dir of run.mjs> [<out>]"); process.exit(2); }
const out = path.resolve(process.argv[3] || path.join(here, "results"));
const { typical, runs } = JSON.parse(fs.readFileSync(path.join(dir, "results.json"), "utf8"));
const names = Object.keys(runs);
const TASKS = [["shop", "A shop page"], ["tool", "A tip calculator"], ["article", "An article"], ["dashboard", "An orders dashboard"], ["search", "Search results"], ["checkout", "A checkout"]];
const SIDES = [["raw", "Plain Claude"], ["ux", "Claude with this plugin"]];
const PHONE = { viewport: { width: 390, height: 664 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const DESK = { viewport: { width: 1440, height: 900 } };

const browser = await launch(chromium);
const pics = {};
async function shoot(name, kind, options) {
  const ctx = await browser.newContext(options);
  const p = await ctx.newPage();
  await p.goto(pathToFileURL(path.join(dir, name, "index.html")).href);
  await p.waitForTimeout(1200);
  pics[`${name}.${kind}`] = `data:image/png;base64,${(await p.screenshot()).toString("base64")}`;
  await ctx.close();
}
const jobs = [...names.map((n) => () => shoot(n, "phone", PHONE)), ...Object.values(typical).map((n) => () => shoot(n, "desk", DESK))];
await Promise.all([1, 2, 3].map(async () => { for (let j = jobs.shift(); j; j = jobs.shift()) await j(); }));

const css = `*{box-sizing:border-box;margin:0}body{font:600 22px "Segoe UI",system-ui,sans-serif;color:#1c2126;background:#fff;padding:28px}
.pairs{display:grid;gap:44px}.wide{grid-template-columns:repeat(3,1fr)}h2{font-size:30px;margin-bottom:14px}.pair{display:grid;grid-template-columns:1fr 1fr;gap:20px}
figure{display:flex;flex-direction:column;gap:10px}figcaption{display:flex;align-items:center;min-height:34px}
.raw figcaption{color:#59636e}.ux figcaption{color:#0b5cad}img{display:block;width:100%;border:2px solid #b7bfc8;border-radius:14px}.ux img{border-color:#0b5cad}`;
const pair = (task, title, kind) => `<section><h2>${title}</h2><div class="pair">${SIDES.map(([s, label]) => `<figure class="${s}"><figcaption>${label}</figcaption><img src="${pics[`${typical[`${task}-${s}`]}.${kind}`]}"></figure>`).join("")}</div></section>`;

async function draw(file, width, scale, body) {
  const ctx = await browser.newContext({ viewport: { width, height: 400 }, deviceScaleFactor: scale });
  const p = await ctx.newPage();
  await p.setContent(`<style>${css}</style>${body}`, { waitUntil: "load" });
  await p.screenshot({ path: path.join(out, file), fullPage: true });
  await ctx.close();
}
fs.mkdirSync(out, { recursive: true });
await draw("phone.png", 1900, 1, `<div class="pairs wide">${TASKS.map(([t, h]) => pair(t, h, "phone")).join("")}</div>`);
await draw("phone-narrow.png", 760, 1, `<div class="pairs">${TASKS.map(([t, h]) => pair(t, h, "phone")).join("")}</div>`);
await draw("desktop.png", 1500, 1, `<div class="pairs">${TASKS.map(([t, h]) => pair(t, h, "desk")).join("")}</div>`);
await draw("all-runs.png", 996, 1, `<div class="pairs">${TASKS.map(([t, h]) => `<section><h2>${h}</h2>${SIDES.map(([s, label]) => `<figure class="${s}"><figcaption>${label}, every run</figcaption><div style="display:grid;grid-template-columns:repeat(3,300px);gap:20px">${names.filter((n) => n.startsWith(`${t}-${s}-`)).map((n) => `<img src="${pics[`${n}.phone`]}">`).join("")}</div></figure>`).join("<br>")}</section>`).join("")}</div>`);
await browser.close();

// the pages and the numbers themselves, so that a reader can open and measure them again
for (const n of names) {
  fs.mkdirSync(path.join(out, "pages", n), { recursive: true });
  fs.copyFileSync(path.join(dir, n, "index.html"), path.join(out, "pages", n, "index.html"));
}
fs.copyFileSync(path.join(dir, "results.json"), path.join(out, "results.json"));
console.log(`pictures, pages and results.json in ${out}`);
