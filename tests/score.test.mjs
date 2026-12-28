import { test } from "node:test";
import assert from "node:assert/strict";
import { score, classifyRows, longestBlank, duplicates, covered } from "../lib/score.mjs";

const V = { w: 390, h: 664 };

const wasted = {
  viewport: V,
  boxes: [
    { y: 0, h: 115, kind: "chrome", text: "header: Plain Calendar, Festivals, Search a city or country" },
    { y: 155, h: 22, kind: "chrome", text: "Plain Calendar > Festivals > Lantern Festival" },
    { y: 210, h: 162, kind: "decoration" },
    { y: 390, h: 20, kind: "content", text: "HINDU CALENDAR", id: 1 },
    { y: 420, h: 34, kind: "content", text: "Lantern Festival 2027", id: 2 },
    { y: 466, h: 20, kind: "content", text: "and Pongal", id: 3 },
    { y: 498, h: 26, kind: "content", text: "Friday, 15 January 2027 in Delhi", id: 4 },
    { y: 536, h: 30, kind: "content", text: "in 36 days", id: 5 },
    { y: 580, h: 34, kind: "content", text: "15 January 2027", id: 6 },
    { y: 625, h: 34, kind: "content", text: "SUNSET 5:49 pm", id: 7 },
  ],
  floats: [{ x: 268, y: 622, w: 106, h: 38, label: "Sky view" }],
  contentRects: [{ x: 280, y: 630, w: 80, h: 20, text: "5:49 pm" }],
  targets: [],
  fonts: [],
  overflow: { at390: 0, at320: 0 },
  cls: 0.006,
};

const tight = {
  viewport: V,
  boxes: [
    { y: 8, h: 40, kind: "chrome", text: "Plain Calendar" },
    { y: 60, h: 34, kind: "content", text: "Lantern Festival 2027", id: 1 },
    { y: 100, h: 24, kind: "content", text: "Friday, 15 January 2027 in Delhi", id: 2 },
    { y: 136, h: 96, kind: "decoration" },
    { y: 244, h: 400, kind: "content", text: "Sunrise 7:14 am Sunset 5:49 pm what it is how it is kept", id: 3 },
  ],
  floats: [],
  contentRects: [],
  targets: [{ w: 48, h: 48, label: "menu" }],
  fonts: [{ px: 17, chars: 200 }],
  overflow: { at390: 0, at320: 0 },
  cls: 0.01,
};

test("the screenshot's festival page fails on content share, chrome, duplicates and the floating button", () => {
  const r = score(wasted);
  const ids = r.findings.map((f) => f.id);
  assert.equal(r.pass, false);
  for (const id of ["UX-01", "UX-02", "UX-06", "UX-07"]) assert.ok(ids.includes(id), `${id} missing: ${ids}`);
  assert.ok(r.metrics.contentPct < 55);
});

test("a tight page passes", () => {
  const r = score(tight);
  assert.equal(r.pass, true, JSON.stringify(r.findings));
});

test("dead band is measured in px", () => {
  const rows = classifyRows(V, [{ y: 0, h: 40, kind: "chrome" }, { y: 140, h: 524, kind: "content" }]);
  const { deadBand, firstContentY } = longestBlank(rows);
  assert.ok(deadBand >= 98 && deadBand <= 100);
  assert.equal(firstContentY, 140);
  const r = score({ ...tight, boxes: [{ y: 0, h: 40, kind: "chrome" }, { y: 140, h: 520, kind: "content", text: "x" }] });
  assert.ok(r.findings.some((f) => f.id === "UX-04"));
});

test("UX-04 says where the band is", () => {
  const rows = classifyRows(V, [{ y: 0, h: 40, kind: "chrome" }, { y: 140, h: 524, kind: "content" }]);
  const { deadBandAt } = longestBlank(rows);
  assert.ok(deadBandAt >= 40 && deadBandAt <= 42, `band starts at ${deadBandAt}`);
  const r = score({ ...tight, boxes: [{ y: 0, h: 40, kind: "chrome" }, { y: 140, h: 520, kind: "content", text: "x" }] });
  assert.equal(r.metrics.deadBandAt, deadBandAt);
  assert.match(r.findings.find((f) => f.id === "UX-04").what, /from y=4\d to y=1[34]\d/);
});

test("content beats decoration beats chrome on a shared row", () => {
  const rows = classifyRows({ w: 390, h: 4 }, [
    { y: 0, h: 4, kind: "chrome" },
    { y: 0, h: 4, kind: "decoration" },
    { y: 0, h: 4, kind: "content" },
  ]);
  assert.deepEqual(rows, ["content", "content"]);
});

test("duplicates need a digit and ignore the same element", () => {
  assert.deepEqual(duplicates([
    { kind: "content", text: "Friday, 15 January 2027", id: 1 },
    { kind: "content", text: "15 January 2027", id: 2 },
  ]), ["15 january 2027"]);
  assert.deepEqual(duplicates([
    { kind: "content", text: "Lantern Festival", id: 1 },
    { kind: "content", text: "About Lantern Festival", id: 2 },
  ]), []);
});

test("a fact inside its own parent's text is not a duplicate", () => {
  assert.deepEqual(duplicates([
    { kind: "content", text: "By Robin Vale · 10 December 2026", id: 1, anc: [] },
    { kind: "content", text: "10 December 2026", id: 2, anc: [1] },
  ]), []);
  // a real repeat elsewhere on the screen still fails
  assert.deepEqual(duplicates([
    { kind: "content", text: "By Robin Vale · 10 December 2026", id: 1, anc: [] },
    { kind: "content", text: "10 December 2026", id: 2, anc: [1] },
    { kind: "content", text: "Source: 10 December 2026", id: 3, anc: [] },
  ]), ["10 december 2026"]);
});

test("a citation is not a repeated fact", () => {
  assert.deepEqual(duplicates([
    { kind: "content", text: "Northgate is a lock ... maximum draught of 2.10 m (Harbour register, 2026-10-08).", id: 1, anc: [] },
    { kind: "content", text: "Harbour register, 2026-10-08", id: 2, anc: [5], cite: true },
    { kind: "content", text: "Harbour register, 2026-10-08", id: 3, anc: [6], cite: true },
  ]), []);
  assert.deepEqual(duplicates([
    { kind: "content", text: "Friday, 15 January 2027", id: 1, anc: [] },
    { kind: "content", text: "Harbour register, 2026-10-08", id: 2, anc: [5], cite: true },
    { kind: "content", text: "15 January 2027", id: 3, anc: [] },
  ]), ["15 january 2027"]);
});

test("equal cells in one table are not a repeated fact", () => {
  assert.deepEqual(duplicates([
    { kind: "content", text: "45.30 x 7.80 m", id: 1, anc: [10], tbl: 9 },
    { kind: "content", text: "45.30 x 7.80 m", id: 2, anc: [11], tbl: 9 },
  ]), []);
  assert.deepEqual(duplicates([
    { kind: "content", text: "45.30 x 7.80 m", id: 1, anc: [10], tbl: 9 },
    { kind: "content", text: "Smallest: 45.30 x 7.80 m", id: 3, anc: [] },
  ]), ["45 30 x 7 80 m"]);
});

test("a fact is contained only on word boundaries", () => {
  assert.deepEqual(duplicates([
    { kind: "content", text: "9 exercises", id: 1, anc: [] },
    { kind: "content", text: "19 exercises", id: 2, anc: [] },
  ]), []);
  assert.deepEqual(duplicates([
    { kind: "content", text: "9 exercises", id: 1, anc: [] },
    { kind: "content", text: "Bands: 9 exercises", id: 2, anc: [] },
  ]), ["9 exercises"]);
});

test("equal facts in different tiles of one grid are not a repeated fact", () => {
  assert.deepEqual(duplicates([
    { kind: "content", text: "9 exercises", id: 1, anc: [10, 20], tbl: 20 },
    { kind: "content", text: "9 exercises", id: 2, anc: [11, 20], tbl: 20 },
  ]), []);
  assert.deepEqual(duplicates([
    { kind: "content", text: "9 exercises", id: 1, anc: [10, 20], tbl: 20 },
    { kind: "content", text: "Total: 9 exercises", id: 3, anc: [] },
  ]), ["9 exercises"]);
});

test("a float that does not touch content is fine", () => {
  assert.deepEqual(covered([{ x: 300, y: 600, w: 60, h: 40, label: "fab" }], [{ x: 0, y: 0, w: 100, h: 20, text: "a" }]), []);
});

test("decoration over the hard 45 % ceiling fails even on home", () => {
  const r = score({ ...tight, boxes: [{ y: 0, h: 340, kind: "decoration" }, { y: 340, h: 324, kind: "content", text: "x" }] }, { page: "home" });
  assert.ok(r.findings.some((f) => f.id === "UX-03" && f.level === "fail"));
});

test("sideways scroll and tiny targets fail", () => {
  const r = score({ ...tight, overflow: { at390: 0, at320: 22 }, targets: [{ w: 20, h: 20, label: "x" }] });
  const ids = r.findings.filter((f) => f.level === "fail").map((f) => f.id);
  assert.ok(ids.includes("UX-10") && ids.includes("UX-08"));
});

test("UX-08 names the targets under the floor, not only how many", () => {
  const targets = [
    { w: 42, h: 19, label: "Zurich" },
    { w: 30, h: 30, label: "big-enough-for-floor" },
    { w: 20, h: 60, label: "narrow" },
  ];
  const r = score({ ...tight, targets });
  assert.deepEqual(r.metrics.tinyTargetList, ["Zurich 42x19", "narrow 20x60"]);
  const f = r.findings.find((x) => x.id === "UX-08");
  assert.match(f.what, /Zurich 42x19/);
  assert.doesNotMatch(f.what, /big-enough-for-floor/);
});

test("small gaps inside a block count as the block, big ones stay blank", async () => {
  const { joinGaps } = await import("../lib/score.mjs");
  const rows = ["content", "blank", "blank", "content", ...Array(20).fill("blank"), "content"];
  const j = joinGaps(rows, 16, 2);
  assert.deepEqual(j.slice(0, 4), ["content", "content", "content", "content"]);
  assert.equal(j.filter((r) => r === "blank").length, 20);
});

test("blank runs split at visible box edges", () => {
  const rows = ["content", ...Array(26).fill("blank"), "content"]; // 52 px
  assert.equal(longestBlank(rows, 2).deadBand, 52);
  assert.equal(longestBlank(rows, 2, [18, 38]).deadBand, 20); // edges at y=18 and y=38
  assert.equal(longestBlank(rows, 2, [300]).deadBand, 52); // an edge elsewhere changes nothing
});

test("blank rows after the page's end are not a dead band", () => {
  const rows = [...Array(20).fill("content"), ...Array(26).fill("blank")]; // ink ends at 40, screen at 92
  assert.equal(longestBlank(rows, 2).deadBand, 52); // page end unknown: counted as before
  assert.equal(longestBlank(rows, 2, [], 40).deadBand, 0);
  const mid = ["content", ...Array(26).fill("blank"), "content", ...Array(26).fill("blank")];
  assert.equal(longestBlank(mid, 2, [], 56).deadBand, 52); // the band between two blocks still fails
});

test("score passes the page end to the dead band", () => {
  const m = { viewport: { w: 390, h: 100 }, boxes: [{ y: 0, h: 40, kind: "content", text: "a" }], pageEnd: 40 };
  assert.equal(score(m).metrics.deadBandPx, 0);
  assert.equal(score({ ...m, pageEnd: undefined }).metrics.deadBandPx, 60);
});

test("score passes the measured edges to the dead band", () => {
  const m = { viewport: { w: 390, h: 100 }, boxes: [{ y: 0, h: 20, kind: "content", text: "a" }, { y: 80, h: 20, kind: "content", text: "b" }],
    edges: [40], floats: [], contentRects: [], targets: [], fonts: [], overflow: { at390: 0, at320: 0 } };
  assert.equal(score(m).metrics.deadBandPx, 40);
  assert.equal(score({ ...m, edges: [] }).metrics.deadBandPx, 60);
});

test("UX-00 a page that answered an HTTP error fails, however tidy it looks", () => {
  const r = score({ ...tight, status: 404 });
  assert.equal(r.pass, false);
  const f = r.findings.find((x) => x.id === "UX-00");
  assert.ok(f && f.level === "fail" && /404/.test(f.what), JSON.stringify(r.findings));
  assert.equal(score({ ...tight, status: 200 }).pass, true);
  assert.equal(score({ ...tight, status: 304 }).pass, true);
});

test("UX-12 text over a decoration strip fails and names both", () => {
  const r = score({ ...tight, overDeco: [{ deco: "DIV.fence", text: "Shoot the farm before dinner", px: 12 }] });
  const f = r.findings.find((x) => x.id === "UX-12");
  assert.ok(f && f.level === "fail" && /fence/.test(f.what) && /Shoot the farm/.test(f.what), JSON.stringify(r.findings));
  assert.equal(score({ ...tight, overDeco: [] }).pass, true);
});

test("rows under a pinned float are not a dead band", () => {
  const boxes = [{ y: 0, h: 580, kind: "content", text: "warm-up", id: 1 }];
  const base = { viewport: V, boxes, contentRects: [], targets: [], fonts: [], overflow: { at390: 0, at320: 0 }, cls: 0 };
  const dock = { x: 0, y: 588, w: 390, h: 76, label: "Start set 1" };
  const ux04 = (m) => score(m).findings.filter((f) => f.id === "UX-04");
  assert.equal(ux04({ ...base, floats: [] }).length, 1); // nothing there: 84 px empty, a band
  assert.equal(ux04({ ...base, floats: [dock] }).length, 0); // the dock fills it
  const small = { ...dock, y: 640, h: 24 }; // a float that covers only the bottom: the 60 px above it is still empty
  assert.equal(ux04({ ...base, floats: [small] }).length, 1);
});

const exercisePage = { viewport: V, boxes: [{ y: 0, h: 50, kind: "chrome" }, { y: 60, h: 600, kind: "content", text: "Bent-over row" }], floats: [], contentRects: [], targets: [], fonts: [] };
test("UX-18: a page with no action of its own in the body is a dead end", () => {
  const r = score({ ...exercisePage, actions: [] });
  assert.ok(r.findings.some((f) => f.id === "UX-18" && f.level === "fail" && /nothing to do/.test(f.what)), JSON.stringify(r.findings));
});
test("UX-18 --core: links that only lead sideways (kit, shop) do not count; the core action does", () => {
  const core = /\bstart\b/i;
  const side = score({ ...exercisePage, actions: [{ label: "Dumbbells", external: false }, { label: "Buy", external: true }] }, { core });
  assert.ok(side.findings.some((f) => f.id === "UX-18" && f.level === "fail"), JSON.stringify(side.findings));
  const ok = score({ ...exercisePage, actions: [{ label: "Start a workout with this", external: false }] }, { core });
  assert.ok(!ok.findings.some((f) => f.id === "UX-18"), JSON.stringify(ok.findings));
  const ext = score({ ...exercisePage, actions: [{ label: "Start free trial", external: true }] }, { core });
  assert.ok(ext.findings.some((f) => f.id === "UX-18"), "an external link is not the product's own core action");
});
test("UX-18 without --core: any action of its own is enough (old pages unchanged)", () => {
  const r = score({ ...exercisePage, actions: [{ label: "Read more", external: false }] });
  assert.ok(!r.findings.some((f) => f.id === "UX-18"));
  const legacy = score(exercisePage); // collected before actions existed: not judged
  assert.ok(!legacy.findings.some((f) => f.id === "UX-18"));
});

const all = { t: true, r: true, b: true, l: true };
const none = { t: 0, r: 0, b: 0, l: 0 };
const bar = { name: "header.bar", x: 0, y: 0, w: 390, h: 44, draws: { t: false, r: false, b: true, l: false }, inset: { ...none, b: 1 }, parent: -1 };
test("UX-19: the 44 px coach pill in the 44 px bar touches the bar's bottom line (fails, names both)", () => {
  const pill = { name: "a.coach-pill", x: 300, y: 0, w: 80, h: 44, draws: all, inset: { t: 1, r: 1, b: 1, l: 1 }, parent: 0 };
  const r = score({ ...tight, borders: [bar, pill] });
  const f = r.findings.find((x) => x.id === "UX-19");
  assert.ok(f && f.level === "fail" && /coach-pill/.test(f.what) && /header\.bar/.test(f.what) && /bottom/.test(f.what), JSON.stringify(r.findings));
});
test("UX-19: the 34 px pill with 5 px clear passes", () => {
  const pill = { name: "a.coach-pill", x: 300, y: 5, w: 80, h: 34, draws: all, inset: { t: 1, r: 1, b: 1, l: 1 }, parent: 0 };
  const r = score({ ...tight, borders: [bar, pill] });
  assert.ok(!r.findings.some((x) => x.id === "UX-19"), JSON.stringify(r.findings));
  assert.equal(r.pass, true);
});
test("UX-19: a 4 px accent bar at left:0 inside a bordered tile sits on the tile's border", () => {
  const tile = { name: "a.part-tile", x: 16, y: 100, w: 170, h: 120, draws: all, inset: { t: 1, r: 1, b: 1, l: 1 }, parent: -1 };
  const accent = { name: "span.accent", x: 17, y: 101, w: 4, h: 118, draws: all, inset: none, parent: 0 };
  const r = score({ ...tight, borders: [tile, accent] });
  const f = r.findings.find((x) => x.id === "UX-19");
  assert.ok(f && /accent/.test(f.what) && /part-tile/.test(f.what) && /left/.test(f.what), JSON.stringify(r.findings));
  const inset = { ...accent, x: 25, y: 110, h: 100 }; // 8 px in from every edge: clear
  assert.ok(!score({ ...tight, borders: [tile, inset] }).findings.some((x) => x.id === "UX-19"));
});
test("UX-19: two bordered cards stacked with no gap touch; with 12 px they do not; a parent side without a line is fine", () => {
  const a = { name: "div.card", x: 16, y: 100, w: 358, h: 80, draws: all, inset: { t: 1, r: 1, b: 1, l: 1 }, parent: -1 };
  const b = { ...a, name: "div.card2", y: 180 };
  assert.ok(score({ ...tight, borders: [a, b] }).findings.some((x) => x.id === "UX-19" && /card2/.test(x.what)));
  assert.ok(!score({ ...tight, borders: [a, { ...b, y: 192 }] }).findings.some((x) => x.id === "UX-19"));
  // a full-bleed row inside a card that only has a bottom rule touches nothing at its left: the card draws no left line
  const card = { ...a, draws: { t: false, r: false, b: true, l: false }, inset: { ...none, b: 1 } };
  const row = { name: "div.row", x: 16, y: 120, w: 358, h: 30, draws: all, inset: { t: 1, r: 1, b: 1, l: 1 }, parent: 0 };
  assert.ok(!score({ ...tight, borders: [card, row] }).findings.some((x) => x.id === "UX-19"));
  // a bordered box elsewhere on the page, not inside or beside it, is not judged against it
  const far = { ...a, name: "div.far", y: 400 };
  assert.ok(!score({ ...tight, borders: [a, far] }).findings.some((x) => x.id === "UX-19"));
});
test("UX-19: pages collected before borders existed are not judged", () => {
  assert.ok(!score(tight).findings.some((x) => x.id === "UX-19"));
});
