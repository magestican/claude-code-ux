import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import { spawn } from "node:child_process";
import { chromium } from "playwright-core";
import { launch, openPage, shut } from "../lib/browser.mjs";
import { scoreWall, screenKind, installsAsApp } from "../lib/wall.mjs";

const src = fs.readFileSync(new URL("../lib/wall.mjs", import.meta.url), "utf8");
const collect = src.slice(src.indexOf("function wallCollect"), src.indexOf("// end wallCollect"));
const words = (n, w = "word") => Array.from({ length: n }, (_, i) => w + i).join(" ");
let browser, page;
before(async () => {
  browser = await launch(chromium);
  page = await openPage(await browser.newContext({ viewport: { width: 390, height: 664 } }));
});
after(() => shut(browser));
const see = async (body, head = "") => {
  await page.setContent(`<!doctype html><head>${head}</head><body style="margin:0;font:16px/1.5 sans-serif">${body}</body>`);
  return page.evaluate(`(${collect})()`);
};
const app = async (body) => scoreWall((await see(body)).runs, "app");

test("a paragraph over 20 words on an app screen fails and is named; 20 words pass", async () => {
  const f = await app(`<main><h1>Squat</h1><p>${words(21)}</p></main>`);
  assert.equal(f.length, 1);
  assert.equal(f[0].id, "UX-24");
  assert.equal(f[0].level, "fail");
  assert.match(f[0].what, /21 words .*word0 word1/);
  assert.deepEqual(await app(`<main><p>${words(20)}</p></main>`), []);
});

test("inline spans, bold and <br> do not split a wall; sibling blocks are separate lines", async () => {
  assert.equal((await app(`<p>${words(8)} <b>${words(8)}</b><br><span>${words(8)}</span></p>`)).length, 1);
  assert.deepEqual(await app(`<div><p>${words(12)}</p><p>${words(12)}</p></div>`), []);
});

test("a wall inside a button is still a wall", async () => {
  assert.equal((await app(`<button>${words(25)}</button>`)).length, 1);
});

test("many short lines add up to a wall; a coach's few lines do not", async () => {
  const f = await app(`<main>${`<p>${words(8)}</p>`.repeat(7)}</main>`);
  assert.equal(f.length, 1);
  assert.match(f[0].what, /wall of short lines: 56 words in 7 lines/);
  assert.deepEqual(await app(`<main>${`<p>${words(8)}</p>`.repeat(4)}</main>`), []);
});

test("labels, controls, tables and the site bars are not prose lines", async () => {
  const eight = words(8);
  assert.deepEqual(await app(`<header><p>${eight}</p></header>
    <main>${`<button style="display:block">${eight}</button>`.repeat(6)}</main>`), []);
  assert.deepEqual(await app(`<table>${`<tr><td>${eight}</td></tr>`.repeat(7)}</table>`), []);
  assert.deepEqual(await app(`<header>${`<p>${eight}</p>`.repeat(6)}</header>`), []);
  assert.deepEqual(await app("<p style=\"margin:0\">Front squat hold</p>".repeat(20)), []);
});

test("only what is seen counts: below the fold, clipped, hidden and covered text do not", async () => {
  const w = words(40);
  assert.deepEqual(await app(`<div style="height:700px"></div><p>${w}</p>`), []);
  assert.deepEqual(await app(`<div style="height:20px;overflow:hidden"><p style="margin:0">${words(40, "longer")}</p></div>`), []);
  assert.deepEqual(await app(`<p style="opacity:0">${w}</p><p style="visibility:hidden">${w}</p><p hidden>${w}</p>`), []);
  assert.deepEqual(await app(`<p>${w}</p><div style="position:fixed;inset:0;background:#fff">Go</div>`), []);
  assert.equal((await app(`<p>${w}</p><div style="position:fixed;inset:0;background:rgba(0,0,0,.4)">Go</div>`)).length, 1);
});

test("Japanese, written without spaces, is counted in words", async () => {
  assert.equal((await app(`<p>${"今日は胸と背中を鍛えます。".repeat(5)}</p>`)).length, 1);
});

test("reading matter is recognised and never judged; an app's small cards are not reading matter", async () => {
  const p = `<p>${words(40)}</p>`;
  assert.equal((await see(`<main><article><h1>Gold</h1>${p.repeat(5)}</article></main>`)).reading, true);
  assert.equal((await see(p, '<meta property="og:type" content="article">')).reading, true);
  assert.equal((await see(p, '<script type="application/ld+json">{"@type":"NewsArticle"}</script>')).reading, true);
  assert.equal((await see(`<main>${`<article><h2>Card</h2><p>${words(30)}</p></article>`.repeat(6)}</main>`)).reading, false);
  const card = `<article><h2>Card</h2>${`<p>${words(30)}</p>`.repeat(5)}</article>`;
  assert.equal((await see(`<main>${card}${card}</main>`)).reading, false, "no one article holds most of the page");
  assert.deepEqual(scoreWall([{ text: "x", words: 90, y: 0 }], "reading"), []);
});

test("an app fails, an unmarked site is warned, --screen outranks what the page says", () => {
  assert.equal(screenKind({ reading: false, app: true }), "app");
  assert.equal(screenKind({ reading: true, app: true }), "reading");
  assert.equal(screenKind({ reading: false, app: null }), "unknown");
  assert.equal(screenKind({ asked: "app", reading: true }), "app");
  assert.equal(scoreWall([{ text: "x", words: 30, y: 0 }], "unknown")[0].level, "warn");
});

// Whole-app on purpose, one test: that ux-audit runs the check, reads the manifest and exits 1 cannot be seen lower down.
test("ux-audit fails an installable app's wall and leaves its privacy page alone", async () => {
  const srv = http.createServer((q, s) => {
    if (q.url === "/m.json") return s.end('{"display":"standalone"}');
    if (q.url === "/nothing") return s.end("<h1>not json</h1>");
    s.setHeader("content-type", "text/html");
    s.end(`<link rel="manifest" href="/m.json"><main><h1>Squat</h1><p>${words(30)}</p></main>`);
  });
  await new Promise((r) => srv.listen(0, r));
  const at = `http://localhost:${srv.address().port}`;
  try {
    assert.equal(await installsAsApp(page, `${at}/m.json`), true);
    assert.equal(await installsAsApp(page, `${at}/nothing`), null);
    let out = "";
    const p = spawn(process.execPath, ["bin/ux-audit.mjs", `${at}/squat`, `${at}/privacy`, "--no-brand"]);
    p.stdout.on("data", (c) => (out += c));
    await new Promise((r) => p.on("close", r));
    const [squat, privacy] = out.split(/^(?=(?:PASS|FAIL) http)/m).filter((x) => x.includes("http"));
    assert.match(squat, /FAIL UX-24 wall of text: 30 words/);
    assert.doesNotMatch(privacy, /UX-24/);
  } finally { srv.close(); }
});
