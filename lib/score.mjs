// Pure scoring for ux-audit: turns the boxes measured on the first phone screen into numbers and findings.
// No browser here, so it is unit-tested with fixtures (tests/score.test.mjs).
//
// Input (all CSS px, y relative to the top of the viewport):
//   viewport: { w, h }
//   boxes:    [{ y, h, kind: "content" | "chrome" | "decoration", text?, id? }]   leaves seen on the first screen
//   floats:   [{ x, y, w, h, label }]       fixed/sticky things that are not the site header (FABs, banners)
//   contentRects: [{ x, y, w, h, text }]    content leaves with x, to test what the floats cover
//   targets:  [{ w, h, label, inline }]     tap targets on the whole page
//   fonts:    [{ px, chars, text }]          text leaves on the whole page
//   overflow: { at390: px, at320: px }       scrollWidth - innerWidth
//   cls:      number | null
// Output: { metrics, findings: [{ id, level: "fail" | "warn", what, rule }] , pass }

export const BUDGET = {
  contentMin: 0.55, // share of the first screen rows that carry the page's own content
  chromeMax: 0.15, // header, nav, breadcrumb, search bar, cookie/app banners
  decorationMaxAnswer: 0.25, // pictures/illustration on an answer page (not home)
  decorationMaxHard: 0.45,
  deadBandMax: 40, // longest run of empty rows; spacing is 12-32 px, more is waste
  firstContentMax: 0.3, // the first content row must start in the top 30 % of the screen
  tapMin: 44, // Apple HIG 44 pt; Material 48 dp; WCAG 2.5.8 floor 24
  tapFloor: 24,
  bodyPxMin: 16,
  bodyPxFloor: 12,
  clsMax: 0.1,
};

const ORDER = { content: 3, decoration: 2, chrome: 1 };

export function classifyRows(viewport, boxes, step = 2) {
  const rows = [];
  for (let y = 0; y < viewport.h; y += step) {
    let best = null;
    for (const b of boxes) {
      if (b.h <= 0) continue;
      if (y >= b.y && y < b.y + b.h) {
        if (!best || ORDER[b.kind] > ORDER[best]) best = b.kind;
      }
    }
    rows.push(best || "blank");
  }
  return rows;
}

// Line gaps and small gaps inside a block belong to the block: a blank run of <= joinPx between two content rows
// counts as content. Bigger runs stay blank (spacing between sections is 20-32 px, and is measured as such).
export function joinGaps(rows, joinPx = 16, step = 2) {
  const out = rows.slice();
  let i = 0;
  while (i < out.length) {
    if (out[i] !== "blank") { i++; continue; }
    let j = i;
    while (j < out.length && out[j] === "blank") j++;
    if (i > 0 && j < out.length && out[i - 1] === "content" && out[j] === "content" && (j - i) * step <= joinPx)
      for (let k = i; k < j; k++) out[k] = "content";
    i = j;
  }
  return out;
}

export function shares(rows) {
  const n = rows.length || 1;
  const c = { content: 0, chrome: 0, decoration: 0, blank: 0 };
  for (const r of rows) c[r]++;
  return Object.fromEntries(Object.entries(c).map(([k, v]) => [k, v / n]));
}

export function longestBlank(rows, step = 2, edges = [], pageEnd = null) {
  let best = 0, bestEnd = -1, run = 0, firstContent = -1;
  const cut = new Set(edges.map((y) => Math.round(y / step)));
  const endRow = pageEnd == null ? Infinity : Math.ceil(pageEnd / step);
  rows.forEach((r, i) => {
    if (i >= endRow) return;
    if (cut.has(i)) run = 0; // a visible box edge (card, hero) splits the run: padding + gap + padding is spacing
    if (r === "blank") { run++; if (run > best) { best = run; bestEnd = i; } } else run = 0;
    if (r === "content" && firstContent < 0) firstContent = i;
  });
  return { deadBand: best * step, deadBandAt: best ? (bestEnd - best + 1) * step : null,
    firstContentY: firstContent < 0 ? null : firstContent * step };
}

const norm = (s) => String(s || "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

const holds = (big, small) => {
  for (let k = big.indexOf(small); k !== -1; k = big.indexOf(small, k + 1)) {
    const end = k + small.length;
    if ((k === 0 || big[k - 1] === " ") && (end === big.length || big[end] === " ")) return true;
  }
  return false;
};

// The same fact twice on the first screen (e.g. "Friday, 15 January 2027" then "NEXT 15 January 2027").
export function duplicates(boxes) {
  const leaves = boxes
    .filter((b) => b.kind === "content" && b.text && !b.cite)
    .map((b) => ({ id: b.id, anc: b.anc || [], t: norm(b.text), tbl: b.tbl ?? null }))
    .filter((b) => b.t.length >= 8 && /\d/.test(b.t)); // facts: dates, times, numbers, prices
  // a parent's innerText holds its children's text, so a parent and its own child are one fact
  const nested = (a, b) => a.anc.includes(b.id) || b.anc.includes(a.id);
  const sameTable = (a, b) => a.tbl != null && a.tbl === b.tbl;
  const out = [];
  for (let i = 0; i < leaves.length; i++) {
    for (let j = 0; j < leaves.length; j++) {
      if (i === j || leaves[i].id === leaves[j].id || nested(leaves[i], leaves[j]) || sameTable(leaves[i], leaves[j])) continue;
      if (holds(leaves[j].t, leaves[i].t) && (leaves[i].t !== leaves[j].t || i < j)) {
        out.push(leaves[i].t);
        break;
      }
    }
  }
  return [...new Set(out)];
}

const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

export function covered(floats, contentRects) {
  const out = [];
  for (const f of floats) {
    for (const c of contentRects) {
      if (hit(f, c)) { out.push({ float: f.label, covers: String(c.text || "").slice(0, 40) }); break; }
    }
  }
  return out;
}

const SIDE = { t: "top", r: "right", b: "bottom", l: "left" };
export function touchingBorders(borders, gap = 2) {
  const out = [];
  const R = (b) => b.x + b.w, Bm = (b) => b.y + b.h;
  borders.forEach((c, i) => {
    const p = borders[c.parent];
    if (!p) return;
    const ins = p.inset || {};
    const d = {
      t: c.y - (p.y + (ins.t || 0)), b: (Bm(p) - (ins.b || 0)) - Bm(c),
      l: c.x - (p.x + (ins.l || 0)), r: (R(p) - (ins.r || 0)) - R(c),
    };
    const sides = [];
    for (const s of ["t", "r", "b", "l"]) {
      const thick = s === "t" || s === "b" ? c.h : c.w;
      if (c.draws[s] && p.draws[s] && d[s] < gap && d[s] > -thick) sides.push(SIDE[s]);
    }
    if (sides.length) out.push({ a: c.name, b: p.name, sides, i });
  });
  for (let i = 0; i < borders.length; i++) {
    for (let j = i + 1; j < borders.length; j++) {
      const a = borders[i], b = borders[j];
      if (a.parent !== b.parent) continue;
      const ox = Math.min(R(a), R(b)) - Math.max(a.x, b.x); // overlap along x (> 0 = side by side vertically)
      const oy = Math.min(Bm(a), Bm(b)) - Math.max(a.y, b.y);
      const [up, lo] = a.y <= b.y ? [a, b] : [b, a];
      const [lf, rt] = a.x <= b.x ? [a, b] : [b, a];
      if (ox > gap && up.draws.b && lo.draws.t && lo.y - Bm(up) < gap && lo.y - Bm(up) > -gap) out.push({ a: lo.name, b: up.name, sides: ["top"], i: j });
      else if (oy > gap && lf.draws.r && rt.draws.l && rt.x - R(lf) < gap && rt.x - R(lf) > -gap) out.push({ a: rt.name, b: lf.name, sides: ["left"], i: j });
    }
  }
  return out;
}

export function score(m, opts = {}) {
  const B = { ...BUDGET, ...(opts.budget || {}) };
  const answerPage = opts.page !== "home";
  const rows = joinGaps(classifyRows(m.viewport, m.boxes));
  const s = shares(rows);
  const under = rows.map((r, i) => (r === "blank" && (m.floats || []).some((f) => i * 2 >= f.y && i * 2 < f.y + f.h) ? "float" : r));
  const { deadBand, deadBandAt, firstContentY } = longestBlank(under, 2, m.edges || [], m.pageEnd);
  const dups = duplicates(m.boxes);
  const cover = covered(m.floats || [], m.contentRects || []);
  const smallTargets = (m.targets || []).filter((t) => !t.inline && (t.w < B.tapMin || t.h < B.tapMin));
  const tinyTargets = smallTargets.filter((t) => t.w < B.tapFloor || t.h < B.tapFloor);
  const smallText = (m.fonts || []).filter((f) => f.chars >= 40 && f.px < B.bodyPxMin);
  const tinyText = (m.fonts || []).filter((f) => f.chars >= 20 && f.px < B.bodyPxFloor);
  const pct = (x) => Math.round(x * 100);

  const metrics = {
    viewport: `${m.viewport.w}x${m.viewport.h}`,
    contentPct: pct(s.content),
    chromePct: pct(s.chrome),
    decorationPct: pct(s.decoration),
    blankPct: pct(s.blank),
    deadBandPx: deadBand,
    deadBandAt,
    firstContentY,
    duplicates: dups,
    floatsOverContent: cover,
    smallTargets: smallTargets.length,
    smallTargetList: smallTargets.slice(0, 12).map((t) => `${t.label} ${t.w}x${t.h}`),
    tinyTargets: tinyTargets.length,
    // Named, so a FAIL says which control to fix.
    tinyTargetList: tinyTargets.slice(0, 12).map((t) => `${t.label} ${t.w}x${t.h}`),
    smallBodyText: smallText.length,
    overflow390: m.overflow ? m.overflow.at390 : null,
    overflow320: m.overflow ? m.overflow.at320 : null,
    cls: m.cls ?? null,
    status: m.status ?? null,
  };

  const F = [];
  const add = (id, level, what, rule) => F.push({ id, level, what, rule });
  if (m.status != null && m.status >= 400)
    add("UX-00", "fail", `the page answered HTTP ${m.status}: this is not the page asked for, nothing else here is meaningful`, "measure the real page");
  if (s.content < B.contentMin)
    add("UX-01", "fail", `only ${pct(s.content)} % of the first phone screen is the page's own content (min ${pct(B.contentMin)} %)`, "first screen = content");
  if (s.chrome > B.chromeMax)
    add("UX-02", "fail", `header/nav/breadcrumb/search take ${pct(s.chrome)} % of the first screen (max ${pct(B.chromeMax)} %)`, "chrome budget");
  const decoMax = answerPage ? B.decorationMaxAnswer : B.decorationMaxHard;
  if (s.decoration > decoMax)
    add("UX-03", s.decoration > B.decorationMaxHard ? "fail" : "warn", `pictures/decoration take ${pct(s.decoration)} % of the first screen (max ${pct(decoMax)} % on ${answerPage ? "an answer page" : "home"})`, "decoration budget");
  if (deadBand > B.deadBandMax)
    add("UX-04", "fail", `an empty band ${deadBand} px tall on the first screen, from y=${deadBandAt} to y=${deadBandAt + deadBand} (max ${B.deadBandMax})`, "no dead bands");
  if (firstContentY == null || firstContentY > B.firstContentMax * m.viewport.h)
    add("UX-05", "fail", firstContentY == null ? "no content at all on the first screen" : `content starts at ${firstContentY} px (max ${Math.round(B.firstContentMax * m.viewport.h)})`, "content starts high");
  if (dups.length) add("UX-06", "fail", `the same fact twice on the first screen: ${dups.map((d) => `"${d}"`).join(", ")}`, "say it once");
  if (cover.length) add("UX-07", "fail", `floating control covers content: ${cover.map((c) => `${c.float} over "${c.covers}"`).join("; ")}`, "nothing covers content (WCAG 2.4.11)");
  const overDeco = m.overDeco || [];
  if (overDeco.length) add("UX-12", "fail", `text drawn across decoration art: ${overDeco.slice(0, 4).map((d) => `${d.deco} through "${d.text}" (${d.px} px)`).join("; ")}`, "text sits on a calm backdrop");
  if (tinyTargets.length) add("UX-08", "fail", `${tinyTargets.length} tap targets under ${B.tapFloor} px: ${metrics.tinyTargetList.join(", ")}`, "WCAG 2.5.8");
  else if (smallTargets.length) add("UX-08", "warn", `${smallTargets.length} tap targets under ${B.tapMin} px`, "Apple 44 / Material 48");
  if (tinyText.length) add("UX-09", "fail", `${tinyText.length} text blocks under ${B.bodyPxFloor} px`, "legible text");
  else if (smallText.length) add("UX-09", "warn", `${smallText.length} paragraphs under ${B.bodyPxMin} px`, "16 px body");
  if (m.overflow && (m.overflow.at390 > 1 || m.overflow.at320 > 1))
    add("UX-10", "fail", `page scrolls sideways (390: +${m.overflow.at390}px, 320: +${m.overflow.at320}px)`, "WCAG 1.4.10 reflow");
  if (m.cls != null && m.cls > B.clsMax) add("UX-11", "fail", `layout shift ${m.cls.toFixed(3)} (max ${B.clsMax})`, "no shaking");
  if (Array.isArray(m.actions)) {
    const own = m.actions;
    const core = opts.core ? own.filter((a) => !a.external && opts.core.test(a.label)) : own;
    if (!own.length) add("UX-18", "fail", "dead end: nothing to do on this page (no action in its body; header, tab bar and footer do not count)", "no dead ends");
    else if (!core.length) add("UX-18", "fail", `dead end: no core action (${opts.core}) in the body, only ${own.slice(0, 5).map((a) => `"${a.label}"`).join(", ")}`, "no dead ends");
  }
  metrics.actions = Array.isArray(m.actions) ? m.actions.length : null;
  if (Array.isArray(m.borders)) {
    const touch = touchingBorders(m.borders);
    if (touch.length) add("UX-19", "fail", `borders touching: ${touch.slice(0, 4).map((t) => `${t.a} on ${t.b} (${t.sides.join(", ")})`).join("; ")}${touch.length > 4 ? ` and ${touch.length - 4} more` : ""}`, "a drawn edge keeps 2 px clear of its parent's and neighbours' lines");
  }
  return { metrics, findings: F, pass: !F.some((f) => f.level === "fail") };
}

export function report(url, r) {
  const m = r.metrics;
  const lines = [
    `${r.pass ? "PASS" : "FAIL"} ${url}  (${m.viewport})`,
    `  first screen: content ${m.contentPct} %, chrome ${m.chromePct} %, decoration ${m.decorationPct} %, blank ${m.blankPct} %; longest empty band ${m.deadBandPx} px; content starts at ${m.firstContentY ?? "-"} px`,
  ];
  for (const f of r.findings) lines.push(`  ${f.level.toUpperCase()} ${f.id} ${f.what} [${f.rule}]`);
  return lines.join("\n");
}
