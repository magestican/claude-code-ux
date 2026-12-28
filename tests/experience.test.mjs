import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { chromium } from "playwright-core";
import { scoreExperience } from "../lib/experience.mjs";
import { launch, openPage, shut } from "../lib/browser.mjs";

const src = fs.readFileSync(new URL("../lib/experience.mjs", import.meta.url), "utf8");
const collect = src.slice(src.indexOf("function expCollect"), src.indexOf("// end expCollect"));
let browser;
before(async () => { browser = await launch(chromium); });
after(() => shut(browser));

async function measure(html, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 664 }, ...opts });
  const p = await openPage(ctx);
  await p.setContent(html);
  await p.evaluate(() => document.fonts.ready);
  await p.waitForTimeout(150);
  const sig = await p.evaluate(`(${collect})()`);
  await shut(ctx);
  return sig;
}

const PLAIN = `<!doctype html><body style="margin:0;font:16px/1.5 system-ui,sans-serif;background:#fff">
  <header style="padding:12px 16px;border-bottom:1px solid #ddd">Plain Tracker</header>
  <main style="padding:16px"><h1 style="font-size:28px;margin:0 0 12px">Your plan today</h1>
  <p>Three exercises, twenty minutes.</p><button style="padding:12px 20px">Start</button></main></body>`;

const ART = `<!doctype html><head><style>
  @font-face{font-family:"Slab Display";src:local("Impact"),local("Arial Black"),local("Arial");}
  body{margin:0;background:#0b0b0d;color:#f2f2f2;font:16px/1.4 "Slab Display",sans-serif;overflow-x:hidden}
  .stage{position:relative;height:664px;overflow:hidden}
  .word{position:absolute;left:-10px;top:120px;font-size:150px;line-height:.8;letter-spacing:-.04em;
    -webkit-text-stroke:2px #ff4d00;color:transparent;animation:drift 6s linear infinite}
  .bar{position:absolute;inset:auto 0 180px 0;height:120px;background:#ff4d00;mix-blend-mode:difference;
    clip-path:polygon(0 30%,100% 0,100% 70%,0 100%);animation:pulse 2.4s ease-in-out infinite}
  .ring{position:absolute;right:-60px;top:40px;width:240px;height:240px;border-radius:50%;
    border:18px solid #f2f2f2;transform:rotate(12deg);filter:blur(1px)}
  @keyframes drift{to{transform:translateX(-120px)}}
  @keyframes pulse{50%{transform:scaleY(1.2)}}
  @media (prefers-reduced-motion:reduce){*{animation:none!important}}
</style></head><body><div class="stage"><div class="ring"></div><div class="word" aria-hidden="true">LIFT</div>
  <div class="bar"></div><h1 style="position:absolute;bottom:40px;left:16px;margin:0;font-size:44px">Lift today</h1></div></body>`;

test("a plain system-font page with no motion is run of the mill (FAIL)", async () => {
  const r = scoreExperience(await measure(PLAIN));
  assert.equal(r.pass, false);
  assert.ok(r.findings.some((f) => f.id === "UX-15" && f.level === "fail"), JSON.stringify(r));
  assert.deepEqual(r.missing.sort(), ["layers", "motion", "type", "typeAsImage"]);
});

test("an art-directed page with own type, type as image, motion and layers PASSES", async () => {
  const r = scoreExperience(await measure(ART));
  assert.equal(r.pass, true, JSON.stringify(r));
  assert.deepEqual(r.missing, []);
});

test("each device is seen on its own", async () => {
  const s = await measure(ART);
  assert.equal(s.motion.running > 0, true, "motion");
  assert.equal(s.type.custom, true, `type ${s.type.family}`);
  assert.ok(s.typeAsImage.px >= 58 || s.typeAsImage.outlined, "type as image");
  assert.ok(s.layers.devices.length >= 3, `layers ${s.layers.devices}`);
});

test("only one device present still fails (the bar is 3 of 4)", async () => {
  const oneDevice = PLAIN.replace("font-size:28px", "font-size:96px");
  const r = scoreExperience(await measure(oneDevice));
  assert.equal(r.pass, false);
  assert.deepEqual(r.missing.sort(), ["layers", "motion", "type"]);
});

test("a page that stops all motion under reduced motion is not punished for it", async () => {
  const s = await measure(ART, { reducedMotion: "reduce" });
  assert.equal(s.motion.running, 0);
  const r = scoreExperience(s, { reducedMotion: true });
  assert.equal(r.missing.includes("motion"), false, JSON.stringify(r));
});

test("framework default stacks (Inter, Roboto, Segoe UI, Arial) are not own type", async () => {
  for (const fam of ["Inter", "Roboto", "'Segoe UI'", "Arial", "-apple-system", "Helvetica Neue"]) {
    const s = await measure(PLAIN.replace("system-ui,sans-serif", `${fam},sans-serif`));
    assert.equal(s.type.custom, false, fam);
  }
});

test("outlined (stroked) type counts as type as image even when it is not huge", async () => {
  const outlined = PLAIN.replace('font-size:28px', 'font-size:40px;-webkit-text-stroke:2px #000;color:transparent');
  const s = await measure(outlined);
  assert.equal(s.typeAsImage.outlined, true);
  assert.equal(scoreExperience(s).have.typeAsImage, true);
});
