// UX-24 walls of text on an app screen: one block over 20 visible words, or prose lines adding up to over 45.
// Reading matter (an article, docs, a legal page) is not judged; a site that does not say what it is gets a warning.
export const WALL = { runMax: 20, proseMin: 5, pileMax: 45, pileLines: 4 };

// In-page, no imports: the source is cut out and evaluated in the browser.
function wallCollect() {
  const W = innerWidth, H = innerHeight;
  const seg = new Intl.Segmenter(undefined, { granularity: "word" });
  const NOSPACE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Khmer}\p{Script=Lao}\p{Script=Myanmar}]/u;
  // [start, end] of each word: split on spaces ("push-up", "10:30" and "don't" are one word); scripts written without
  // spaces go through the browser's own segmenter
  const wordsOf = (s) => {
    const out = [];
    for (const m of s.matchAll(/\S+/g)) {
      if (NOSPACE.test(m[0])) {
        for (const g of seg.segment(m[0])) if (g.isWordLike) out.push([m.index + g.index, m.index + g.index + g.segment.length]);
      } else if (/[\p{L}\p{N}]/u.test(m[0])) out.push([m.index, m.index + m[0].length]);
    }
    return out;
  };
  const shownEl = (el) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true, contentVisibilityAuto: true });
  // the window through which el's text can be seen: the screen, cut by every ancestor that clips
  const windows = new Map();
  const windowOf = (el) => {
    if (!el || el === document.documentElement || el === document.body) return { l: 0, t: 0, r: W, b: H };
    if (windows.has(el)) return windows.get(el);
    const cs = getComputedStyle(el);
    let v = cs.position === "fixed" ? { l: 0, t: 0, r: W, b: H } : windowOf(el.parentElement);
    if (cs.display !== "inline" && (cs.overflowX !== "visible" || cs.overflowY !== "visible")) {
      const q = el.getBoundingClientRect();
      v = { l: Math.max(v.l, q.left), t: Math.max(v.t, q.top), r: Math.min(v.r, q.right), b: Math.min(v.b, q.bottom) };
    }
    windows.set(el, v);
    return v;
  };
  const blockOf = (el) => {
    let e = el;
    while (e.parentElement && /^(inline|contents)$/.test(getComputedStyle(e).display)) e = e.parentElement;
    return e;
  };
  // under an opaque layer (a splash, a full-screen popup) the text is in the page but nobody can read it
  const coveredAt = (el, x, y) => {
    const stack = document.elementsFromPoint(x, y);
    const at = stack.findIndex((e) => e === el || el.contains(e));
    return stack.slice(0, Math.max(0, at)).some((e) => {
      if (e.contains(el)) return false;
      const c = (getComputedStyle(e).backgroundColor.match(/[\d.]+/g) || []).map(Number);
      return c.length === 3 || c[3] >= 0.95;
    });
  };
  const runs = new Map();
  const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let n = tw.nextNode(); n; n = tw.nextNode()) {
    const el = n.parentElement;
    if (!el || !n.nodeValue.trim() || /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE)$/.test(el.tagName) || !shownEl(el)) continue;
    const v = windowOf(el);
    const seen = [];
    for (const [a, b] of wordsOf(n.nodeValue)) {
      range.setStart(n, a);
      range.setEnd(n, b);
      const q = range.getBoundingClientRect();
      const x = (q.left + q.right) / 2, y = (q.top + q.bottom) / 2;
      if (q.width > 0 && x > v.l && x < v.r && y > v.t && y < v.b && !coveredAt(el, x, y)) seen.push({ w: n.nodeValue.slice(a, b), y: q.top });
    }
    if (!seen.length) continue;
    const block = blockOf(el);
    if (!runs.has(block)) runs.set(block, []);
    runs.get(block).push(...seen);
  }
  const CONTROL = "a[href],button,select,option,label,input,textarea,summary,[role=button],[role=tab],[role=link],[role=option],[role=switch],[role=radio],[role=checkbox]";
  const inBar = (el) => {
    const bar = el.closest("header,nav,footer,[role=banner],[role=navigation],[role=contentinfo]");
    return !!bar && !bar.closest("main,[role=main]");
  };
  const list = [...runs].map(([el, ws]) => ({
    text: ws.map((w) => w.w).join(" ").slice(0, 90),
    words: ws.length,
    y: Math.round(Math.min(...ws.map((w) => w.y))),
    control: !!el.closest(CONTROL),
    table: !!el.closest("table,[role=table],[role=grid]"),
    bar: inBar(el),
  }));
  // what the page says it is
  const ld = [...document.querySelectorAll('script[type="application/ld+json"]')].map((s) => s.textContent).join(" ");
  const og = (document.querySelector('meta[property="og:type"]') || {}).content || "";
  const count = (el) => wordsOf(el.innerText || "").length;
  const all = count(document.querySelector("main,[role=main]") || document.body);
  // one <article> holding most of the page, with a heading and paragraphs of prose; an app's cards are many small ones
  const article = [...document.querySelectorAll("article")].some((a) => a.querySelector("h1,h2") && count(a) >= 150 &&
    count(a) >= all * 0.6 && [...a.querySelectorAll("p")].filter((p) => count(p) >= 25).length >= 3);
  const READ_PATH = /(^|\/)(privacy|terms|legal|imprint|licen[cs]es?|cookies?|disclaimer|docs?|documentation|blog|news|articles?|stories|story|guides?|help|faq|about)([-/.]|$)/i;
  const reading = /"@type"\s*:\s*\[?\s*"(?:\w*Article|BlogPosting|Report|Book|Chapter)"/.test(ld) || /^article$/i.test(og) ||
    article || READ_PATH.test(location.pathname);
  return { runs: list, reading, manifest: (document.querySelector('link[rel~="manifest"]') || {}).href || null };
}
// end wallCollect

/** Does the page call itself an app? Its web app manifest opens it without browser bars. Not said or unreadable = null. */
export async function installsAsApp(page, href) {
  if (!href || !/^https?:/.test(href)) return null;
  try {
    const j = JSON.parse(await (await page.request.get(href, { timeout: 8000 })).text());
    return /^(standalone|fullscreen|minimal-ui)$/.test(j.display || "") || null;
  } catch {
    return null;
  }
}

/** "app" fails, "reading" is never judged, "unknown" warns. `asked` is --screen and outranks what the page says. */
export const screenKind = ({ asked, reading, app }) => asked || (reading ? "reading" : app ? "app" : "unknown");

export function scoreWall(runs, kind) {
  if (kind === "reading") return [];
  const level = kind === "app" ? "fail" : "warn";
  const rule = "a wall of text is never the answer: show it, say it, one short line";
  const long = runs.filter((r) => r.words > WALL.runMax && !r.table).sort((a, b) => b.words - a.words);
  if (long.length) {
    return long.map((r) => ({ id: "UX-24", level, rule,
      what: `wall of text: ${r.words} words in one block at y=${r.y} (max ${WALL.runMax}): "${r.text}"` }));
  }
  const prose = runs.filter((r) => r.words >= WALL.proseMin && !r.control && !r.table && !r.bar);
  const sum = prose.reduce((n, r) => n + r.words, 0);
  if (sum <= WALL.pileMax || prose.length < WALL.pileLines) return [];
  return [{ id: "UX-24", level, rule,
    what: `wall of short lines: ${sum} words in ${prose.length} lines on the first screen (max ${WALL.pileMax}): ${prose.slice(0, 4).map((r) => `"${r.text.slice(0, 40)}"`).join(", ")}` }];
}
