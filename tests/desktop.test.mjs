// UX-25: a shop page hid four short facts below the desktop fold beside an empty half screen.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import { spawn } from "node:child_process";
import { chromium } from "playwright-core";
import { launch, openPage, shut } from "../lib/browser.mjs";
import { freeRooms, scoreDesktop } from "../lib/desktop.mjs";

const src = fs.readFileSync(new URL("../lib/desktop.mjs", import.meta.url), "utf8");
const collect = src.slice(src.indexOf("function desktopCollect"), src.indexOf("// end desktopCollect"));
let browser, page;
before(async () => {
  browser = await launch(chromium);
  page = await openPage(await browser.newContext({ viewport: { width: 1440, height: 900 } }));
});
after(() => shut(browser));
const html = (body) => `<!doctype html><body style="margin:0;font:16px/1.5 sans-serif">${body}</body>`;
const see = async (body) => { await page.setContent(html(body)); return page.evaluate(`(${collect})()`); };
const judge = async (body, kind = "app") => scoreDesktop(await see(body), kind);
const HERO = '<header>Shop</header><main><section style="height:900px"><h1>Bottle</h1><p>$39</p><button>Add to bag</button></section>';
const FACTS = "<ul><li>Double wall steel</li><li>Weighs 340 g</li><li>Fits a bike cage</li></ul></main>";

test("a few facts below the fold beside an empty screen fail, and are named", async () => {
  const f = await judge(HERO + FACTS);
  assert.equal(f.length, 1);
  assert.deepEqual([f[0].id, f[0].level], ["UX-25", "fail"]);
  assert.match(f[0].what, /"Double wall steel".*1440 x 900/);
});

test("the same facts blown up over two screens are still a few facts", async () => {
  const big = '<div style="height:500px;font-size:110px">Double wall</div>'.repeat(1) + '<div style="font-size:110px">Weighs 340 g</div>';
  assert.equal((await judge(`${HERO}${big}</main>`))[0]?.level, "fail");
});

test("facts said on the first screen may be shown again, large, below", async () => {
  const first = HERO.replace("<button>", "<p>Double wall steel</p><p>Weighs 340 g</p><p>Fits a bike cage</p><button>");
  assert.deepEqual(await judge(first + FACTS), []);
});

test("a full first screen may scroll", async () => {
  const card = '<div style="width:300px;height:180px">A card with words in it, and more words, enough for a card of this size here</div>';
  assert.deepEqual(await judge(`<main style="display:flex;flex-wrap:wrap;gap:16px;padding:16px">${card.repeat(24)}</main>`), []);
});

test("a photo fills space, set as an image or as a background; a plain colour does not", async () => {
  const px = "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==";
  assert.deepEqual(await judge(`<main><img src="${px}" style="display:block;width:1440px;height:900px">${FACTS}`), []);
  assert.deepEqual(await judge(`<main><div style="height:900px;background:url(${px})"></div>${FACTS}`), []);
  assert.equal((await judge(`<main><div style="height:900px;background:linear-gradient(#123,#456)"></div>${FACTS}`)).length, 1);
});

test("the footer, fixed bars, hidden and clipped text are not content below the fold", async () => {
  assert.deepEqual(await judge(`${HERO}</main><footer>Imprint and terms</footer><p hidden>Nope</p>`), []);
  assert.deepEqual(await judge(`${HERO}<div style="height:20px;overflow:hidden"><p style="margin-top:60px">Clipped away</p></div></main>`), []);
  assert.deepEqual(await judge(`${HERO}<div style="height:200px"></div></main><div style="position:fixed;top:905px">Out of sight</div>`), []);
});

test("text that fades in on scroll is counted", async () => {
  assert.equal((await judge(HERO + FACTS.replace("<ul>", '<ul style="opacity:0">'))).length, 1);
});

test("a long list in a narrow column is a warning, not a failure", async () => {
  const f = await judge(`<main><div style="width:300px">${Array.from({ length: 90 }, (_, i) => `<div>Item ${i}</div>`).join("")}</div></main>`);
  assert.deepEqual(f.map((x) => x.level), ["warn"]);
});

test("when only what comes next fits, it is a warning", async () => {
  const later = `<div style="margin-top:900px">${"<p>Many different words of a long page that goes on and on and never seems to end at all today</p>".replace("Many", "Several").repeat(1)}${Array.from({ length: 160 }, (_, i) => `<p style="width:1300px">Row ${i} of a long page with a good number of words in every single row, right across the window from one side to the other</p>`).join("")}</div>`;
  const f = await judge(`${HERO}<p>One more fact</p>${later}</main>`);
  assert.deepEqual(f.filter((x) => /comes next/.test(x.what)).map((x) => x.level), ["warn"]);
});

test("an article may run down the page; its lines may not run across the window", async () => {
  assert.deepEqual(await judge(HERO + FACTS, "reading"), []);
  const para = "word ".repeat(200);
  assert.match((await judge(`<main><p>${para}</p></main>`, "reading"))[0].what, /characters a line/);
  assert.deepEqual(await judge(`<main><p style="max-width:70ch">${para}</p></main>`, "reading"), []);
});

test("free room keeps clear of the content and of the header", async () => {
  const m = { w: 1440, h: 900, lines: [], boxes: [{ x: 0, y: 0, w: 100, h: 60, bar: true }, { x: 100, y: 100, w: 600, h: 700 }] };
  const [r] = freeRooms(m);
  assert.ok(r.x >= 724 && r.y >= 60 && r.x + r.w <= 1420, JSON.stringify(r));
  assert.deepEqual(freeRooms({ w: 1440, h: 900, lines: [], boxes: [{ x: 0, y: 0, w: 1440, h: 900 }] }), []);
});

test("ux-audit measures the desktop screen without --shots", async () => {
  const srv = http.createServer((q, r) => { r.setHeader("content-type", "text/html"); r.end(html(HERO + FACTS)); }).listen(0);
  await new Promise((r) => srv.once("listening", r));
  const run = () => new Promise((done) => {
    let out = "";
    const p = spawn(process.execPath, ["bin/ux-audit.mjs", `http://localhost:${srv.address().port}/`, "--no-brand", "--screen", "app"]);
    p.stdout.on("data", (d) => (out += d));
    p.on("close", (code) => done({ code, out }));
  });
  const site = await run();
  srv.close();
  assert.match(site.out, /FAIL UX-25/);
  assert.equal(site.code, 1);
});
