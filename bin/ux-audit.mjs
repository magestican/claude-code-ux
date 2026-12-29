#!/usr/bin/env node
// ux-audit: measures the first phone screen of a page, so "wasted real estate" is a number.
// Usage: node bin/ux-audit.mjs <url> [<url> ...] [options]   (README.md lists the options)
// Phone = 390 x 664 CSS px (iPhone width, the part Safari/Chrome leave visible under their bars), touch, DPR 2.
// Also loads the page at 320 wide for sideways scroll (WCAG 1.4.10) and, with --shots, saves the first screen at
// 390 and at 1440 x 900 and asks the session to look at both (ux-look.json, bin/ux-look.mjs). Exit 1 when any page FAILS.
// --interact adds the native-feel checks a still picture cannot make (knowledge/NATIVE.md, lib/interact.mjs):
// N01 press feedback on the first screen's tap targets, N02 motion over 500 ms, N07 motion left on under
// prefers-reduced-motion: reduce (a second phone context).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { score, report } from "../lib/score.mjs";
import { settle } from "../lib/settle.mjs";
import { confirmOverDeco } from "../lib/overdeco.mjs";
import { scoreBrand, hex, pixelColourShare } from "../lib/brand.mjs";
import { probePress, motionDurations, scoreNative } from "../lib/interact.mjs";
import { stateOptions } from "../lib/state.mjs";
import { scoreExperience } from "../lib/experience.mjs";
import { probeScrollLock, scoreScrollLock, probeBack, scoreBack, probeTaps, scoreTaps } from "../lib/flows.mjs";
import { scoreSet } from "../lib/level.mjs";
import { launch, openPage, shoot, shut } from "../lib/browser.mjs";
import { installsAsApp, scoreWall, screenKind } from "../lib/wall.mjs";
import { scoreDesktop } from "../lib/desktop.mjs";
import look from "../lib/look.cjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const collectSrc = fs.readFileSync(path.join(here, "..", "lib", "collect.js"), "utf8");
const expSrc = fs.readFileSync(path.join(here, "..", "lib", "experience.mjs"), "utf8");
const expCollect = expSrc.slice(expSrc.indexOf("function expCollect"), expSrc.indexOf("// end expCollect"));
const lvlSrc = fs.readFileSync(path.join(here, "..", "lib", "level.mjs"), "utf8");
const wallSrc = fs.readFileSync(path.join(here, "..", "lib", "wall.mjs"), "utf8");
const wallCollect = wallSrc.slice(wallSrc.indexOf("function wallCollect"), wallSrc.indexOf("// end wallCollect"));
const desktopSrc = fs.readFileSync(path.join(here, "..", "lib", "desktop.mjs"), "utf8");
const desktopCollect = desktopSrc.slice(desktopSrc.indexOf("function desktopCollect"), desktopSrc.indexOf("// end desktopCollect"));
const levelCollect = lvlSrc.slice(lvlSrc.indexOf("function levelCollect"), lvlSrc.indexOf("// end levelCollect"));
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args.splice(i, 2)[1] : d; };
const page = opt("--page", null);
const media = opt("--media", "decoration");
const shots = opt("--shots", null);
const jsonOut = opt("--json", null);
const flag = (k) => { const i = args.indexOf(k); return i >= 0 ? (args.splice(i, 1), true) : false; };
const screen = opt("--screen", null);
if (screen !== null && !/^(app|reading)$/.test(screen)) { console.error(`--screen is app or reading, not "${screen}"`); process.exit(2); }
const interact = flag("--interact");
const experience = flag("--experience");
const asSet = flag("--set");
// --state <file>: a Playwright storage state (cookies, localStorage, IndexedDB) loaded into every context, so screens
// that need app data on the phone are audited as a person with that data sees them (lib/state.mjs).
const withState = stateOptions(opt("--state", null));
const paletteArg = opt("--palette", null);
const coreArg = opt("--core", null);
const core = coreArg ? new RegExp(`\\b(?:${coreArg})\\b`, "i") : null;
const noBrand = flag("--no-brand");
const flows = flag("--flows");
const coreUrlArg = opt("--core-url", null);
if (coreUrlArg && /[A-Za-z]:[\/].*Git[\/]/.test(coreUrlArg)) { console.error(`--core-url "${coreUrlArg}" was rewritten by Git Bash: run with MSYS_NO_PATHCONV=1, or write it without a leading slash ("workout/")`); process.exit(2); }
const coreUrl = coreUrlArg ? new RegExp(coreUrlArg) : null;
const palette = paletteArg ? paletteArg.split(/[\s,]+/).filter(Boolean).map((c) => hex(c)) : null;
if (palette && (!palette.length || palette.includes(null))) { console.error(`--palette takes #rrggbb colours, not "${paletteArg}"`); process.exit(2); }
const urls = args.filter((a) => !a.startsWith("--"));
if (!urls.length) { console.error("usage: ux-audit <url> [--page home] [--media content] [--shots dir] [--json file] [--screen app|reading] [--interact] [--experience] [--set] [--palette colours] [--no-brand] [--state file] [--core regex] [--flows [--core-url regex]]"); process.exit(2); }

const PHONE = {
  viewport: { width: 390, height: 664 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
  userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
};
const CLS_INIT = `window.__uxCls=0;try{new PerformanceObserver(l=>{for(const e of l.getEntries())if(!e.hadRecentInput)window.__uxCls+=e.value}).observe({type:'layout-shift',buffered:true})}catch(e){}`;

async function load(ctx, url) {
  const p = await openPage(ctx);
  await p.addInitScript(CLS_INIT);
  const res = await p.goto(url, { waitUntil: "load", timeout: 45000 });
  p.__status = res ? res.status() : null;
  await p.waitForLoadState("networkidle", { timeout: 8000 }).catch(() => {});
  await p.waitForTimeout(1200);
  await settle(p); // a page caught mid-animation measures wrong (lib/settle.mjs)
  await p.evaluate(() => window.scrollTo(0, 0));
  return p;
}

const browser = await launch(chromium);
const results = [];
const setScreens = [];
let anyFail = false;
try {
  if (asSet && withState({}).storageState) {
    const fctx = await browser.newContext(PHONE);
    const fp = await load(fctx, urls[0]);
    setScreens.push({ name: `${new URL(urls[0]).pathname} (first visit)`, sig: await fp.evaluate(`(${levelCollect})()`) });
    await shut(fctx);
  }
  for (const url of urls) {
    const isHome = page ? page === "home" : new URL(url).pathname.replace(/\/(en|[a-z]{2})?\/?$/, "") === "";
    const ctx = await browser.newContext(withState(PHONE));
    const p = await load(ctx, url);
    const status = p.__status;
    const m = await p.evaluate(`(${collectSrc.replace(/^[\s\S]*?(function uxCollect)/, "$1")})(${JSON.stringify({ media })})`);
    const slug = look.slugOf(url, urls);
    if (shots) {
      fs.mkdirSync(shots, { recursive: true });
      await shoot(p, { path: path.join(shots, `${slug}.phone.png`) });
    }
    if (experience) {
      const ex = scoreExperience(await p.evaluate(`(${expCollect})()`));
      m.__exp = ex;
    }
    if (asSet) setScreens.push({ name: new URL(url).pathname, sig: await p.evaluate(`(${levelCollect})()`) });
    const wall = await p.evaluate(`(${wallCollect})()`);
    const kind = screenKind({ asked: screen, reading: wall.reading, app: core || coreUrl || (await installsAsApp(p, wall.manifest)) });
    if (!noBrand) m.brand.pixelShare = await pixelColourShare(p);
    m.overDeco = await confirmOverDeco(p, m.overDeco); // UX-12: box overlaps checked on the pixels
    // after the shot, since it hides text and layers for a moment
    await shut(ctx);
    const narrow = await browser.newContext(withState({ ...PHONE, viewport: { width: 320, height: 640 } }));
    const p320 = await load(narrow, url);
    const at320 = await p320.evaluate(() => Math.max(0, document.documentElement.scrollWidth - innerWidth));
    await shut(narrow);
    const wide = await browser.newContext(withState({ viewport: { width: 1440, height: 900 } }));
    const pw = await load(wide, url);
    const desktop = await pw.evaluate(`(${desktopCollect})()`);
    if (shots) await shoot(pw, { path: path.join(shots, `${slug}.desktop.png`) });
    await shut(wide);
    if (shots) {
      look.addShots(shots, slug, url, { phone: `${slug}.phone.png`, desktop: `${slug}.desktop.png` });
      look.remember(process.env.CLAUDE_CODE_SESSION_ID, { dir: shots, slug, url, cwd: process.cwd() });
    }
    const r = score({ ...m, status, overflow: { at390: m.overflow390, at320 } }, { page: isHome ? "home" : "answer", core });
    if (!noBrand) for (const f of scoreBrand(m.brand, palette)) r.findings.push({ ...f });
    r.findings.push(...scoreWall(wall.runs, kind));
    r.findings.push(...scoreDesktop(desktop, kind));
    if (m.__exp) for (const f of m.__exp.findings) r.findings.push({ ...f });
    r.pass = !r.findings.some((f) => f.level === "fail");
    if (!r.pass) anyFail = true;
    console.log(report(url, r));
    let native = null;
    if (interact) {
      const tctx = await browser.newContext(withState(PHONE));
      const tp = await load(tctx, url);
      const motion = await motionDurations(tp);
      const press = await probePress(tp);
      await shut(tctx);
      const rctx = await browser.newContext(withState({ ...PHONE, reducedMotion: "reduce" }));
      const rp = await load(rctx, url);
      const reduced = await motionDurations(rp);
      await shut(rctx);
      native = scoreNative({ press, motion, reduced });
      if (!native.pass) anyFail = true;
      console.log(`  native feel (--interact, ${native.probed} tap targets probed): ${native.pass ? "PASS" : "FAIL"}`);
      for (const f of native.findings) console.log(`    ${f.level} ${f.code} ${f.msg}`);
    }
    let flow = null;
    if (flows) {
      const fresh = async () => { const c = await browser.newContext(withState(PHONE)); return { page: await openPage(c), close: () => shut(c) }; };
      const lock = await probeScrollLock(fresh, url);
      const back = await probeBack(fresh, url);
      const taps = coreUrl ? await probeTaps(fresh, url, coreUrl) : null;
      const ff = [...scoreScrollLock(lock), ...scoreBack(back), ...(taps ? scoreTaps(taps) : [])];
      flow = { lock, back, taps, findings: ff };
      const failed = ff.some((f) => f.level === "fail");
      if (failed) anyFail = true;
      console.log(`  flows (--flows): ${failed ? "FAIL" : "PASS"}; popups tried ${lock.testable ? lock.popups.length : "none (page does not scroll)"}, Back trips ${back.trips.length}${taps ? `, taps to core ${taps.taps ?? ">2"}` : ""}`);
      for (const f of ff) console.log(`    ${f.level.toUpperCase()} ${f.id} ${f.what}`);
    }
    results.push({ url, ...r, native, flow });
  }
} finally {
  await shut(browser);
}
let set = null;
if (asSet) {
  set = scoreSet(setScreens);
  console.log(`\nUX-16 design level across ${setScreens.length} screens (best: ${set.best}): ${set.pass ? "PASS" : "FAIL"}`);
  for (const r of set.rows) console.log(`  ${r.level}/5  ${r.name}  ${Object.keys(r.have).filter((k) => !r.have[k]).map((k) => "-" + k).join(" ")}`);
  for (const f of set.findings) console.log(`  ${f.level.toUpperCase()} ${f.id} ${f.what}`);
  if (!set.pass) anyFail = true;
}
if (shots) {
  // The numbers above do not see an overlap, a cut heading or a missing picture.
  const l = look.check(shots);
  if (l.problems.length) {
    console.log(`\nLOOK: not looked at yet. Open each picture, fill ${path.join(shots, look.FORM)}, then: node "${path.join(here, "ux-look.mjs")}" "${shots}"`);
    for (const x of l.problems) console.log(`  ${x}`);
  }
}
if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify(set ? { screens: results, set } : results, null, 2));
process.exit(anyFail ? 1 : 0);
