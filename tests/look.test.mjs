// The look (lib/look.cjs, bin/ux-look.mjs, hooks/ux-look-stop.cjs). Wiring in ux-audit: look-audit.test.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import look from "../lib/look.cjs";
import hook from "../hooks/ux-look-stop.cjs";

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "ux-look-"));
const good = (seen) => ({ opened: true, seen, defects: [], ship: true });
const GOOD = { phone: good("Gold price page, the big number is met first"), desktop: good("Same price page wide, the chart sits beside it") };
function shots(dir, slug = "home", url = "https://a.test/", mark = "1") {
  for (const v of ["phone", "desktop"]) fs.writeFileSync(path.join(dir, `${slug}.${v}.png`), `${slug} ${v} ${mark}`);
  look.addShots(dir, slug, url, { phone: `${slug}.phone.png`, desktop: `${slug}.desktop.png` });
}
function fill(dir, answers = GOOD, slug = "home") {
  const f = path.join(dir, look.FORM);
  const form = JSON.parse(fs.readFileSync(f, "utf8"));
  for (const v of ["phone", "desktop"]) Object.assign(form.pages[slug][v], structuredClone(answers[v]));
  fs.writeFileSync(f, JSON.stringify(form));
}
const filled = (phone) => { const d = tmp(); shots(d); fill(d, { ...GOOD, phone: { ...GOOD.phone, ...phone } }); return look.check(d); };

test("fresh shots are not looked at; a full answer is", () => {
  const d = tmp();
  shots(d);
  const r = look.check(d);
  assert.equal(r.problems.length, 2);
  assert.match(r.problems[0], /home phone: not opened: Read .*home\.phone\.png/);
  fill(d);
  assert.deepEqual(look.check(d), { problems: [], refused: [], pages: 1 });
});

test("a folder without a form is not a look", () => {
  assert.match(look.check(tmp()).problems[0], /no ux-look\.json/);
});

test("each empty or copied answer is named", () => {
  assert.match(filled({ seen: "ok" }).problems.join(), /home phone: `seen`/);
  assert.match(filled({ seen: GOOD.desktop.seen.toUpperCase() }).problems.join(), /same text as phone/);
  assert.match(filled({ ship: null }).problems.join(), /`ship` must be/);
  assert.match(filled({ defects: null }).problems.join(), /`defects` must be a list/);
  assert.match(filled({ ship: false }).problems.join(), /no defect is named/);
});

test("a listed defect does not sit beside ship without its own reason", () => {
  const d = { what: "tagline runs over the title", where: "top" };
  assert.match(filled({ defects: [d] }).problems.join(), /defect 1 is shipped without/);
  assert.deepEqual(filled({ defects: [{ ...d, ship_anyway_because: "the owner asked for this overlap" }] }).problems, []);
  assert.match(filled({ ship: false, defects: [{ what: "tagline runs over the title" }] }).problems.join(), /defect 1 needs/);
  const no = filled({ ship: false, defects: [d] });
  assert.deepEqual(no.problems, []);
  assert.deepEqual(no.refused, ["home phone: tagline runs over the title"]);
});

test("an answer belongs to its picture", () => {
  const d = tmp();
  shots(d);
  fill(d);
  shots(d); // the same pictures again: kept
  assert.deepEqual(look.check(d).problems, []);
  shots(d, "home", "https://a.test/", "2");
  assert.match(look.check(d).problems.join(), /phone: not opened.*desktop: not opened/); // asked again from blank
  fill(d);
  fs.writeFileSync(path.join(d, "home.phone.png"), "other");
  assert.match(look.check(d).problems.join(), /changed after the form/);
  fs.rmSync(path.join(d, "home.phone.png"));
  assert.match(look.check(d).problems.join(), /is gone/);
});

test("two sites' home pages do not overwrite each other", () => {
  const urls = ["https://a.test/", "https://b.test/", "https://b.test/x/y/"];
  assert.deepEqual(urls.map((u) => look.slugOf(u, urls)), ["a-test-home", "b-test-home", "x-y"]);
  assert.equal(look.slugOf("https://a.test/"), "home");
});

test("the stop hook asks twice, then lets go; a sealed look asks nothing", (t) => {
  process.env.UX_LOOK_STATE = tmp();
  t.after(() => delete process.env.UX_LOOK_STATE);
  assert.equal(hook.decide("s1"), null);
  const d = tmp();
  shots(d);
  look.remember("s1", { dir: d, slug: "home", url: "https://a.test/", cwd: "p" });
  assert.equal(hook.decide("other"), null);
  assert.equal(hook.decide("s1").decision, "block");
  assert.match(hook.decide("s1").reason, /not opened/);
  assert.equal(hook.decide("s1"), null);

  look.remember("s2", { dir: d, slug: "home", url: "https://a.test/", cwd: "p" });
  fill(d);
  assert.equal(hook.decide("s2"), null);
  const r = spawnSync(process.execPath, ["bin/ux-look.mjs", d], { encoding: "utf8", env: { ...process.env, CLAUDE_CODE_SESSION_ID: "s2" } });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.ok(JSON.parse(fs.readFileSync(path.join(d, look.FORM), "utf8")).sealed);
  fs.rmSync(d, { recursive: true }); // sealed pictures may go
  assert.equal(hook.decide("s2"), null);
});

test("pictures deleted instead of looked at are still asked for", (t) => {
  process.env.UX_LOOK_STATE = tmp();
  t.after(() => delete process.env.UX_LOOK_STATE);
  const d = tmp();
  shots(d);
  look.remember("s", { dir: d, slug: "home", url: "https://a.test/", cwd: "p" });
  fs.rmSync(d, { recursive: true });
  assert.match(hook.decide("s").reason, /form is gone/);
});

test("only the newest shot of a page is asked for", (t) => {
  process.env.UX_LOOK_STATE = tmp();
  t.after(() => delete process.env.UX_LOOK_STATE);
  const add = (url, cwd = "p") => { const d = tmp(); shots(d, "home", url); look.remember("s", { dir: d, slug: "home", url, cwd }); };
  const urls = () => look.pending("s").map((x) => x.entry.url);
  add("https://a.test/");
  add("https://a.test/"); // after replaces before
  assert.deepEqual(urls(), ["https://a.test/"]);
  add("http://localhost:3000/"); // the local fix of the same project
  assert.deepEqual(urls(), ["http://localhost:3000/"]);
  add("https://b.test/"); // the live check after it
  assert.deepEqual(urls(), ["https://b.test/"]);
  add("https://c.test/"); // another site, both live
  add("https://c.test/x");
  add("http://localhost:4000/", "q"); // another project
  assert.deepEqual(urls(), ["https://b.test/", "https://c.test/", "https://c.test/x", "http://localhost:4000/"]);
});

test("ux-look and the hook as commands: exit 1 unanswered, 1 on a no, block JSON on stdin", () => {
  const d = tmp();
  const state = tmp();
  shots(d);
  const env = { ...process.env, UX_LOOK_STATE: state, CLAUDE_CODE_SESSION_ID: "s" };
  const run = (...a) => spawnSync(process.execPath, a, { encoding: "utf8", env, input: JSON.stringify({ session_id: "s" }) });
  assert.equal(run("bin/ux-look.mjs", d).status, 1);
  assert.equal(run("hooks/ux-look-stop.cjs").stdout, "");
  process.env.UX_LOOK_STATE = state;
  look.remember("s", { dir: d, slug: "home", url: "https://a.test/", cwd: "p" });
  delete process.env.UX_LOOK_STATE;
  assert.equal(JSON.parse(run("hooks/ux-look-stop.cjs").stdout).decision, "block");
  fill(d, { ...GOOD, phone: { ...GOOD.phone, ship: false, defects: [{ what: "heading is cut off", where: "top" }] } });
  const r = run("bin/ux-look.mjs", d);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /FIX home phone: heading is cut off/);
  assert.equal(run("hooks/ux-look-stop.cjs").stdout, "");
});
