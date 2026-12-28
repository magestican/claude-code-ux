// The look: the session that ran `ux-audit --shots` opens each picture and answers a fixed form about it. The audit asks
// for the look, `ux-look` checks and seals it, hooks/ux-look-stop.cjs asks again at the end of the turn. CommonJS for hooks.
// It cannot tell that anyone looked, or that an answer is true.
"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");

const FORM = "ux-look.json";
const HOW = [
  "Open every picture (Read `file`) and answer for what you SEE in it, not for what the code should do.",
  "seen: what the page is for and what the eye meets first, in this picture (phone and desktop each their own words).",
  "Walk it top to bottom: text over text or over a picture, text cut off, text too faint to read, an empty gap where " +
    "something should be, a block out of line with its neighbours, a stray word (undefined, NaN, {{x}}), a squashed, " +
    "missing or wrong picture, a fallback font, something covering content, the wrong page (404). Does it look cheap?",
  "defects: every fault a person would point at, as {what, where, ship_anyway_because}; [] only when there are none.",
  "ship: true or false. With true every defect needs its own ship_anyway_because; false needs a defect.",
  "Then run `node bin/ux-look.mjs <this folder>`: it checks the form and seals it. A new picture asks again.",
];
const BLANK = { opened: false, seen: "", defects: null, ship: null };
const LOCAL = /^(localhost|127\.|0\.0\.0\.0|\[::1\]|192\.168\.|10\.)/;

const sha = (f) => crypto.createHash("sha256").update(fs.readFileSync(f)).digest("hex");
const text = (v) => (typeof v === "string" ? v.trim() : "");
const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return d; } };
const stateDir = () => process.env.UX_LOOK_STATE || path.join(os.homedir(), ".claude", "state", "ux-look");
const stateFile = (session) => path.join(stateDir(), `${String(session).replace(/[^\w.-]/g, "_")}.json`);

// File names for the shots of one run: the path, with the host before it when two urls would share a name
// (two sites' home pages both became home.phone.png and the second overwrote the first).
function slugOf(url, urls = [url]) {
  const base = (u) => new URL(u).pathname.replace(/[^\w]+/g, "-").replace(/^-|-$/g, "") || "home";
  const s = base(url);
  const twin = urls.some((u) => new URL(u).host !== new URL(url).host && base(u) === s);
  return twin ? `${new URL(url).host.replace(/[^\w]+/g, "-")}-${s}` : s;
}

// After the shots of one page are written: put them in the form. A picture that did not change keeps its answer.
function addShots(dir, slug, url, views) {
  const file = path.join(dir, FORM);
  const form = readJson(file, null) || { pages: {} };
  const old = form.pages[slug] || {};
  const page = { url };
  for (const [view, name] of Object.entries(views)) {
    const print = sha(path.join(dir, name));
    const o = old[view];
    page[view] = o && o.sha256 === print ? { ...o, file: name } : { file: name, sha256: print, ...BLANK };
  }
  const pages = { ...form.pages, [slug]: page };
  fs.writeFileSync(file, JSON.stringify({ how: HOW, pages }, null, 2) + "\n");
  return file;
}

function viewsOf(page) { return Object.entries(page).filter(([, v]) => v && typeof v === "object" && v.sha256); }

// Every reason one page's answers are not a look yet.
function pageProblems(dir, slug, page) {
  const out = [];
  const words = new Map();
  for (const [view, v] of viewsOf(page)) {
    const say = (m) => out.push(`${slug} ${view}: ${m}`);
    const f = path.join(dir, v.file);
    if (!fs.existsSync(f)) { say(`${v.file} is gone: run ux-audit --shots again`); continue; }
    if (sha(f) !== v.sha256) { say(`${v.file} changed after the form was made: run ux-audit --shots again`); continue; }
    if (v.opened !== true) { say(`not opened: Read ${path.resolve(f).replace(/\\/g, "/")}`); continue; }
    const seen = text(v.seen).toLowerCase();
    if (seen.length < 25) say("`seen` does not say what is in the picture");
    else if (words.has(seen)) say(`\`seen\` is the same text as ${words.get(seen)}`);
    words.set(seen, view);
    if (typeof v.ship !== "boolean") say("`ship` must be true or false");
    if (!Array.isArray(v.defects)) { say("`defects` must be a list ([] when you see none)"); continue; }
    v.defects.forEach((d, i) => {
      if (text(d && d.what).length < 8 || text(d && d.where).length < 3) say(`defect ${i + 1} needs \`what\` and \`where\``);
      if (v.ship === true && text(d && d.ship_anyway_because).length < 12) say(`defect ${i + 1} is shipped without a \`ship_anyway_because\`: fix it, or say why`);
    });
    if (v.ship === false && !v.defects.length) say("ship is false but no defect is named");
  }
  return out;
}

// -> { problems, refused: ["home phone: what"], pages }
function check(dir) {
  const form = readJson(path.join(dir, FORM), null);
  if (!form || !form.pages || !Object.keys(form.pages).length) {
    return { problems: [`no ${FORM} in ${dir}: run ux-audit <url> --shots ${dir}`], refused: [], pages: 0 };
  }
  const problems = [];
  const refused = [];
  for (const [slug, page] of Object.entries(form.pages)) {
    problems.push(...pageProblems(dir, slug, page));
    for (const [view, v] of viewsOf(page)) {
      if (v.ship === false) for (const d of v.defects || []) refused.push(`${slug} ${view}: ${text(d && d.what)}`);
    }
  }
  return { problems, refused, pages: Object.keys(form.pages).length };
}

// The open looks of a session. The newest shot of a page replaces the older one, also local after live in one project:
// what counts is the last state, not every shot on the way there.
function remember(session, entry) {
  if (!session) return;
  const e = { ...entry, dir: path.resolve(entry.dir), at: new Date().toISOString() };
  const u = new URL(e.url);
  const list = readJson(stateFile(session), []).filter((o) => {
    const v = new URL(o.url);
    const sameSite = v.host === u.host || (o.cwd === e.cwd && (LOCAL.test(v.host) || LOCAL.test(u.host)));
    return !(sameSite && v.pathname === u.pathname) && !(o.dir === e.dir && o.slug === e.slug);
  });
  list.push(e);
  fs.mkdirSync(stateDir(), { recursive: true });
  fs.writeFileSync(stateFile(session), JSON.stringify(list, null, 1));
}

// What the session still has to look at: [{ entry, problems }]
function pending(session) {
  return readJson(stateFile(session), []).map((entry) => {
    const page = (readJson(path.join(entry.dir, FORM), { pages: {} }).pages || {})[entry.slug];
    const gone = [`${entry.slug}: the form is gone, run ux-audit ${entry.url} --shots again`];
    return { entry, problems: page ? pageProblems(entry.dir, entry.slug, page) : gone };
  }).filter((x) => x.problems.length);
}

// A sealed folder asks nothing more, so its pictures may be deleted afterwards.
function forget(session, dir) {
  if (!session || !fs.existsSync(stateFile(session))) return;
  const d = path.resolve(dir);
  const left = readJson(stateFile(session), []).filter((e) => e.dir !== d);
  fs.writeFileSync(stateFile(session), JSON.stringify(left, null, 1));
}

module.exports = { FORM, slugOf, addShots, check, pageProblems, remember, pending, forget, stateFile, stateDir };
