// A lost browser page must never hang the audit or a test.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { launch, openPage, shoot, shut } from "../lib/browser.mjs";

test("launch falls back to the installed Chrome, then Edge, and passes any other error on", async () => {
  const none = () => { throw new Error("browserType.launch: Executable doesn't exist at /x"); };
  const asked = [];
  const only = (want) => ({ launch: async (o) => { asked.push(o.channel); return o.channel === want ? "browser" : none(); } });
  assert.equal(await launch(only("msedge")), "browser");
  assert.deepEqual(asked, [undefined, "chrome", "msedge"]);
  await assert.rejects(launch({ launch: async () => none() }), /no browser found \(tried chromium, chrome, msedge\)/);
  await assert.rejects(launch({ launch: async () => { throw new Error("crashed"); } }), /^Error: crashed$/);
});

const never = () => new Promise(() => {});

test("openPage asks again when the browser never answers, and closes a page that comes late", async () => {
  let n = 0, closed = 0, late;
  const ctx = { newPage: () => (++n === 1 ? new Promise((r) => { late = r; }) : Promise.resolve("page")) };
  assert.equal(await openPage(ctx, { ms: 20 }), "page");
  late({ close: async () => { closed++; } });
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual([n, closed], [2, 1]);
});

test("openPage gives up with the reason, and passes a real error straight on", async () => {
  await assert.rejects(openPage({ newPage: never }, { ms: 5, tries: 2 }), /did not open a page in 2 tries/);
  await assert.rejects(openPage({ newPage: async () => { throw new Error("closed"); } }), /^Error: closed$/);
});

test("nothing in the repo opens a page without the deadline", () => {
  const bare = ["bin", "lib", "tests"]
    .flatMap((d) => fs.readdirSync(d).filter((f) => /\.m?js$/.test(f)).map((f) => `${d}/${f}`))
    .filter((f) => !["lib/browser.mjs", "tests/hang.test.mjs"].includes(f) && /\.newPage\(/.test(fs.readFileSync(f, "utf8")));
  assert.deepEqual(bare, []);
});

test("shut gives up on a browser that never closes, and passes a real error on", async () => {
  // its own deadline: without one a broken shut() hangs this test
  const waited = new Promise((r) => { setTimeout(r, 2000, "still waiting"); });
  assert.equal(await Promise.race([shut({ close: never }, { ms: 5 }), waited]), false);
  assert.equal(await shut({ close: async () => {} }), true);
  assert.equal(await shut(undefined), true);
  await assert.rejects(shut({ close: async () => { throw new Error("gone"); } }), /^Error: gone$/);
});

test("shoot asks again when Chrome could not take the picture, and passes any other error straight on", async () => {
  const refused = () => new Error("page.screenshot: Protocol error (Page.captureScreenshot): Unable to capture screenshot\nCall log:");
  let n = 0, asked;
  const page = { screenshot: async (o) => { asked = o; if (++n < 3) throw refused(); return "png"; } };
  assert.equal(await shoot(page, { scale: "css" }, { wait: 1 }), "png");
  assert.deepEqual([n, asked], [3, { scale: "css" }]);
  n = 0;
  await assert.rejects(shoot({ screenshot: async () => { n++; throw refused(); } }, {}, { wait: 1 }), /Unable to capture screenshot/);
  assert.equal(n, 4, "it gives up with Chrome's own reason");
  n = 0;
  await assert.rejects(shoot({ screenshot: async () => { n++; throw new Error("Target closed"); } }, {}, { wait: 1 }), /^Error: Target closed$/);
  assert.equal(n, 1);
});

test("nothing in the repo takes a picture without asking again", () => {
  const bare = ["bin", "lib", "tests"]
    .flatMap((d) => fs.readdirSync(d).filter((f) => /\.m?js$/.test(f)).map((f) => `${d}/${f}`))
    .filter((f) => !["lib/browser.mjs", "tests/hang.test.mjs"].includes(f) && /\.screenshot\(/.test(fs.readFileSync(f, "utf8")));
  assert.deepEqual(bare, []);
});

test("nothing in the repo closes a browser, a context or a page without the deadline", () => {
  const bare = ["bin", "lib", "tests"]
    .flatMap((d) => fs.readdirSync(d).filter((f) => /\.m?js$/.test(f)).map((f) => `${d}/${f}`))
    .filter((f) => !["lib/browser.mjs", "tests/hang.test.mjs"].includes(f) && /\b(browser|\w*ctx|c|page|blank|narrow|wide)\.close\(\)/.test(fs.readFileSync(f, "utf8")));
  assert.deepEqual(bare, []);
});
