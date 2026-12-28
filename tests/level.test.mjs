import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { chromium } from "playwright-core";
import { scoreSet, devices } from "../lib/level.mjs";
import { launch, openPage, shut } from "../lib/browser.mjs";

const src = fs.readFileSync(new URL("../lib/level.mjs", import.meta.url), "utf8");
const collect = src.slice(src.indexOf("function levelCollect"), src.indexOf("// end levelCollect"));
let browser;
before(async () => { browser = await launch(chromium); });
after(() => shut(browser));

async function measure(html) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 664 } });
  const p = await openPage(ctx);
  await p.setContent(html);
  await p.evaluate(() => document.fonts.ready);
  await p.waitForTimeout(100);
  const sig = await p.evaluate(`(${collect})()`);
  await shut(ctx);
  return sig;
}

const FONT = `@font-face{font-family:"Brand Display";src:local("Impact"),local("Arial Black"),local("Arial");}`;
const RICH = `<!doctype html><head><style>${FONT}
  body{margin:0;background:#0c0a08;color:#fff1c9;font:16px system-ui}
  h1{font:900 40px/1 "Brand Display";text-transform:uppercase;margin:16px}
  .stage{margin:16px;height:180px;border-radius:16px;background:linear-gradient(120deg,#3a2a00,#0c0a08);position:relative;overflow:hidden}
  .word{position:absolute;left:12px;top:20px;font:900 90px "Brand Display";color:transparent;-webkit-text-stroke:2px #f2b705;filter:drop-shadow(0 4px 8px #000)}
  .card{margin:16px;padding:16px;border-radius:16px;background:linear-gradient(#2a241d,#1d1915);box-shadow:0 8px 24px #0008;height:90px}
  a.go{display:block;margin:16px;padding:14px;border-radius:12px;background:linear-gradient(100deg,#b37f00,#f2b705,#fff1c9);color:#0c0a08;text-align:center;font-weight:900}
</style></head><body><h1>Lift again</h1><div class="stage"><span class="word">LIFT</span></div>
  <a class="go" href="#">Start a workout now</a><div class="card">Full body A</div></body>`;
const PLAIN = `<!doctype html><body style="margin:0;background:#111;color:#ddd;font:16px system-ui">
  <h2 style="font-size:16px;margin:16px">Plan</h2>
  <div style="margin:16px;padding:16px;background:#222">Mon - Full body A</div>
  <div style="margin:16px;padding:16px;background:#222">Wed - Full body B</div>
  <a href="#" style="display:block;margin:16px;padding:12px;background:#333;color:#ddd">Settings</a></body>`;

test("a dressed screen measures every device; a plain one measures none", async () => {
  const rich = devices(await measure(RICH));
  const plain = devices(await measure(PLAIN));
  assert.deepEqual(rich, { display: true, primary: true, surfaces: true, accent: true, art: true });
  assert.deepEqual(plain, { display: false, primary: false, surfaces: false, accent: false, art: false });
});

test("a plain screen beside a rich one FAILS UX-16 and names what it lacks", async () => {
  const r = scoreSet([{ name: "welcome", sig: await measure(RICH) }, { name: "plan", sig: await measure(PLAIN) }]);
  assert.equal(r.pass, false);
  assert.equal(r.best, "welcome");
  const f = r.findings.find((x) => x.screen === "plan");
  assert.equal(f.level, "fail");
  assert.match(f.what, /no filled primary action/);
});

test("equally dressed screens PASS", async () => {
  const sig = await measure(RICH);
  const r = scoreSet([{ name: "a", sig }, { name: "b", sig }]);
  assert.equal(r.pass, true);
  assert.equal(r.findings.length, 0);
});

test("one device short only warns", () => {
  const full = { display: { ok: true }, primary: true, surfaces: 2, accentShare: 0.05, art: { ok: true } };
  const r = scoreSet([{ name: "a", sig: full }, { name: "b", sig: { ...full, art: { ok: false } } }]);
  assert.equal(r.pass, true);
  assert.equal(r.findings[0].level, "warn");
});
