import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { chromium } from "playwright-core";
import { confirmOverDeco } from "../lib/overdeco.mjs";
import { launch, openPage, shut } from "../lib/browser.mjs";

const src = fs.readFileSync(new URL("../lib/collect.js", import.meta.url), "utf8").replace(/^[\s\S]*?(function uxCollect)/, "$1");
let browser, page;
before(async () => {
  browser = await launch(chromium);
  page = await openPage(await browser.newContext({ viewport: { width: 390, height: 664 } }));
});
after(() => shut(browser));

const svg = (body) => `url('data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='390' height='80' preserveAspectRatio='none'>${body}</svg>`).replace(/'/g, "%27")}')`;
const FENCE = svg(`<g fill='#7a2a10'>${Array.from({ length: 20 }, (_, i) => `<rect x='${i * 20}' y='0' width='6' height='80'/>`).join("")}<rect x='0' y='30' width='390' height='6'/></g>`);
const CLOUD = svg(`<ellipse cx='120' cy='40' rx='160' ry='38' fill='#ffffff'/>`);
const RIDGE = svg(`<path d='M0 60 Q100 45 200 60 T390 60 V80 H0 Z' fill='#7d8fae'/>`);
const run = async (layer) => {
  await page.setContent(`<!doctype html><body style="margin:0;font:16px/1.5 sans-serif"><main><section style="position:relative;height:300px;overflow:hidden;background:#bcdcf8">
    <div style="position:absolute;left:0;right:0;bottom:0;height:80px;background:${layer} 0 0/100% 100% no-repeat"></div>
    <h1 style="position:absolute;top:230px;left:16px;right:16px;margin:0;font:bold 28px/1.2 sans-serif;color:#1d1d1d">Shoot the farm before dinner</h1>
    </section><p style="height:400px">Body text</p></main></body>`);
  await page.evaluate(() => new Promise((r) => setTimeout(r, 100)));
  const m = await page.evaluate(`(${src})({})`);
  return { cands: m.overDeco, hits: await confirmOverDeco(page, m.overDeco) };
};

test("a dark fence strip through the line is confirmed", async () => {
  const { cands, hits } = await run(FENCE);
  assert.ok(cands.length >= 1, "box overlap not found");
  assert.ok(hits.length >= 1 && /Shoot the farm/.test(hits[0].text), JSON.stringify(hits));
});

test("a soft white cloud behind dark text is not", async () => {
  const { cands, hits } = await run(CLOUD);
  assert.ok(cands.length >= 1, "expected a box-overlap candidate");
  assert.deepEqual(hits, []);
});

test("a ridge whose box overlaps the line but whose paint stays below it is not", async () => {
  const { cands, hits } = await run(RIDGE);
  assert.ok(cands.length >= 1, "expected a box-overlap candidate");
  assert.deepEqual(hits, []);
});

test("the page is left as it was: text colour and the decoration's visibility restored", async () => {
  await run(FENCE);
  const st = await page.evaluate(() => ({ c: getComputedStyle(document.querySelector("h1")).color, v: getComputedStyle(document.querySelector("[data-ux-deco]")).visibility }));
  assert.deepEqual(st, { c: "rgb(29, 29, 29)", v: "visible" });
});

// The real page stacked three layers (ridge, hills, fence) under the line: hiding one at a time left the others there,
// so nothing changed and the defect passed. All the decorations crossing a line are hidden together.
test("stacked layers (a fence over hills) are judged together", async () => {
  const HILLS = svg(`<rect x='0' y='0' width='390' height='80' fill='#4f7a35'/>`);
  await page.setContent(`<!doctype html><body style="margin:0"><main><section style="position:relative;height:300px;overflow:hidden;background:#bcdcf8">
    <div style="position:absolute;z-index:1;left:0;right:0;bottom:0;height:80px;background:${FENCE} 0 0/100% 100% no-repeat"></div>
    <div style="position:absolute;left:0;right:0;bottom:0;height:80px;background:${HILLS} 0 0/100% 100% no-repeat"></div>
    <p style="position:absolute;top:236px;left:16px;right:16px;margin:0;font:18px/1.5 sans-serif;color:#555">Runs entirely in your browser</p>
    </section><p style="height:400px">Body text</p></main></body>`);
  await page.evaluate(() => new Promise((r) => setTimeout(r, 100)));
  const m = await page.evaluate(`(${src})({})`);
  const hits = await confirmOverDeco(page, m.overDeco);
  assert.ok(hits.length >= 1 && /Runs entirely/.test(hits[0].text), JSON.stringify({ c: m.overDeco.map((c) => c.decos), hits }));
});
