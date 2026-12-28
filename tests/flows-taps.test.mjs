// lib/flows.mjs UX-22 (split from flows.test.mjs for the 30 s file budget; ux-audit --flows: UX-20 scroll behind a popup, UX-21 Back, UX-22 taps to the core action) on a real
// Chromium. Pages are served from http://ux.test/ by page.route, so links, history and redirects behave as on a site.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { probeScrollLock, scoreScrollLock, probeBack, scoreBack, probeTaps, scoreTaps, samePage } from "../lib/flows.mjs";
import { launch, openPage, shut } from "../lib/browser.mjs";

let browser;
before(async () => { browser = await launch(chromium); });
after(() => shut(browser));

const doc = (body, head = "") => `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${head}</head><body style="margin:0;font:16px/1.5 sans-serif">${body}</body></html>`;
const PHONE = { viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 };
const site = (pages) => async () => {
  const ctx = await browser.newContext(PHONE);
  await ctx.route("http://ux.test/**", (route) => {
    const u = new URL(route.request().url());
    const html = pages[u.pathname];
    return html == null ? route.fulfill({ status: 404, body: "no" }) : route.fulfill({ status: 200, contentType: "text/html", body: html });
  });
  return { page: await openPage(ctx), close: () => shut(ctx) };
};

const CARD = "display:block;margin:12px 16px;padding:28px 16px;background:#f1f1f1;border-radius:12px";
const PLAN = (cards) => doc(`<h1 style="margin:16px">Plan</h1>
<button id="s" style="display:block;margin:12px 16px;padding:20px;width:358px;background:#fc0;border:0">Start workout</button>
${cards ? [1, 2, 3, 4].map((n) => `<a href="/day/${n}" style="${CARD}">Day ${n}</a>`).join("") : `<p style="margin:16px"><a href="/help">Help</a> · <a href="/tips">Tips</a> · <a href="/log">Log</a></p><details style="margin:16px"><summary>Show more options</summary>${[1, 2, 3].map((n) => `<a href="/day/${n}">Day ${n}</a>`).join(" ")}</details>`}
<script>document.getElementById('s').onclick=()=>{location.href='/workout/1'}</script>`);
const FAR = doc(`<h1>Today</h1><a href="/preview" style="${CARD}">Preview today</a>`);
const PREVIEW = doc(`<h1>Preview</h1><button id="s" style="padding:16px">Start</button><script>document.getElementById('s').onclick=()=>{location.href='/workout/1'}</script>`);
const WORKOUT = doc(`<h1>Workout</h1>`);
const pages = { "/plan": PLAN(true), "/plan2": PLAN(false), "/far": FAR, "/preview": PREVIEW, "/workout/1": WORKOUT, "/day/1": WORKOUT, "/day/2": WORKOUT, "/day/3": WORKOUT, "/day/4": WORKOUT };
const core = /^\/workout\//;

test("UX-22: one tap to the core action over 4 equal cards fails on rivals; behind More it passes", async () => {
  const r = await probeTaps(site(pages), "http://ux.test/plan", core);
  assert.equal(r.taps, 1, JSON.stringify(r.path));
  const f = scoreTaps(r);
  assert.equal(f.length, 1, JSON.stringify(f));
  assert.match(f[0].what, /competes with 4 equal-weight/);
  const ok = await probeTaps(site(pages), "http://ux.test/plan2", core);
  assert.equal(ok.taps, 1);
  assert.deepEqual(scoreTaps(ok), []);
});

test("UX-22: two taps to the core action fail and name the path", async () => {
  const r = await probeTaps(site(pages), "http://ux.test/far", core);
  assert.equal(r.taps, 2, JSON.stringify(r));
  const f = scoreTaps(r);
  assert.equal(f[0].id, "UX-22");
  assert.match(f[0].what, /2 taps .*"Preview today" > "Start"/);
});

test("UX-22: a link straight to the core action counts as one tap", async () => {
  const r = await probeTaps(site({ ...pages, "/x": doc(`<a href="/workout/2" style="${CARD}">Start</a>`) }), "http://ux.test/x", core);
  assert.equal(r.taps, 1);
  assert.deepEqual(scoreTaps(r), []);
});
