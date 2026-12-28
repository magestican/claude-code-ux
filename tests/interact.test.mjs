// lib/interact.mjs (ux-audit --interact, knowledge/NATIVE.md N01/N02/N07) on a real Chromium with setContent:
// one browser for the file, a phone context with touch, and a reduced-motion context.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { probePress, motionDurations, scoreNative } from "../lib/interact.mjs";
import { launch, openPage, shut } from "../lib/browser.mjs";

let browser, phone, reduced;
before(async () => {
  browser = await launch(chromium);
  const ctx = { viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true };
  phone = await openPage(await browser.newContext(ctx));
  reduced = await openPage(await browser.newContext({ ...ctx, reducedMotion: "reduce" }));
});
after(() => shut(browser));

const set = (page, html) =>
  page.setContent(`<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;font:16px/1.5 sans-serif">${html}</body></html>`);

const PRESSED = `<style>.b{display:block;width:200px;height:48px;margin:16px;background:#eee}.b.on{background:#ccc}</style>
<button class="b" id="p">Start</button>
<script>const p=document.getElementById('p');p.addEventListener('pointerdown',()=>p.classList.add('on'));
p.addEventListener('pointercancel',()=>p.classList.remove('on'));p.addEventListener('pointerup',()=>p.classList.remove('on'));</script>`;

test("N01: a button that changes on pointerdown shows press feedback within 100 ms", async () => {
  await set(phone, PRESSED);
  const r = await probePress(phone);
  assert.equal(r.length, 1, JSON.stringify(r));
  assert.ok(r[0].feedbackMs != null && r[0].feedbackMs <= 100, JSON.stringify(r));
  assert.equal(scoreNative({ press: r }).findings.filter((f) => f.code === "N01").length, 0);
});

// Under load: the test above failed at 3.0-3.8 s with feedbackMs null while another job
// held the CPU. The probe timed the page with Node's clock across CDP round trips, so harness lag counted as the
// page's. The page's own clock now times it, from the pointerdown to the first visible change. Here every call into
// the page costs 150 ms (a loaded machine): a page that answers at once is still on time, a page 300 ms late is not.
const slow = (page) => ({
  evaluate: async (s) => { await new Promise((r) => setTimeout(r, 150)); return page.evaluate(s); },
  context: () => ({ newCDPSession: () => page.context().newCDPSession(page) }),
});
// (Each case gets a fresh page: setContent keeps the window, so PRESSED's `const p` throws when loaded twice in one.)
const freshPhone = async () => openPage(await browser.newContext({ viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true }));
test("N01: a slow harness does not make a fast page late; a late page is still late", async () => {
  const a = await freshPhone();
  await set(a, PRESSED);
  const fast = await probePress(slow(a));
  assert.ok(fast[0] && fast[0].feedbackMs != null && fast[0].feedbackMs <= 100, JSON.stringify(fast));
  const b = await freshPhone();
  await set(b, PRESSED.replace("p.classList.add('on')", "setTimeout(()=>p.classList.add('on'),300)"));
  const late = await probePress(b);
  assert.ok(late[0] && late[0].feedbackMs == null, JSON.stringify(late)); // nothing within 100 ms of page time
});

// At 100 % CPU: the kit's own button was "silent". It lights at 60 ms + one frame, measured
// 68-85 ms idle and 92-107 ms with the page's CPU cut to a tenth, so one busy moment crossed the 100 ms line. A late
// press is pressed again: one slow answer is the machine, three are the page.
test("N01: one press that a busy machine made late does not fail a target that answers in time", async () => {
  const p = await freshPhone();
  await set(p, PRESSED.replace("()=>p.classList.add('on')", `()=>{
    window.n = (window.n || 0) + 1;
    if (window.n > 1) return p.classList.add('on');
    setTimeout(() => { p.classList.add('on'); setTimeout(() => p.classList.remove('on'), 60); }, 160);
  }`));
  const r = await probePress(p);
  assert.ok(r[0] && r[0].feedbackMs != null && r[0].feedbackMs <= 100, JSON.stringify(r));
  assert.equal(await p.evaluate("window.n"), 2, "pressed again once, and no more once it answered");
});

test("N01: a :active style counts as press feedback", async () => {
  await set(phone, `<style>a{display:block;padding:14px;margin:16px}a:active{background:#ddd}</style><a href="#x">Plans</a>`);
  const r = await probePress(phone);
  assert.ok(r[0] && r[0].feedbackMs != null, JSON.stringify(r));
});

test("N01: a :active after a list inside :is() counts, and :not(:active) does not", async () => {
  await set(phone, `<style>a{display:block;padding:14px;margin:16px}.uni :is(a, button, summary):active{opacity:.6}</style><div class="uni"><a href="#x">Topology</a></div>`);
  const r = await probePress(phone);
  assert.ok(r[0] && r[0].feedbackMs != null, JSON.stringify(r));
  await set(phone, `<style>a{display:block;padding:14px;margin:16px;-webkit-tap-highlight-color:transparent}.uni :is(button, summary):active,a:not(:active){opacity:.9}</style><div class="uni"><a href="#x">Topology</a></div>`);
  const none = await probePress(phone);
  assert.equal(none[0].feedbackMs, null, JSON.stringify(none));
});

test("N01: a target the page re-renders during the probe is still read", async () => {
  // A framework that swaps the node for an identical one (Svelte re-rendering a card) drops the probe's tag; the
  // probe then read nothing and reported "no press feedback" for a link with a :active rule, 1 run in 3.
  await set(phone, `<style>a{display:block;padding:14px;margin:16px}a:active{background:#ddd}</style><div id="w"><a href="#x">Train anyway</a></div>
<script>const w=document.getElementById('w');setInterval(()=>{w.innerHTML='<a href="#x">Train anyway</a>'},5);</script>`);
  const r = await probePress(phone);
  assert.equal(r.length, 1, JSON.stringify(r));
  assert.ok(r[0].feedbackMs != null, JSON.stringify(r));
});

test("N01: a target whose probe tag the page always drops is found again at its point (deterministic)", async () => {
  // The re-render case above depends on a 5 ms timer racing the probe: its mutant (no point lookup) survived 2 runs in
  // 3. Here the page strips the tag the moment it lands, so only the point lookup can find the target.
  await set(phone, `<style>a{display:block;padding:14px;margin:16px}a:active{background:#ddd}</style><a href="#x">Train anyway</a>
<script>new MutationObserver((ms)=>{for(const m of ms)m.target.removeAttribute('data-ux-probe')}).observe(document.body,{subtree:true,attributes:true,attributeFilter:['data-ux-probe']});</script>`);
  const r = await probePress(phone);
  assert.equal(r.length, 1, JSON.stringify(r));
  assert.equal(await phone.evaluate(() => document.querySelector("[data-ux-probe]")), null, "the tag must really be gone");
  assert.ok(r[0].feedbackMs != null, JSON.stringify(r));
});

test("N01: a bare button with no press state fails", async () => {
  await set(phone, `<button style="display:block;width:200px;height:48px;margin:16px;background:#eee;border:0;-webkit-tap-highlight-color:transparent">Start</button>`);
  const r = await probePress(phone);
  assert.equal(r.length, 1);
  assert.equal(r[0].feedbackMs, null, JSON.stringify(r));
  const s = scoreNative({ press: r });
  assert.equal(s.pass, false);
  assert.match(s.findings[0].msg, /Start/);
});

test("N01: the probe never clicks or navigates", async () => {
  await set(phone, `<a href="#gone" style="display:block;padding:14px;margin:16px" onclick="document.body.dataset.clicked=1">Go</a>`);
  await probePress(phone);
  assert.equal(await phone.evaluate(() => document.body.dataset.clicked || null), null);
  assert.equal(await phone.evaluate(() => location.hash), "");
});

test("N01: targets below the first screen or covered are not probed", async () => {
  await set(phone, `<button style="margin:16px;width:120px;height:48px">Under</button>
    <div style="height:700px"></div><button>Below</button>
    <div style="position:fixed;top:0;left:0;width:390px;height:120px;background:#000"></div>`);
  const r = await probePress(phone);
  assert.deepEqual(r.map((x) => x.label), [], JSON.stringify(r));
});

test("N02: a 700 ms transition fails, the same inside [data-celebrate] does not", async () => {
  await set(phone, `<div id="slow" style="transition:opacity 700ms">a</div>
    <div data-celebrate><div id="party" style="transition:transform 900ms">b</div></div>
    <div style="transition:opacity 200ms">c</div>`);
  const m = await motionDurations(phone);
  const s = scoreNative({ motion: m });
  const n02 = s.findings.find((f) => f.code === "N02");
  assert.ok(n02, JSON.stringify(m));
  assert.match(n02.msg, /#slow 700 ms/);
  assert.doesNotMatch(n02.msg, /party|200/);
});

test("N02: an endless spinner is ignored", async () => {
  await set(phone, `<style>@keyframes s{to{transform:rotate(1turn)}}</style><div style="animation:s 1.2s linear infinite">o</div>`);
  assert.equal(scoreNative({ motion: await motionDurations(phone) }).pass, true);
});

test("N07: motion left on under prefers-reduced-motion fails; motion turned off passes", async () => {
  const css = `<style>.m{transition:transform 300ms}@media (prefers-reduced-motion: reduce){.k{transition:none}}</style>`;
  await set(reduced, `${css}<div class="m">left on</div>`);
  const bad = scoreNative({ reduced: await motionDurations(reduced) });
  assert.ok(bad.findings.some((f) => f.code === "N07"), JSON.stringify(bad));
  await set(reduced, `${css}<div class="m k">turned off</div>`);
  const good = scoreNative({ reduced: await motionDurations(reduced) });
  assert.equal(good.findings.filter((f) => f.code === "N07").length, 0, JSON.stringify(good));
});

test("scoreNative: pure verdicts", () => {
  assert.deepEqual(scoreNative({}).findings, []);
  assert.equal(scoreNative({}).pass, true);
  const late = scoreNative({ press: [{ label: "A", feedbackMs: 140 }, { label: "B", feedbackMs: 30 }] });
  assert.equal(late.pass, false);
  assert.match(late.findings[0].msg, /1 of 2/);
  assert.match(late.findings[0].msg, /"A"/);
  assert.equal(scoreNative({ motion: [{ what: "x", ms: 500 }] }).pass, true, "500 ms is the budget, not over it");
  assert.equal(scoreNative({ motion: [{ what: "x", ms: 501 }] }).pass, false);
  assert.equal(scoreNative({ reduced: [{ what: "x", ms: 150 }] }).pass, true);
  assert.equal(scoreNative({ motion: [{ what: "spin", ms: 1200, endless: true }] }).pass, true, "an endless spinner is not a transition");
  assert.equal(scoreNative({ reduced: [{ what: "x", ms: 151 }] }).pass, false);
  const d = scoreNative({ motion: [{ what: "x", ms: 600 }, { what: "x", ms: 900 }, { what: "y", ms: 700 }] });
  assert.match(d.findings[0].msg, /x 900 ms, y 700 ms/);
});

test("N02: a smooth spring (735 ms) passes, a bouncy spring (819 ms) fails outside [data-celebrate]", async () => {
  const { springEasing, SPRINGS } = await import("../kit/native/spring.mjs");
  const sm = springEasing(SPRINGS.smooth.duration, SPRINGS.smooth.bounce);
  const bo = springEasing(SPRINGS.bouncy.duration, SPRINGS.bouncy.bounce);
  await set(phone, `<div id="sheet" style="transition:transform ${sm.ms}ms ${sm.css}">sheet</div>
    <div id="boing" style="transition:transform ${bo.ms}ms ${bo.css}">boing</div>
    <div id="plain" style="transition:transform ${sm.ms}ms ease">plain</div>`);
  const m = await motionDurations(phone);
  const n02 = scoreNative({ motion: m }).findings.find((f) => f.code === "N02");
  assert.ok(n02, JSON.stringify(m));
  assert.match(n02.msg, /#boing/);
  assert.match(n02.msg, /#plain/, "735 ms with a plain curve is not a spring");
  assert.doesNotMatch(n02.msg, /#sheet/);
});

test("N02: a long transition on a ::before layer is seen", async () => {
  await set(phone, `<style>#x::before{content:'';transition:opacity 900ms}</style><div id="x">x</div>`);
  const n02 = scoreNative({ motion: await motionDurations(phone) }).findings.find((f) => f.code === "N02");
  assert.ok(n02 && /#x::before 900 ms/.test(n02.msg), JSON.stringify(n02));
});

// The kit is what apps copy, so it must pass its own checks: tokens.css + ripple() on a button.
test("kit/native: tokens.css + ripple() pass N01, N02 and N07", async () => {
  const fs = await import("node:fs");
  const css = fs.readFileSync(new URL("../kit/native/tokens.css", import.meta.url), "utf8");
  const js = fs.readFileSync(new URL("../kit/native/ripple.mjs", import.meta.url), "utf8").replace(/^export /gm, "");
  const html = `<style>${css}</style><button id="k" style="display:block;width:200px;height:48px;margin:16px;border:0">Start</button>
    <div class="mn-press mn-card" id="card" style="margin:16px;height:80px">Card</div>
    <script>${js};ripple(document.getElementById('k'));ripple(document.getElementById('card'));</script>`;
  await set(phone, html);
  const press = await probePress(phone);
  assert.equal(press.length, 1, JSON.stringify(press)); // the card is not a tap target by role
  assert.ok(press[0].feedbackMs != null && press[0].via === "pointer", JSON.stringify(press));
  const motion = await motionDurations(phone);
  await set(reduced, html);
  const s = scoreNative({ press, motion, reduced: await motionDurations(reduced) });
  assert.equal(s.pass, true, JSON.stringify(s.findings));
});
