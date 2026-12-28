import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { chromium } from "playwright-core";
import { scoreBrand, hex, isBrandColour } from "../lib/brand.mjs";
import { launch, openPage, shut } from "../lib/browser.mjs";

test("colour helpers", () => {
  assert.equal(hex("rgb(31, 95, 214)"), "#1f5fd6");
  assert.equal(hex("rgba(0, 0, 0, 0)"), null);
  assert.equal(hex("#abc"), "#aabbcc");
  assert.equal(isBrandColour("#e8412c"), true);
  assert.equal(isBrandColour("#1a1a1a"), false);
  assert.equal(isBrandColour("#f4f4f4"), false);
});

const ok = { logo: "Liftwise", icon: true, colours: [{ hex: "#121417", area: 200000 }, { hex: "#e8412c", area: 9000 }] };
const uxIds = (F) => F.map((f) => f.id + ":" + f.what.slice(0, 12));

test("a branded first screen passes UX-13 and UX-14", () => {
  assert.deepEqual(scoreBrand(ok, ["#e8412c", "#121417", "#f6f3ee"]), []);
});

test("no logo, no icon, greyscale = three UX-13 fails", () => {
  const F = scoreBrand({ logo: null, icon: false, colours: [{ hex: "#111111", area: 250000 }, { hex: "#ffffff", area: 4000 }] });
  assert.equal(F.filter((f) => f.id === "UX-13").length, 3, uxIds(F).join());
});

test("a framework default as the main colour fails UX-13", () => {
  const F = scoreBrand({ ...ok, colours: [{ hex: "rgb(59, 130, 246)", area: 9000 }] });
  assert.ok(F.some((f) => f.id === "UX-13" && /Tailwind/.test(f.what)), uxIds(F).join());
});

test("colours off the picked palette fail UX-14 (placeholder accent left in the app)", () => {
  const F = scoreBrand({ ...ok, colours: [{ hex: "#1f5fd6", area: 9000 }, { hex: "#e8412c", area: 1000 }] }, ["#e8412c", "#121417"]);
  assert.ok(F.some((f) => f.id === "UX-14"), uxIds(F).join());
});

// the collector, in a real page
let browser, page;
before(async () => { browser = await launch(chromium); page = await openPage(await browser.newContext({ viewport: { width: 390, height: 664 } })); });
after(() => shut(browser));
const src = fs.readFileSync(new URL("../lib/collect.js", import.meta.url), "utf8").replace(/^[\s\S]*?(function uxCollect)/, "$1");
const run = async (html) => { await page.setContent(`<!doctype html><body style="margin:0;font:16px/1.5 sans-serif">${html}</body>`); return (await page.evaluate(`(${src})({})`)).brand; };

test("collector: a home link in the header is the wordmark; an icon link is found; colours are read", async () => {
  const b = await run(`<link rel="icon" href="data:,"><header><a href="/">Plain Calendar</a></header>
    <main><button style="background:#e8412c;color:#fff;width:200px;height:48px">Start</button></main>`);
  assert.equal(b.logo, "Plain Calendar");
  assert.equal(b.icon, true);
  assert.ok(b.colours.some((c) => hex(c.hex) === "#e8412c" && c.area > 0), JSON.stringify(b.colours.slice(0, 5)));
});

test("collector: an h1 picture with alt text is the logo; an empty alt is not", async () => {
  const gif = "data:image/gif;base64,R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==";
  const b = await run(`<main><h1><img src="${gif}" alt="Lanternfall" width="300" height="100"></h1><button>Play</button></main>`);
  assert.equal(b.logo, "Lanternfall");
  const d = await run(`<main><h1><img src="${gif}" alt="" width="300" height="100"></h1><button>Play</button></main>`);
  assert.equal(d.logo, null);
});

test("collector: an h1 picture whose name is clipped text beside it is the logo", async () => {
  const gif = "data:image/gif;base64,R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==";
  const clip = "position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)";
  const h1 = async (inner) => (await run(`<main><h1 style="position:relative;width:300px;margin:0">${inner}</h1><button>Start</button></main>`)).logo;
  const img = (w) => `<img src="${gif}" alt="" width="${w}" height="100">`;
  assert.equal(await h1(`${img(300)}<b style="${clip}">Moss</b><span>a quiet garden</span>`), "Moss");
  assert.equal(await h1(`${img(300)}<b>Today</b>`), null, "the name shows: the picture is decoration");
  assert.equal(await h1(`${img(300)}<b style="${clip}"> </b>`), null, "no name");
  assert.equal(await h1(`${img(40)}<b style="${clip}">Section</b>`), null, "a small ornament is not a sign");
});

test("collector: a bare greyscale app has no logo and no icon", async () => {
  const b = await run(`<main style="background:#111;color:#eee"><h1>Today</h1><button>Start workout</button></main>`);
  assert.equal(b.logo, null);
  assert.equal(b.icon, false);
  assert.equal(scoreBrand(b).filter((f) => f.id === "UX-13").length, 3);
});

test("colour in the painted art counts: greyscale CSS + coloured pixels is not greyscale", () => {
  const grey = { logo: "x", icon: true, colours: [{ hex: "#14161c", area: 250000 }] };
  assert.ok(scoreBrand({ ...grey, pixelShare: 0.01 }).some((f) => /greyscale/.test(f.what)));
  assert.deepEqual(scoreBrand({ ...grey, pixelShare: 0.3 }), []);
});

test("collector + pixels: a coloured picture on a grey page is measured as colour", async () => {
  const { pixelColourShare } = await import("../lib/brand.mjs");
  await page.setContent(`<!doctype html><body style="margin:0;background:#111"><div style="height:300px;background:linear-gradient(#e8412c,#2bb673)"></div></body>`);
  const s = await pixelColourShare(page);
  assert.ok(s > 0.3 && s < 0.6, String(s));
});

test("pixels: a page whose CSP forbids data: images is still measured", async () => {
  // img-src 'self' blocked the data: PNG the measure decoded inside the audited page; the audit died with "Event".
  const { pixelColourShare } = await import("../lib/brand.mjs");
  await page.setContent(`<!doctype html><head><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self'; style-src 'unsafe-inline'"></head><body style="margin:0;background:#111"><div style="height:300px;background:linear-gradient(#e8412c,#2bb673)"></div></body>`);
  const s = await pixelColourShare(page);
  assert.ok(s > 0.3 && s < 0.6, String(s));
});
