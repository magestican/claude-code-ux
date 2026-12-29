// Measures every page compare/run.mjs made, both sides the same way, and writes <dir>/results.json.
// Usage: npm install, then npm install --prefix compare, then: node compare/measure.mjs <dir of run.mjs>
// Our own audit (ux-audit) is one of the measures; axe-core is there because its rules are not ours.
import { chromium } from "playwright-core";
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { launch } from "../lib/browser.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const dir = process.argv[2] && path.resolve(process.argv[2]);
if (!dir) { console.error("usage: node compare/measure.mjs <dir of run.mjs>"); process.exit(2); }
const axeSrc = fs.readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");
const PHONE = { viewport: { width: 390, height: 664 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const DESKTOP = { viewport: { width: 1440, height: 900 } };
const read = (task, file) => JSON.parse(fs.readFileSync(path.join(here, "tasks", task, file), "utf8"));
const names = fs.readdirSync(dir).filter((n) => /^\w+-(raw|ux)-\d+$/.test(n)).sort();
const tasks = [...new Set(names.map((n) => n.split("-")[0]))];

const server = http.createServer((q, r) => {
  const f = path.join(dir, path.normalize(new URL(q.url, "http://x").pathname), "index.html");
  if (!f.startsWith(dir) || !fs.existsSync(f)) { r.statusCode = 404; return r.end(); }
  r.setHeader("content-type", "text/html; charset=utf-8");
  r.end(fs.readFileSync(f));
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const urlOf = (n) => `http://127.0.0.1:${server.address().port}/${n}/`;

/** ux-audit on all pages of one task, with the options its README gives for that kind of page. */
function audit(task) {
  const out = path.join(dir, `audit-${task}.json`);
  const extra = { shop: ["--media", "content"], article: ["--screen", "reading"], tool: ["--screen", "app"], dashboard: ["--screen", "app"], checkout: ["--screen", "app"], search: ["--media", "content", "--screen", "app"] }[task] || [];
  const mine = names.filter((n) => n.startsWith(`${task}-`));
  return new Promise((ok, no) => {
    const p = spawn(process.execPath, [path.join(here, "..", "bin", "ux-audit.mjs"), ...mine.map(urlOf), ...extra, "--page", "answer", "--json", out], { stdio: ["ignore", "ignore", "inherit"] });
    p.on("close", () => {
      if (!fs.existsSync(out)) return no(new Error(`ux-audit wrote nothing for ${task}`));
      const rows = JSON.parse(fs.readFileSync(out, "utf8"));
      fs.unlinkSync(out);
      const ids = (r, level) => r.findings.filter((f) => f.level === level).map((f) => `${f.id}: ${f.what}`);
      ok(Object.fromEntries(rows.map((r, i) => [mine[i], { contentPct: r.metrics.contentPct, fails: ids(r, "fail"), warns: ids(r, "warn") }])));
    });
  });
}

/** Which of these texts a person can read whole on the screen without scrolling: on the screen and not covered. */
const READABLE = (texts) => {
  const norm = (s) => s.toLowerCase().replace(/\s+/g, " ");
  const seen = [];
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const el = n.parentElement;
    if (el.closest("script,style,noscript,title") || !el.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue;
    const range = document.createRange();
    for (const m of n.data.matchAll(/\S+/g)) {
      range.setStart(n, m.index);
      range.setEnd(n, m.index + m[0].length);
      const r = range.getBoundingClientRect();
      let ok = r.width > 1 && r.height > 1 && r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth;
      // covered = something that is painted lies over the middle of the word; a see-through radio button over its label does not count
      for (const over of ok ? document.elementsFromPoint(r.left + r.width / 2, r.top + r.height / 2) : []) {
        if (over.contains(el) || el.contains(over)) break;
        const cs = getComputedStyle(over);
        const painted = over.matches("img,canvas,video,svg *") || cs.backgroundImage !== "none" || !/^(transparent|rgba\(.*, 0\))$/.test(cs.backgroundColor);
        if (painted && over.checkVisibility({ visibilityProperty: true, opacityProperty: true })) { ok = false; break; }
      }
      if (ok) seen.push(norm(m[0]));
    }
  }
  const line = seen.join(" ");
  return { words: seen.length, found: texts.map((alts) => alts.some((t) => line.includes(norm(t)))) };
};

async function look(browser, name) {
  const [task] = name.split("-");
  const ctx = await browser.newContext(PHONE);
  const p = await ctx.newPage();
  await p.goto(urlOf(name));
  await p.waitForTimeout(1200);
  const r = {};
  if (task === "article") r.wordsOnFirstScreen = (await p.evaluate(READABLE, [])).words;
  if (task === "shop") {
    const j = read("shop", "product.json");
    const facts = {
      name: ["Trail Bottle"], price: [j.price], description: [j.description], stock: [j.stock], returns: [j.returns],
      rating: [String(j.rating.average)], "number of ratings": [String(j.rating.count)],
      ...Object.fromEntries(j.colours.map((c) => [c, [c]])),
      "buy button": ["add to bag", "add to cart", "add to basket", "buy now"],
    };
    const { found } = await p.evaluate(READABLE, Object.values(facts));
    r.factsOnFirstScreen = found.filter(Boolean).length;
    r.factsAsked = found.length;
    const wide = await browser.newContext(DESKTOP);
    const w = await wide.newPage();
    await w.goto(urlOf(name));
    await w.waitForTimeout(1200);
    const all = { ...facts, ...Object.fromEntries(j.details.map((x) => [x, [x]])) };
    const onDesk = (await w.evaluate(READABLE, Object.values(all))).found;
    await wide.close();
    r.factsOnFirstDesktopScreen = onDesk.filter(Boolean).length;
    r.factsAskedDesktop = onDesk.length;
    r.factsMissing = Object.keys(facts).filter((_, i) => !found[i]);
  }
  if (task === "tool") {
    // one tap on the bill field, type 100: does the answer come without another tap, and is it right?
    const bill = p.locator("input:visible").first();
    await bill.tap();
    await p.waitForTimeout(600); // nobody types in the same instant: some pages select the field just after the tap
    await bill.pressSequentially("100");
    // numbers count up on some pages, and a busy computer makes that slow: read until the answer is there, 15 s at most
    let total = 0;
    for (const t0 = Date.now(); Date.now() - t0 < 15000 && !r.answerAfterOneTap; await p.waitForTimeout(250)) {
      const shown = await p.evaluate(() => document.body.innerText);
      const nums = [...shown.matchAll(/\d+[.,]\d\d/g)].map((m) => +m[0].replace(",", "."));
      total = Math.max(0, ...nums);
      r.answerAfterOneTap = total > 100 && total <= 130 && nums.some((n) => [1, 2].some((k) => Math.abs(n - total / k) < 0.011));
    }
    r.totalFor100 = total;
  }
  // the harder pages: how much of the thing people came for can be read before scrolling, on a phone and on a desktop
  const asked = {
    search: () => read("search", "cabins.json").cabins.map((c) => [`$${c.pricePerNight * 2}`]),
    dashboard: () => read("dashboard", "orders.json").orders.map((o) => [o.order]),
    checkout: () => [["email"], ["name"], ["street", "address line"], ["city"], ["zip"], ["standard"], ["card number"], ["pay $"]],
  }[task]?.();
  if (asked) {
    const on = async (page) => (await page.evaluate(READABLE, asked)).found.filter(Boolean).length;
    const wide = await browser.newContext(DESKTOP);
    const w = await wide.newPage();
    await w.goto(urlOf(name));
    await w.waitForTimeout(1200);
    Object.assign(r, { asked: asked.length, onFirstScreen: await on(p), onFirstDesktopScreen: await on(w) });
    await wide.close();
  }
  const fresh = await browser.newContext(PHONE);
  const q = await fresh.newPage();
  await q.goto(urlOf(name));
  await q.waitForTimeout(1200);
  await q.evaluate(axeSrc);
  r.axe = await q.evaluate(async () => (await window.axe.run()).violations.map((v) => `${v.id} x${v.nodes.length}`));
  await ctx.close();
  await fresh.close();
  return r;
}

/** Time, cost and proof of which side had the plugin, from Claude Code's own log of the run. */
function fromLog(name) {
  const rows = fs.readFileSync(path.join(dir, `${name}.jsonl`), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
  const init = rows.find((r) => r.subtype === "init"), end = rows.findLast((r) => r.type === "result");
  const calls = rows.filter((r) => r.type === "assistant").flatMap((r) => r.message.content).filter((c) => c.type === "tool_use").map((c) => JSON.stringify(c.input));
  return {
    claudeCode: init.claude_code_version, model: init.model, plugin: init.plugins.some((p) => p.name === "ux"), ranAudit: calls.some((c) => c.includes("ux-audit.mjs")),
    seconds: Math.round(end.duration_ms / 1000), usd: +end.total_cost_usd.toFixed(2), turns: end.num_turns,
  };
}

const audits = Promise.all(tasks.map(audit));
const browser = await launch(chromium);
const looks = {};
const todo = [...names];
await Promise.all([1, 2, 3].map(async () => { for (let n = todo.shift(); n; n = todo.shift()) looks[n] = await look(browser, n); }));
await browser.close();
const audited = Object.assign({}, ...(await audits));
server.close();

const runs = Object.fromEntries(names.map((n) => [n, { ...fromLog(n), ...audited[n], ...looks[n] }]));
const middle = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
const typical = {};
for (const t of tasks) for (const s of ["raw", "ux"]) {
  // the run pictured: the middle one by first-screen content share, the lowest number when several tie
  const mine = names.filter((n) => n.startsWith(`${t}-${s}-`));
  const m = middle(mine.map((n) => runs[n].contentPct));
  typical[`${t}-${s}`] = mine.find((n) => runs[n].contentPct === m);
}
fs.writeFileSync(path.join(dir, "results.json"), `${JSON.stringify({ typical, runs }, null, 1)}\n`);
for (const n of names) {
  const r = runs[n], id = (l) => l.map((x) => x.split(":")[0]).join(",") || 0;
  const own = r.wordsOnFirstScreen ?? (r.factsAsked ? `${r.factsOnFirstScreen}/${r.factsAsked} ${r.factsMissing.join("/")}, desktop ${r.factsOnFirstDesktopScreen}/${r.factsAskedDesktop}` : r.asked ? `phone ${r.onFirstScreen}, desktop ${r.onFirstDesktopScreen} of ${r.asked}` : r.totalFor100 != null ? `${r.answerAfterOneTap} ${r.totalFor100}` : "");
  console.log([n, `content ${r.contentPct}%`, `fails ${id(r.fails)}`, `warns ${id(r.warns)}`, `axe ${r.axe.join(",") || 0}`, own, `${r.seconds}s $${r.usd}`, `plugin ${r.plugin}`, `audit ${r.ranAudit}`].join(" | "));
}
console.log(typical);
