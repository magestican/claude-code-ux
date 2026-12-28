// lib/flows.mjs (ux-audit --flows: UX-20 scroll behind a popup, UX-21 Back, UX-22 taps to the core action) on a real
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

const SHEET = (lock) => doc(`
<style>.sheet{position:fixed;left:0;right:0;bottom:0;height:300px;background:#fff;overflow:auto;z-index:2}
.scrim{position:fixed;inset:0;background:rgba(0,0,0,.4);z-index:1}.hide{display:none}</style>
<h1 style="margin:16px">Explore</h1><button id="open" style="margin:16px;padding:12px" aria-haspopup="dialog">Pick your coach</button>
<button style="margin:16px;padding:12px">Does nothing</button>
<div style="height:3000px;background:linear-gradient(#eef,#fee)">long page</div>
<div class="scrim hide" id="scrim"></div>
<div class="sheet hide" id="sheet" role="dialog" aria-modal="true"><div style="height:900px;padding:16px">coaches list</div></div>
<script>document.getElementById('open').onclick=()=>{
  for (const id of ['scrim','sheet']) document.getElementById(id).classList.remove('hide');history.pushState({}, '', '?sheet=help');
  ${lock ? "const y=scrollY;Object.assign(document.body.style,{position:'fixed',top:-y+'px',left:'0',right:'0'});" : ""}
};</script>`);

test("UX-20: a sheet that leaves the page free to scroll behind it fails; a locked one passes", async () => {
  const free = await probeScrollLock(site({ "/": SHEET(false) }), "http://ux.test/");
  assert.equal(free.testable, true);
  assert.equal(free.popups.length, 1, JSON.stringify(free)); // "Does nothing" opens nothing: not a popup
  assert.ok(free.popups[0].moves.some((m) => /drag/.test(m.how)), JSON.stringify(free)); // a finger, as on an iPhone
  const f = scoreScrollLock(free);
  assert.equal(f.length, 1);
  assert.match(f[0].what, /Pick your coach/);
  const locked = await probeScrollLock(site({ "/": SHEET(true) }), "http://ux.test/");
  assert.equal(locked.popups.length, 1, JSON.stringify(locked));
  assert.deepEqual(locked.popups[0].moves, [], JSON.stringify(locked));
  assert.deepEqual(scoreScrollLock(locked), []);
});

test("UX-20: a page too short to scroll is not testable, not passed by luck", async () => {
  const r = await probeScrollLock(site({ "/": doc(`<button>Open</button>`) }), "http://ux.test/");
  assert.equal(r.testable, false);
});

const FROM = (how = "push") => doc(`<h1>Today</h1>
<a href="/exercise" id="l" style="display:block;margin:16px;padding:12px">Glute bridge</a>
${how === "replace" ? "<script>document.getElementById('l').onclick=(e)=>{e.preventDefault();location.replace('/exercise')}</script>" : ""}`);
const EXERCISE = (back) => doc(`<header style="height:44px"><button aria-label="Back" style="width:44px;height:44px" id="b">‹</button></header><h1>Glute bridge</h1>
<script>document.getElementById('b').onclick=()=>{${back === "history" ? "history.back()" : "location.href='/explore'"}};</script>`);
const EXPLORE = doc(`<h1>Explore</h1>`);

test("UX-21: a Back that goes back passes; a Back to a fixed route fails, naming where it went", async () => {
  const good = await probeBack(site({ "/today": FROM(), "/exercise": EXERCISE("history"), "/explore": EXPLORE }), "http://ux.test/today");
  assert.equal(good.trips.length, 1, JSON.stringify(good));
  assert.ok(good.trips[0].own && good.trips[0].history, JSON.stringify(good));
  assert.deepEqual(scoreBack(good), []);
  const bad = await probeBack(site({ "/today": FROM(), "/exercise": EXERCISE("fixed"), "/explore": EXPLORE }), "http://ux.test/today");
  const f = scoreBack(bad);
  assert.equal(f.length, 1, JSON.stringify(bad));
  assert.match(f[0].what, /Back "Back" -> \/explore/);
  assert.doesNotMatch(f[0].what, /browser Back/); // the browser's Back still works there
});

test("UX-21: a link that replaces history breaks the browser's Back and fails", async () => {
  const r = await probeBack(site({ "/today": FROM("replace"), "/exercise": EXERCISE("history"), "/explore": EXPLORE }), "http://ux.test/today");
  const f = scoreBack(r);
  assert.equal(f.length, 1, JSON.stringify(r));
  assert.match(f[0].what, /browser Back/);
});

const PLAYER = doc(`<h1>Workout</h1><div id="d" role="dialog" style="display:none;position:fixed;bottom:0;left:0;right:0;height:200px;background:#fff">Pause</div>
<script>history.replaceState({g:1}, '', '?sheet=pause');history.pushState({g:2}, '', location.pathname);
addEventListener('popstate',()=>{document.getElementById('d').style.display=location.search?'block':'none'});</script>`);
test("UX-21: a player whose Back opens Pause first passes when the next Back returns; a replaced tab leaves the site", async () => {
  const g = await probeBack(site({ "/today": doc('<a href="/workout/0" style="display:block;padding:12px">Start</a>'), "/workout/0": PLAYER }), "http://ux.test/today");
  assert.equal(g.trips.length, 1, JSON.stringify(g));
  assert.equal(g.trips[0].guarded, true, JSON.stringify(g));
  assert.deepEqual(scoreBack(g), []);
  const tab = doc('<h1>Explore</h1><button id="t" style="padding:12px">Equipment</button><script>document.getElementById("t").onclick=()=>history.replaceState({},"","?view=equipment")</script>');
  const r = await probeBack(site({ "/explore": tab }), "http://ux.test/explore");
  assert.match(scoreBack(r)[0].what, /out of the site/);
});

test("samePage ignores the hash and a trailing slash, not the query", () => {
  assert.ok(samePage("http://a.b/x/#top", "http://a.b/x"));
  assert.ok(!samePage("http://a.b/x?sheet=why", "http://a.b/x"));
});


const COVER = (role) => doc(`<header style="height:44px"><button aria-label="Back" style="width:44px;height:44px" onclick="history.back()">‹</button></header>
<h1>Settings</h1><button id="r" style="margin:16px;padding:12px">Reset</button>
<div id="s" style="display:none;position:fixed;inset:0;background:rgba(0,0,0,.4)"><div ${role} style="margin:200px 16px;height:200px;background:#fff">Sure?</div></div>
<script>document.getElementById('r').onclick=()=>{history.pushState({},'','?dialog=delete');document.getElementById('s').style.display='block'};
addEventListener('popstate',()=>{document.getElementById('s').style.display='none'});</script>`);
test("UX-21: a Back lying under an open modal is not pressed; under a plain cover it still fails", async () => {
  const m = await probeBack(site({ "/settings": COVER('role="dialog" aria-modal="true"') }), "http://ux.test/settings");
  assert.equal(m.trips.length, 1, JSON.stringify(m));
  assert.equal(m.trips[0].own, null, JSON.stringify(m));
  assert.ok(m.trips[0].history, JSON.stringify(m));
  assert.deepEqual(scoreBack(m), []);
  const plain = await probeBack(site({ "/settings": COVER("") }), "http://ux.test/settings");
  assert.match(scoreBack(plain)[0].what, /nothing happened/);
});
