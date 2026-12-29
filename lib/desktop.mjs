// UX-25: the desktop screen is used.
// A phone page stretched to 1440 px spreads one screen of facts over two ("content dispersion", P10 P32). Measured at
// 1440 x 900: the page's own content that lies below the fold, and the free room on the first screen.
//   fail  a few things (up to `few`) lie below the fold, and all of them would have fitted in that room
//   warn  a longer list would have fitted, or only what comes next would have (the first `nextPx` below the fold)
// Reading matter runs down the page on purpose: there only the length of its lines is judged (P33).
// It cannot tell whether what stays on the first screen is the right thing, nor whether the page looks good.
export const DESKTOP = { cell: 20, air: 24, roomW: 240, roomH: 120, rooms: 3, fill: 0.6, foldSlack: 40, nextPx: 500, thumb: 200, lineH: 24, few: 12, lineChars: 100 };

// In-page, no imports: the source is cut out and evaluated in the browser.
function desktopCollect() {
  const W = innerWidth, H = innerHeight, top = scrollY;
  const bar = (el) => {
    if (el.closest("footer,[role=contentinfo]") && !el.closest("article footer,main footer")) return true;
    const b = el.closest("header,nav,[role=banner],[role=navigation]");
    return !!b && !b.closest("main,article,[role=main]");
  };
  const fixed = (el) => { for (let e = el; e; e = e.parentElement) if (/^(fixed|sticky)$/.test(getComputedStyle(e).position)) return true; return false; };
  // text that fades in on scroll is still there, so opacity is not asked
  const shown = (el) => el.checkVisibility({ visibilityProperty: true });
  // cut away by a clipping parent (a closed panel, the hidden slides of a carousel)
  const cut = (el, r) => {
    for (let e = el.parentElement; e && e !== document.body && e !== document.documentElement; e = e.parentElement) {
      const cs = getComputedStyle(e);
      if (cs.display === "inline" || (cs.overflowX === "visible" && cs.overflowY === "visible")) continue;
      const q = e.getBoundingClientRect();
      if (r.right <= q.left + 1 || r.left >= q.right - 1 || r.bottom <= q.top + 1 || r.top >= q.bottom - 1) return true;
    }
    return false;
  };
  const boxes = [];
  const add = (el, r, kind, label) => {
    if (r.width < 2 || r.height < 2 || r.right <= 0 || r.left >= W || cut(el, r)) return;
    boxes.push({ x: r.left, y: r.top + top, w: r.width, h: r.height, kind, bar: bar(el), fixed: fixed(el), label: label.replace(/\s+/g, " ").trim().slice(0, 200) });
  };
  const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let n = tw.nextNode(); n; n = tw.nextNode()) {
    const el = n.parentElement;
    if (!el || !n.nodeValue.trim() || el.closest("script,style,noscript,template,svg") || !shown(el)) continue;
    range.selectNodeContents(n);
    for (const r of range.getClientRects()) add(el, r, "text", n.nodeValue);
  }
  for (const el of document.querySelectorAll("button,input:not([type=hidden]),select,textarea,[role=button]")) if (shown(el)) add(el, el.getBoundingClientRect(), "control", el.innerText || el.getAttribute("aria-label") || el.tagName);
  for (const el of document.querySelectorAll("img,svg,canvas,video,iframe,object,embed")) {
    const r = el.getBoundingClientRect();
    if (shown(el) && r.width >= 40 && r.height >= 40) add(el, r, "picture", el.getAttribute("alt") || el.getAttribute("aria-label") || "picture");
  }
  // a photo set as a background is a picture too; a plain colour or gradient is empty space, however large
  for (const el of document.querySelectorAll("body *")) {
    if (!/url\(/.test(getComputedStyle(el).backgroundImage) || !shown(el)) continue;
    const r = el.getBoundingClientRect();
    if (r.width >= 40 && r.height >= 40) add(el, r, "picture", "background picture");
  }
  const lines = [];
  for (const p of document.querySelectorAll("p,li,dd,blockquote")) {
    if (!shown(p) || p.querySelector("p,li,dd,blockquote")) continue;
    range.selectNodeContents(p);
    const tops = [];
    for (const r of range.getClientRects()) if (r.width > 1 && !tops.some((t) => Math.abs(t - r.top) < r.height / 2)) tops.push(r.top);
    const text = p.innerText.replace(/\s+/g, " ").trim();
    if (tops.length >= 3) lines.push({ chars: Math.round(text.length / (tops.length - 0.5)), text: text.slice(0, 50) });
  }
  return { w: W, h: H, boxes, lines };
}
// end desktopCollect

/** The largest free rectangles of the first screen, `air` away from everything on it, largest first. */
export function freeRooms(m) {
  const D = DESKTOP, cols = Math.floor(m.w / D.cell), rows = Math.floor(m.h / D.cell);
  const taken = Array.from({ length: rows }, () => new Uint8Array(cols));
  const mark = (x, y, w, h) => {
    for (let r = Math.max(0, Math.floor(y / D.cell)); r < Math.min(rows, Math.ceil((y + h) / D.cell)); r++)
      for (let c = Math.max(0, Math.floor(x / D.cell)); c < Math.min(cols, Math.ceil((x + w) / D.cell)); c++) taken[r][c] = 1;
  };
  for (const b of m.boxes) if (b.y < m.h) mark(b.x - D.air, b.y - D.air, b.w + 2 * D.air, b.h + 2 * D.air);
  // the header is the full width of the page, and nothing is put against the edges of the window
  const head = Math.max(0, ...m.boxes.filter((b) => b.bar && b.y < 120).map((b) => b.y + b.h));
  mark(0, 0, m.w, Math.max(head, D.air));
  mark(0, m.h - D.air, m.w, D.air);
  mark(0, 0, D.air, m.h);
  mark(m.w - D.air, 0, D.air, m.h);
  const rooms = [];
  while (rooms.length < D.rooms) {
    let best = null;
    const up = new Array(cols).fill(0);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) up[c] = taken[r][c] ? 0 : up[c] + 1;
      for (let c = 0; c < cols; c++) {
        let tall = up[c];
        for (let k = c; k >= 0 && tall; k--) {
          tall = Math.min(tall, up[k]);
          const w = (c - k + 1) * D.cell, h = tall * D.cell;
          if (w >= D.roomW && h >= D.roomH && (!best || w * h > best.w * best.h)) best = { x: k * D.cell, y: (r - tall + 1) * D.cell, w, h };
        }
      }
    }
    if (!best) break;
    rooms.push(best);
    mark(best.x, best.y, best.w, best.h);
  }
  return rooms;
}

// What the content needs once it stands beside the rest at a normal size: a fact set 100 px high is still one short line,
// and a picture can be a thumbnail. Four facts blown up over two screens are the fault this measures, not an excuse.
const need = (boxes) => boxes.reduce((n, b) => {
  if (b.kind === "picture") return n + (Math.min(b.w, DESKTOP.thumb) + 16) * (Math.min(b.h, DESKTOP.thumb) + 16);
  const scale = b.kind === "text" ? Math.min(1, DESKTOP.lineH / b.h) : 1;
  return n + (b.w * scale + 16) * (b.h * scale * (b.kind === "text" ? 1.6 : 1) + (b.kind === "text" ? 0 : 16));
}, 0);
const plain = (t) => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

export function scoreDesktop(m, kind) {
  const D = DESKTOP, F = [];
  if (kind !== "reading") {
    // a fact that stands on the first screen may be shown again, large, further down
    const first = ` ${plain(m.boxes.filter((b) => b.y + b.h <= m.h && b.kind !== "picture").map((b) => b.label).join(" "))} `;
    const again = (b) => b.kind === "text" && first.includes(` ${plain(b.label)} `);
    const below = m.boxes.filter((b) => !b.bar && !b.fixed && b.y >= m.h - 4 && !again(b));
    const bottom = Math.max(0, ...below.map((b) => b.y + b.h));
    if (below.some((b) => b.kind !== "picture") && bottom > m.h + D.foldSlack) {
      const rooms = freeRooms(m);
      const room = rooms.reduce((n, r) => n + r.w * r.h, 0) * D.fill;
      const next = below.filter((b) => b.y < m.h + D.nextPx);
      const say = (set) => {
        const names = [...new Set(set.sort((a, b) => a.y - b.y).map((b) => b.label).filter(Boolean))].slice(0, 4).map((t) => `"${t.slice(0, 40)}"`).join(", ");
        const r = rooms[0];
        return `${names} below the fold at ${m.w} x ${m.h}, while ${r.w} x ${r.h} px at x=${r.x}, y=${r.y} is empty`;
      };
      const rule = "on a desktop, put what belongs together side by side on the first screen (P10)";
      const facts = new Set(below.filter((b) => b.kind !== "picture").map((b) => plain(b.label))).size;
      if (room && need(below) <= room) F.push({ id: "UX-25", level: facts <= D.few ? "fail" : "warn", rule, what: `the whole page fits on one desktop screen, but you must scroll: ${say(below)}` });
      else if (room && next.some((b) => b.kind !== "picture") && need(next) <= room) F.push({ id: "UX-25", level: "warn", rule, what: `what comes next would fit on the first screen: ${say(next)}` });
    }
  }
  const long = m.lines.filter((l) => l.chars >= D.lineChars).sort((a, b) => b.chars - a.chars);
  if (long.length) F.push({ id: "UX-25", level: "warn", rule: "50 to 75 characters a line, 80 at most (P33)",
    what: `${long.length} paragraphs run ${D.lineChars}+ characters a line at ${m.w} px, the longest ${long[0].chars}: "${long[0].text}"` });
  return F;
}
