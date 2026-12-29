import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { chromium } from "playwright-core";
import { covered } from "../lib/score.mjs";
import { launch, openPage, shut } from "../lib/browser.mjs";

const src = fs.readFileSync(new URL("../lib/collect.js", import.meta.url), "utf8")
  .replace(/^[\s\S]*?(function uxCollect)/, "$1");
let browser, page;
before(async () => {
  browser = await launch(chromium);
  page = await openPage(await browser.newContext({ viewport: { width: 390, height: 664 } }));
});
after(() => shut(browser));

const run = async (html) => {
  await page.setContent(`<!doctype html><body style="margin:0;font:16px/1.5 sans-serif">${html}</body>`);
  return page.evaluate(`(${src})({})`);
};
const at = (m, y) => m.boxes.filter((b) => y >= b.y && y < b.y + b.h).map((b) => b.kind);

test("text inside <cite> is marked as a citation, other text is not", async () => {
  const m = await run(`<main><p>Chamber 80.00 m (Harbour register, 2026-10-08).</p>
    <dl><dd>80.00 m <cite class="src"><a href="#">Harbour register</a>, 2026-10-08</cite></dd></dl></main>`);
  const c = m.boxes.filter((b) => b.kind === "content");
  assert.ok(c.some((b) => b.cite && /Harbour register/.test(b.text)), JSON.stringify(c));
  assert.ok(c.some((b) => !b.cite && /Chamber/.test(b.text)), JSON.stringify(c));
});

test("table cells carry their table, other text does not", async () => {
  const m = await run(`<main><p>Smallest 45.30 x 7.80 m</p><table><caption>Chamber figures 2026</caption>
    <tr><td>45.30 x 7.80 m</td></tr><tr><td>45.30 x 7.80 m</td></tr></table></main>`);
  const c = m.boxes.filter((b) => b.kind === "content");
  const cells = c.filter((b) => b.tbl != null);
  assert.equal(cells.length, 2, JSON.stringify(c));
  assert.equal(cells[0].tbl, cells[1].tbl);
  assert.ok(c.some((b) => /Smallest/.test(b.text) && b.tbl == null));
  assert.ok(c.some((b) => /caption|Chamber figures/.test(b.text) && b.tbl == null));
});

test("tiles of one grid and items of one list carry their set", async () => {
  const m = await run(`<main><p>Total 9 exercises</p>
    <nav style="display:grid;grid-template-columns:1fr 1fr"><a class="t" href="#a"><span>Bands</span><span>9 exercises</span></a>
    <a class="t" href="#b"><span>Bench</span><span>9 exercises</span></a><a class="t" href="#c"><span>Box</span><span>3 exercises</span></a></nav>
    <ul><li>4 sets</li><li>4 sets</li></ul>
    <div style="display:grid"><p>Only 2 sets</p></div>
    <div style="display:grid;gap:12px"><section class="card">Due 10 December 2026</section><section class="card">Sent 10 December 2026</section></div></main>`);
  const c = m.boxes.filter((b) => b.kind === "content");
  const tiles = c.filter((b) => /exercises/.test(b.text) && b.tbl != null);
  assert.equal(tiles.length, 3, JSON.stringify(c));
  assert.equal(tiles[0].tbl, tiles[1].tbl);
  const items = c.filter((b) => /4 sets/.test(b.text));
  assert.equal(items.length, 2, JSON.stringify(c));
  assert.ok(items[0].tbl != null && items[0].tbl === items[1].tbl && items[0].tbl !== tiles[0].tbl);
  assert.ok(c.some((b) => /Total/.test(b.text) && b.tbl == null));
  assert.ok(c.some((b) => /Only 2 sets/.test(b.text) && b.tbl == null));
  // a one-column grid is a page of sections, not a set of tiles: a date said in two of its cards is still a repeat
  assert.equal(c.filter((b) => /December/.test(b.text) && b.tbl == null).length, 2, JSON.stringify(c));
});

test("boxed link tiles of a tile set count as content, padding included", async () => {
  const tile = "display:block;padding:40px 16px;background:#222;border:1px solid #444";
  const bare = "display:block;padding:40px 16px";
  const grid = (st, cols) => `<main><nav style="display:grid;${cols}gap:12px">
    <a class="t" href="#a" style="${st}">A</a><a class="t" href="#b" style="${st}">B</a></nav></main>`;
  const big = (m) => m.boxes.some((b) => b.kind === "content" && b.h >= 100);
  const two = "grid-template-columns:1fr 1fr;";
  const tiles = await run(grid(tile, two));
  assert.ok(big(tiles), JSON.stringify(tiles.boxes));
  const plain = await run(grid(bare, two));
  assert.ok(!big(plain), JSON.stringify(plain.boxes));
  const column = await run(grid(tile, ""));
  assert.ok(!big(column), JSON.stringify(column.boxes));
});

// /en/london/: the section tab bar is position:sticky;top:0 but sits in the flow at y ~ 200 on the first
// screen. It was taken for a floating layer, so its row counted as blank (an 84 px "dead band").
test("a sticky bar that is not stuck is part of the page, not a float", async () => {
  const m = await run(`<header style="height:60px">Site</header><main><h1 style="margin:0;height:120px">Title</h1>
    <nav style="position:sticky;top:0;height:48px;background:#fff">Today Week Year</nav>
    <p style="margin:0">Body text of the page that is long enough</p></main>`);
  assert.equal(m.floats.length, 0, JSON.stringify(m.floats));
  assert.ok(at(m, 200).some((k) => k !== "blank"), JSON.stringify(m.boxes));
});

test("a sticky bar that IS stuck over content is still a float", async () => {
  await page.setContent(`<!doctype html><body style="margin:0"><main><p style="height:900px">a long first paragraph of text here</p>
    <div style="position:sticky;bottom:0;top:auto;height:40px;background:#000;color:#fff">Promo bar</div>
    <p style="height:2000px">more</p></main></body>`);
  const m = await page.evaluate(`(${src})({})`);
  assert.ok(m.floats.some((f) => /Promo/.test(f.label)), JSON.stringify(m.floats));
});

// /en/festivals/<slug>/: "Type your city" is the page's own tool, under the h1 inside <main>. A site search in
// the header, or one above the h1, is still chrome.
test("a search form inside main below the h1 is content; a header search is chrome", async () => {
  const m = await run(`<header role="banner" style="height:50px"><form role="search" style="height:40px"><input></form></header>
    <main><h1 style="margin:0;height:50px">Festival</h1><form role="search" style="height:60px"><input style="height:50px"></form></main>`);
  assert.deepEqual([...new Set(at(m, 20))], ["chrome"]);
  assert.ok(at(m, 125).includes("content") && !at(m, 125).includes("chrome"), JSON.stringify(m.boxes));
});

test("a search form above the h1 in main stays chrome", async () => {
  const m = await run(`<main><form role="search" style="height:60px"><input style="height:50px"></form><h1 style="margin:0">Results</h1></main>`);
  assert.ok(at(m, 20).includes("chrome"), JSON.stringify(m.boxes));
});

// Card padding + section gap + card padding (16 + 20 + 16, the spacing rule's own minimums) read as one
// 52 px dead band. The visible edges of boxed blocks are reported so the score can split runs there.
test("the visible edges of a card are reported", async () => {
  const m = await run(`<main><div style="margin:100px 0 0;height:80px;background:#f3f3f3">card</div></main>`);
  assert.ok(m.edges.some((y) => Math.abs(y - 100) <= 1) && m.edges.some((y) => Math.abs(y - 180) <= 1), JSON.stringify(m.edges));
});

test("a plain wrapper with no background or border adds no edge", async () => {
  const m = await run(`<main><div style="margin:100px 0 0;height:80px">text</div></main>`);
  assert.deepEqual(m.edges, []);
});

test("a link inside a closed <details> is not a tap target; opened, it is", async () => {
  const html = `<main><details><summary style="display:block;height:44px">Why</summary><p><a href="/x" style="display:block">Calendar</a></p></details></main>`;
  const closed = await run(html);
  assert.ok(!closed.targets.some((t) => /Calendar/.test(t.label) || (t.label === "A")), JSON.stringify(closed.targets));
  const open = await run(html.replace("<details>", "<details open>"));
  assert.ok(open.targets.some((t) => /Calendar/.test(t.label)), JSON.stringify(open.targets));
});

test("a tall header that holds the page's h1 is content, not chrome", async () => {
  const m = await run(`<header style="height:1200px"><nav style="height:40px">Writing Contact</nav>
    <h1 style="margin:0">Sam Rivers</h1><p>A designer who makes small tools for large teams</p></header><main><p>x</p></main>`);
  assert.ok(at(m, 20).includes("chrome"), JSON.stringify(m.boxes));
  assert.ok(at(m, 60).includes("content") && !at(m, 60).includes("chrome"), JSON.stringify(m.boxes));
});

test("a header that holds the h1 and the page's own figures is content, not chrome", async () => {
  const body = (figures) => `<header style="height:200px"><h1 style="margin:0;font-size:20px">Tip calculator</h1><p>Each person pays 0.00</p>${figures}</header><main><p>Bill</p></main>`;
  for (const figures of ["<dl><dt>Tip</dt><dd>0.00</dd></dl>", "<output>0.00</output>"]) {
    const m = await run(body(figures));
    assert.ok(at(m, 10).includes("content") && !at(m, 10).includes("chrome"), JSON.stringify(m.boxes));
  }
  assert.ok(at(await run(body("")), 10).includes("chrome"));
});

test("a short header bar with a logo h1 stays chrome", async () => {
  const m = await run(`<header style="height:56px"><h1 style="margin:0;font-size:20px">Site</h1></header><main><p>Body</p></main>`);
  assert.ok(at(m, 10).includes("chrome") && !at(m, 10).includes("content"), JSON.stringify(m.boxes));
});

test("a pinned full-screen map is content, not a float", async () => {
  const m = await run(`<header style="position:fixed;top:0;width:100%;height:48px;background:#fff">Atlas</header>
    <section class="maplibregl-map" style="position:fixed;top:48px;left:0;right:0;bottom:0"><canvas style="width:100%;height:100%"></canvas></section>`);
  assert.ok(at(m, 300).includes("content"), JSON.stringify(m.boxes));
  assert.equal(m.floats.length, 0, JSON.stringify(m.floats));
});

test("a pinned backdrop behind the page (negative z-index) is neither a float nor decoration", async () => {
  const m = await run(`<div style="position:fixed;inset:0;z-index:-1"><img style="width:100%;height:100%"
    src="data:image/gif;base64,R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw=="></div>
    <main><h1 style="margin:0">Music to work to</h1><p style="margin:0">Lofi that loops quietly while you work.</p></main>`);
  assert.equal(m.floats.length, 0, JSON.stringify(m.floats));
  assert.ok(!at(m, 300).includes("decoration"), JSON.stringify(m.boxes));
});

test("the page end is the bottom of its last text or picture, not the min-height box", async () => {
  const short = await run(`<div style="min-height:100vh"><main><h1 style="margin:0;height:60px">Writing</h1>
    <p style="margin:0;height:40px">One post so far, with a short summary line.</p></main></div>`);
  assert.ok(short.pageEnd > 70 && short.pageEnd <= 110, String(short.pageEnd)); // the line of text, not the 664 px box
  const long = await run(`<main><h1 style="margin:0">Title</h1><p style="margin:2000px 0 0">Far below</p></main>`);
  assert.ok(long.pageEnd > 664, String(long.pageEnd));
  const pic = await run(`<main><h1 style="margin:0">Title</h1><svg width="100" height="300" style="display:block;margin-top:300px"></svg></main>`);
  assert.ok(pic.pageEnd > 600, String(pic.pageEnd));
});

test("a pinned full-screen layer ON TOP of the page is still a float", async () => {
  const m = await run(`<main><p style="height:900px">long text of the page here</p></main>
    <div style="position:fixed;inset:0;z-index:5;background:rgb(0 0 0 / .5)">Subscribe to our newsletter</div>`);
  assert.ok(m.floats.length >= 1, JSON.stringify(m.floats));
});

test("a game's full-screen fixed screens over an empty flow are content, not floats; their buttons are actions", async () => {
  const m = await run(`<canvas style="position:fixed;inset:0;width:100vw;height:100vh"></canvas>
    <section style="position:fixed;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center">
      <h1 style="margin:0">Lanternfall</h1><p style="margin:0">Climb before dark.</p><button>Play</button></section>
    <a href="/" style="position:fixed;top:8px;left:8px">Arcade</a>`);
  assert.ok(at(m, 332).includes("content") || m.boxes.some((b) => b.kind === "content" && /Lanternfall/.test(b.text)), JSON.stringify(m.boxes));
  assert.ok(!m.floats.some((f) => /Lanternfall|Play/.test(f.label)), JSON.stringify(m.floats));
  assert.ok(m.floats.some((f) => /Arcade/.test(f.label)), "a small pinned control is still a float: " + JSON.stringify(m.floats));
  assert.deepEqual(m.actions.map((a) => a.label), ["Play"], JSON.stringify(m.actions));
  // the screen's bottom is the viewport's bottom, but it is not a tab bar: its ink is where the page ends (else
  // pageEnd = 0 and score.mjs finds no content at all, UX-05)
  assert.ok(m.pageEnd > 300, String(m.pageEnd));
  // a full-screen screen is the page without any canvas too (a menu drawn in HTML)
  const menu = await run(`<section style="position:fixed;inset:0"><h1>Lanternfall</h1><button>Play</button></section>`);
  assert.deepEqual(menu.actions.map((x) => x.label), ["Play"], JSON.stringify(menu.actions));
});

test("a pinned sheet (not full screen) over a game is still a float", async () => {
  const m = await run(`<canvas style="position:fixed;inset:0;width:100vw;height:100vh"></canvas>
    <div style="position:fixed;left:0;right:0;bottom:0;height:300px;background:#fff"><p>Settings</p><button>Close</button></div>`);
  assert.ok(m.floats.some((f) => /Settings/.test(f.label)), JSON.stringify(m.floats));
  assert.equal(m.actions.length, 0, JSON.stringify(m.actions));
});

test("actions: a game's pinned buttons over its full-screen canvas count, those that only leave or stop do not", async () => {
  const canvas = `<canvas style="position:fixed;inset:0;width:100vw;height:100vh"></canvas>`;
  const top = `<div style="position:fixed;left:8px;top:8px"><button aria-label="Back"></button><button aria-label="Pause"></button><button aria-label="Sound off"></button><a href="/">Arcade</a></div>`;
  const tools = `<div style="position:fixed;right:8px;bottom:80px"><button aria-label="Mist the nest"></button></div>
    <div style="position:fixed;left:8px;bottom:8px"><button aria-label="Rose leaf"></button></div>`;
  const names = async (html) => (await run(`<style>button{width:50px;height:50px}</style>${html}`)).actions.map((a) => a.label);
  assert.deepEqual(await names(canvas + top + tools), ["Mist the nest", "Rose leaf"]);
  assert.deepEqual(await names(canvas + top), [], "only ways out: still a dead end");
  assert.deepEqual(await names(`<p>An article</p>${tools}`), [], "not a game: a pinned button is not the page's action");
  assert.deepEqual(await names(`<canvas style="position:fixed;left:0;top:0;width:200px;height:200px"></canvas>${tools}`), [], "a small canvas is not a game screen");
});

test("a pinned bottom tab bar (nav) is chrome, not a float; a pinned bottom CTA still is", async () => {
  const tabs = await run(`<main style="padding-bottom:49px"><p style="height:900px">long text</p></main>
    <nav style="position:fixed;left:0;right:0;bottom:0;height:49px;background:#fff"><a href="#">Today</a> <a href="#">Plan</a></nav>`);
  assert.equal(tabs.floats.length, 0, JSON.stringify(tabs.floats));
  assert.ok(at(tabs, 640).includes("chrome"), JSON.stringify(tabs.boxes));
  const cta = await run(`<main><p style="height:900px">long text</p></main>
    <div style="position:fixed;left:0;right:0;bottom:0;height:49px;background:#fff"><button>Buy now</button></div>`);
  assert.ok(cta.floats.length >= 1, JSON.stringify(cta.floats));
});

test("a small pinned canvas widget is still a float", async () => {
  const m = await run(`<main><p style="height:900px">long text</p></main><canvas style="position:fixed;right:8px;bottom:8px;width:80px;height:80px"></canvas>`);
  assert.ok(m.floats.length >= 1, JSON.stringify(m.floats));
});

test("a stretched link is as big as the card its ::after covers", async () => {
  const m = await run(`<style>.s::after{content:"";position:absolute;inset:0}</style>
    <article style="position:relative;width:300px;height:200px"><h3 style="margin:0;font:16px/1.2 sans-serif">
    <a class="s" href="/x">Hiker returns home</a></h3></article>
    <p><a href="/y" style="font:12px/1 sans-serif">tiny</a></p>`);
  const hiker = m.targets.find((t) => /Hiker/.test(t.label));
  assert.ok(hiker && hiker.h >= 200 && hiker.w >= 300, JSON.stringify(m.targets));
  const tiny = m.targets.find((t) => /tiny/.test(t.label));
  assert.ok(tiny && tiny.h < 24, JSON.stringify(m.targets));
});

test("a picture clipped by an overflow:hidden parent is measured only where it shows", async () => {
  const m = await run(`<header style="height:72px;background:#fff">Logo</header>
    <main><section style="position:relative;overflow:hidden;height:400px">
    <span style="position:absolute;left:0;right:0;top:-63px;height:500px;background:url(data:image/gif;base64,R0lGODlhAQABAAAAACw=)"></span>
    <h1 style="position:relative;margin:0">Hire a cleaner</h1></section></main>`);
  assert.ok(!at(m, 30).includes("decoration"), JSON.stringify(m.boxes));
  assert.ok(at(m, 30).includes("chrome"), JSON.stringify(m.boxes));
  assert.ok(at(m, 300).includes("decoration"), JSON.stringify(m.boxes));
});

test("a radio inside its label is as big as the label; a lone checkbox is not", async () => {
  const m = await run(`<label style="display:inline-block;width:120px;height:44px">
    <input type="radio" name="c" style="position:absolute;width:1px;height:1px;clip:rect(0 0 0 0);overflow:hidden;margin:0"> Weekly</label>
    <p><input type="checkbox" aria-label="lone" style="width:16px;height:16px;margin:0"></p>`);
  const radio = m.targets.find((t) => t.h >= 40 && t.w >= 100);
  assert.ok(radio, JSON.stringify(m.targets));
  assert.ok(!m.targets.some((t) => t.h <= 2), JSON.stringify(m.targets));
  const lone = m.targets.find((t) => /lone/.test(t.label));
  assert.ok(lone && lone.h < 24, JSON.stringify(m.targets));
});

const STRIPES = `url(&quot;data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='8' height='8'%3E%3Cpath d='M0 0h4v8H0z' fill='%23630'/%3E%3C/svg%3E&quot;)`;
const hero = (layers, h1Top = 230) => `<main><section style="position:relative;height:300px;overflow:hidden">${layers}
  <h1 style="position:absolute;top:${h1Top}px;left:16px;right:16px;margin:0;font:28px/1.2 sans-serif;z-index:2">Shoot the farm before dinner</h1>
  </section><p>Body text</p></main>`;
test("a text line crossing a decoration strip is reported", async () => {
  const m = await run(hero(`<div style="position:absolute;left:0;right:0;bottom:0;height:80px;background:${STRIPES};z-index:1"></div>`));
  assert.ok(m.overDeco.length >= 1 && /Shoot the farm/.test(m.overDeco[0].text), JSON.stringify(m.overDeco));
});

test("the band's own full sky, a flat colour or a picture clear of the text is not reported", async () => {
  const sky = await run(hero(`<div style="position:absolute;inset:0;background:linear-gradient(#9cf,#fff)"></div>`));
  assert.deepEqual(sky.overDeco, []);
  const photo = await run(hero(`<div style="position:absolute;inset:0;background:${STRIPES}"></div>`));
  assert.deepEqual(photo.overDeco, []);
  const flat = await run(hero(`<div style="position:absolute;left:0;right:0;bottom:0;height:80px;background:#6a3"></div>`));
  assert.deepEqual(flat.overDeco, []);
  const clear = await run(hero(`<div style="position:absolute;left:0;right:0;bottom:0;height:80px;background:${STRIPES}"></div>`, 60));
  assert.deepEqual(clear.overDeco, []);
  const own = await run(`<main><p style="background:${STRIPES} left center/16px no-repeat;padding-left:24px">A list item with its own bullet picture</p><p style="height:400px">More of the page below it</p></main>`);
  assert.deepEqual(own.overDeco, []);
});

test("an <img> strip under the text is reported too", async () => {
  const m = await run(hero(`<img alt="" src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" style="position:absolute;left:0;bottom:0;width:390px;height:80px">`));
  assert.ok(m.overDeco.length >= 1, JSON.stringify(m.overDeco));
});

const series = (n) => Array.from({ length: n }, (_, i) => `${i === 0 ? "M" : "L"}${(i * 600 / (n - 1)).toFixed(1)},${(40 + 30 * Math.sin(i)).toFixed(1)}`).join(" ");
test("a labelled line chart (data series) is content", async () => {
  const m = await run(`<main><h1 style="margin:0">Gold price</h1><figure style="margin:0"><div role="img" aria-label="Price chart">
    <svg viewBox="0 0 600 120" preserveAspectRatio="none" aria-hidden="true" style="display:block;width:390px;height:120px">
    <path d="${series(30)} L600,120 L0,120 Z"/></svg></div></figure></main>`);
  assert.ok(at(m, 100).includes("content") && !at(m, 100).includes("decoration"), JSON.stringify(m.boxes));
});
test("a wavy divider or an unlabelled zigzag picture stays decoration", async () => {
  const wave = await run(`<main><h1 style="margin:0">Title</h1><figure style="margin:0" role="img" aria-label="Waves"><svg viewBox="0 0 600 120" style="display:block;width:390px;height:120px">
    <path d="M0,60 C100,0 200,120 300,60 C400,0 500,120 600,60"/></svg></figure></main>`);
  assert.ok(at(wave, 100).includes("decoration"), JSON.stringify(wave.boxes));
  const hills = await run(`<main><h1 style="margin:0">Title</h1><svg viewBox="0 0 600 120" style="display:block;width:390px;height:120px">
    <path d="${series(30)} L600,120 L0,120 Z"/></svg></main>`);
  assert.ok(hills.boxes.some((b) => b.kind === "decoration"), JSON.stringify(hills.boxes));
});

test("a bottom-pinned tab bar is not the page's last ink", async () => {
  const m = await run(`<main><h1 style="margin:0;height:60px">Today</h1><p style="margin:0">One card.</p></main>
    <nav style="position:fixed;left:0;right:0;bottom:0;height:56px"><a href="#">Today</a> <a href="#">Plan</a></nav>`);
  assert.ok(m.pageEnd > 70 && m.pageEnd <= 110, String(m.pageEnd));
  const dock = await run(`<main style="min-height:100vh;display:grid;grid-template-rows:1fr auto"><p style="margin:0">Body</p>
    <footer style="position:sticky;bottom:0"><button style="height:64px">Start</button></footer></main>`);
  assert.ok(dock.pageEnd <= 40, String(dock.pageEnd));
});

test("actions: controls in the page body only, not header / nav / pinned tab bar", async () => {
  const m = await run(`<header><a href="/">Back</a></header><main><h1>Row</h1><a href="/start?x=row">Start a workout</a>
    <a href="https://shop.example/x">Buy dumbbells</a></main>
    <nav style="position:fixed;bottom:0;left:0;right:0;height:56px"><a href="/today">Today</a></nav>`);
  const labels = m.actions.map((a) => a.label);
  assert.deepEqual(labels, ["Start a workout", "Buy dumbbells"], JSON.stringify(m.actions));
  assert.equal(m.actions[1].external, true);
  assert.equal(m.actions[0].external, false);
});

test("actions: a pinned buy button counts, a pinned cookie or newsletter button does not", async () => {
  const m = await run(`<main><h1>Bottle</h1><p>Steel</p></main>
    <div style="position:fixed;bottom:0;left:0;right:0;height:56px"><button>Add to bag</button><button>Accept cookies</button><button>Subscribe</button></div>`);
  assert.deepEqual(m.actions.map((a) => a.label), ["Add to bag"], JSON.stringify(m.actions));
});

test("actions: a pinned <main> is the page's body; a pinned cookie bar is not", async () => {
  const m = await run(`<main style="position:fixed;left:0;top:0;width:200px;bottom:0"><h1>Atlas</h1><button>Plan a journey</button></main>
    <div style="position:fixed;bottom:0;right:0;width:150px;height:56px"><button>Accept cookies</button></div>`);
  assert.deepEqual(m.actions.map((a) => a.label), ["Plan a journey"], JSON.stringify(m.actions));
});

test("UX-19 collect: border sides, a ring shadow, a thin accent bar, the drawn parent; table cells skipped", async () => {
  const m = await run(`<header class="bar" style="height:44px;border-bottom:1px solid #333;box-sizing:border-box;position:relative">
      <a class="coach-pill" href="#" style="position:absolute;right:8px;top:0;height:44px;width:80px;border:1px solid #c33;border-radius:22px;box-sizing:border-box">Coach</a></header>
    <main><a class="part-tile" href="#" style="display:block;position:relative;margin:16px;height:120px;border:1px solid #444">
      <span class="accent" style="position:absolute;left:0;top:0;bottom:0;width:4px;background:#e50"></span>Back</a>
    <div class="ring" style="margin:16px;height:40px;box-shadow:0 0 0 1px #888">Ring</div>
    <div class="soft" style="margin:16px;height:40px;box-shadow:0 4px 12px 2px rgba(0,0,0,.3)">Soft</div>
    <table style="border-collapse:collapse"><tr><td style="border:1px solid #000">a</td><td style="border:1px solid #000">b</td></tr></table></main>`);
  const by = (n) => m.borders.find((b) => b.name.startsWith(n));
  const bar = by("header.bar"), pill = by("a.coach-pill"), tile = by("a.part-tile"), acc = by("span.accent");
  assert.ok(bar && pill && tile && acc, JSON.stringify(m.borders));
  assert.deepEqual(bar.draws, { t: false, r: false, b: true, l: false });
  assert.equal(bar.inset.b, 1);
  assert.equal(m.borders[pill.parent], bar);
  assert.equal(m.borders[acc.parent], tile);
  assert.deepEqual(acc.draws, { t: true, r: true, b: true, l: true });
  assert.ok(by("div.ring"), "a ring shadow draws");
  assert.ok(!by("div.soft"), "a soft drop shadow is not a line");
  assert.ok(!m.borders.some((b) => b.name === "td"), "table cells share lines by design");
});

const SHEET_PAGE = `<main><h1>A plan built from the kit you own</h1><p style="margin-top:380px">No questions first.</p></main>`;
const sheet = (attrs) => `<div ${attrs} style="position:fixed;left:0;right:0;bottom:0;height:300px;background:#fff">
  <h2>Pick your coach</h2><div style="position:relative;height:200px"><svg width="200" height="80" style="position:absolute;top:0;left:0"><rect width="200" height="80"/></svg></div></div>`;
test("an open modal sheet does not cover the page behind it", async () => {
  const m = await run(SHEET_PAGE + sheet('role="dialog" aria-modal="true"'));
  assert.deepEqual(covered(m.floats, m.contentRects), []);
  assert.deepEqual(m.overDeco, []);
  assert.ok(m.boxes.some((b) => /A plan built/.test(b.text || "")), "the page is still measured");
});
test("a native dialog opened with showModal is a modal too", async () => {
  await page.setContent(`<!doctype html><body style="margin:0">${SHEET_PAGE}<dialog style="position:fixed;top:300px;height:300px;width:300px"><p>Pick</p></dialog></body>`);
  await page.evaluate(() => document.querySelector("dialog").showModal());
  const m = await page.evaluate(`(${src})({})`);
  assert.deepEqual(covered(m.floats, m.contentRects), []);
});
test("a floating panel that is not modal, or a closed dialog, still covers live content", async () => {
  const panel = await run(SHEET_PAGE + sheet('role="dialog"'));
  assert.ok(covered(panel.floats, panel.contentRects).length >= 1, JSON.stringify(panel.floats));
  const closed = await run(SHEET_PAGE + sheet("") + `<div role="dialog" aria-modal="true" style="display:none">Closed</div>`);
  assert.ok(covered(closed.floats, closed.contentRects).length >= 1);
});
