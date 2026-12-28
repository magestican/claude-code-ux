import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { settle } from "../lib/settle.mjs";
import { launch, openPage, shut } from "../lib/browser.mjs";

let browser, page;
before(async () => {
  browser = await launch(chromium);
  page = await openPage(await browser.newContext({ viewport: { width: 390, height: 664 } }));
});
after(() => shut(browser));

test("measures after a late one-shot animation ends, not in the middle of it", async () => {
  await page.setContent(`<!doctype html><body style="margin:0"><main id="m" style="padding:16px">Text</main>
    <div style="width:20px;height:20px" id="sun"></div>
    <script>
      document.getElementById('sun').animate([{opacity:1},{opacity:.5}], {duration:500, iterations: Infinity});
      setTimeout(() => document.getElementById('m').animate(
        [{transform:'none'},{transform:'translateX(-24px)'},{transform:'none'}], {duration:700}), 200);
    </script></body>`);
  await page.waitForTimeout(250); // the nudge is running now
  await settle(page, { quietMs: 300, maxMs: 4000 });
  const x = await page.evaluate(() => document.getElementById("m").getBoundingClientRect().x);
  assert.equal(x, 0);
});

test("returns at once on a still page, and gives up after maxMs on one that never stops", async () => {
  await page.setContent(`<!doctype html><body><p>still</p></body>`);
  let t = Date.now();
  await settle(page, { quietMs: 200, maxMs: 3000 });
  assert.ok(Date.now() - t < 1500, `still page took ${Date.now() - t} ms`);
  await page.setContent(`<!doctype html><body><p id="p">x</p><script>
    setInterval(() => document.getElementById('p').animate([{opacity:1},{opacity:0}], {duration:300}), 100);
  </script></body>`);
  t = Date.now();
  await settle(page, { quietMs: 200, maxMs: 1000 });
  assert.ok(Date.now() - t < 2500, `restless page took ${Date.now() - t} ms`);
});
