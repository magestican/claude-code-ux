// In-page collector for ux-audit. Runs inside the browser (page.evaluate), returns plain data for lib/score.mjs.
// Kept as a function source string so it has no imports. Argument: { media: "decoration" | "content" }.
// eslint-disable-next-line no-unused-vars
function uxCollect(opts) {
  const W = innerWidth, H = innerHeight;
  const media = (opts && opts.media) || "decoration";
  const CHROME = 'header,nav,[role=banner],[role=navigation],[role=search],[aria-label*="readcrumb" i],.breadcrumb,.breadcrumbs,.crumbs,[class*="cookie" i],[id*="cookie" i],[class*="consent" i]';
  const ALWAYS_CHROME = '[role=search],[aria-label*="readcrumb" i],.breadcrumb,.breadcrumbs,.crumbs,[class*="cookie" i],[id*="cookie" i],[class*="consent" i]';
  const visible = (el) => {
    for (let e = el; e && e.nodeType === 1; e = e.parentElement) {
      const cs = getComputedStyle(e);
      if (cs.display === "none" || cs.visibility === "hidden" || +cs.opacity < 0.05) return false;
    }
    return true;
  };
  const clip = (r) => {
    const y = Math.max(0, r.top), b = Math.min(H, r.bottom);
    const x = Math.max(0, r.left), rr = Math.min(W, r.right);
    return b > y && rr > x ? { x, y, w: rr - x, h: b - y } : null;
  };
  const pageTool = (el) => {
    if (!el.matches("[role=search]")) return false;
    const m = el.closest("main,article,[role=main]");
    const h1 = m && m.querySelector("h1");
    return !!(h1 && !h1.contains(el) && (h1.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING));
  };
  // so is one that holds the h1 and the page's own figures (a calculator that shows its answer in <header>)
  const heroHeader = (el) => el.matches("header,[role=banner]") && !!el.querySelector("h1") && (el.getBoundingClientRect().height > H * 0.4 || !!el.querySelector("output,dl"));
  // chrome containers: site header/nav outside main/article, plus breadcrumbs/search/cookie anywhere
  const chromeEls = [...document.querySelectorAll(CHROME)].filter(
    (el) => visible(el) && (el.matches(ALWAYS_CHROME) || !el.closest("main,article,[role=main]")) && !pageTool(el) && !heroHeader(el)
  );
  const inChrome = (el) => chromeEls.some((c) => c === el || c.contains(el));
  // fixed/sticky layers
  const layerOf = (el) => {
    for (let e = el; e && e !== document.body && e.nodeType === 1; e = e.parentElement) {
      const p = getComputedStyle(e).position;
      if (p === "fixed" || p === "sticky") return e;
    }
    return null;
  };
  const modal = [...document.querySelectorAll('dialog:modal,[aria-modal="true"]')].find((d) => visible(d) && clip(d.getBoundingClientRect()));
  const inert = (el) => !!modal && !modal.contains(el);
  const boxes = [], floats = [], contentRects = [], textLines = [];
  const seenFloat = new Set();
  for (const c of chromeEls) {
    if (chromeEls.some((o) => o !== c && o.contains(c))) continue; // outermost only
    const r = clip(c.getBoundingClientRect());
    if (r) boxes.push({ y: r.y, h: r.h, kind: "chrome", text: (c.innerText || "").slice(0, 80) });
  }
  let flowEmpty = null;
  const pageFlowEmpty = () => {
    if (flowEmpty !== null) return flowEmpty;
    flowEmpty = true;
    const ink = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = ink.nextNode(); n; n = ink.nextNode()) {
      const el = n.parentElement;
      if (n.nodeValue.trim() && el && !/^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE)$/.test(el.tagName) && visible(el) && !layerOf(el)) return (flowEmpty = false);
    }
    for (const el of document.body.querySelectorAll("img,svg,video,canvas,iframe,input,button,select,textarea")) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0 && visible(el) && !layerOf(el)) return (flowEmpty = false);
    }
    return flowEmpty;
  };
  const isScreen = (layer) => {
    if (!layer || getComputedStyle(layer).position !== "fixed") return false;
    const r = layer.getBoundingClientRect();
    return r.left <= 1 && r.top <= 1 && r.right >= W - 1 && r.bottom >= H - 1 && pageFlowEmpty();
  };
  let onStage = null;
  const isStage = () => onStage ??= [...document.querySelectorAll("canvas")].some((c) => {
    const r = c.getBoundingClientRect();
    return visible(c) && r.left <= 1 && r.top <= 1 && r.right >= W - 1 && r.bottom >= H - 1;
  }) && pageFlowEmpty();
  // a button that only leaves, stops or sets something is no action of the game itself
  const ASIDE = /\b(back|close|exit|quit|leave|home|pause|resume|menu|settings|options|help|info|about|sound|music|mute|unmute|volume|full ?screen|share|accept|agree|cookies?|consent)\b/i;
  const isFloat = (layer) => {
    if (!layer) return false; // a pinned layer counts as floating even when it sits inside <header> in the DOM
    if (isScreen(layer)) return false;
    const r = layer.getBoundingClientRect();
    const cs = getComputedStyle(layer);
    if (cs.position === "sticky") {
      // sticky only floats while it is stuck; in its place in the flow it is part of the page (a tab bar under the h1)
      const t = parseFloat(cs.top), b = parseFloat(cs.bottom);
      const stuck = (!isNaN(t) && Math.abs(r.top - t) <= 1 && window.scrollY > 0) || (!isNaN(b) && Math.abs(H - r.bottom - b) <= 1);
      if (!stuck) return false;
    }
    const topBar = r.top <= 1 && r.width >= W * 0.9 && r.height <= H * 0.2;
    if (topBar) return false; // a pinned top bar is chrome-like; it was counted if it is a header
    // an app's bottom tab bar: full width, short, pinned to the bottom, and navigation (a <nav> or role=navigation/
    // tablist, itself or inside). It is chrome like the top bar (counted by CHROME); a bottom CTA or banner is not.
    const bottomBar = Math.abs(H - r.bottom) <= 1 && r.width >= W * 0.9 && r.height <= H * 0.15;
    const isNav = layer.matches("nav,[role=navigation],[role=tablist]") || !!layer.querySelector("nav,[role=navigation],[role=tablist]");
    if (bottomBar && isNav) return false;
    const stage = layer.matches("canvas,iframe,.leaflet-container,.maplibregl-map,.mapboxgl-map") || !!layer.querySelector("canvas,.leaflet-container,.maplibregl-map,.mapboxgl-map");
    if (stage && r.width * r.height >= W * H * 0.5) return false;
    return true; // fixed, or sticky and stuck (top or bottom)
  };
  const isBackdrop = (layer) => !!layer && parseInt(getComputedStyle(layer).zIndex, 10) < 0;
  const addFloat = (layer) => {
    if (seenFloat.has(layer)) return;
    seenFloat.add(layer);
    const r = clip(layer.getBoundingClientRect());
    if (r) floats.push({ ...r, label: ((layer.innerText || layer.getAttribute("aria-label") || layer.tagName) + "").trim().slice(0, 30) });
  };
  // text leaves
  const ids = new Map();
  const idOf = (el) => { if (!ids.has(el)) ids.set(el, ids.size + 1); return ids.get(el); };
  // The grid `p` is one tile of: tiles side by side, a grid of >= 2 columns (a one-column grid is a page of sections,
  // whose repeats still count) holding >= 2 children of p's tag and class. Else null.
  const tileSet = (p) => {
    const q = p.parentElement;
    if (!q || q === document.body) return null;
    const qs = getComputedStyle(q);
    if (!/grid/.test(qs.display) || qs.gridTemplateColumns.trim().split(/\s+/).length < 2) return null;
    const twins = [...q.children].filter((c) => c.tagName === p.tagName && c.className === p.className);
    return twins.length >= 2 ? q : null;
  };
  const setOf = (el) => {
    const cell = el.closest("td,th");
    if (cell) return idOf(cell.closest("table"));
    const li = el.closest("li");
    if (li && li.parentElement) return idOf(li.parentElement);
    for (let p = el; p && p.parentElement && p.parentElement !== document.body; p = p.parentElement) {
      const q = tileSet(p);
      if (q) return idOf(q);
    }
    return null;
  };
  const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const fonts = [];
  const fontSeen = new Set();
  for (let n = tw.nextNode(); n; n = tw.nextNode()) {
    const t = n.nodeValue.trim();
    const el = n.parentElement;
    if (!t || !el || /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE)$/.test(el.tagName) || !visible(el)) continue;
    if (!fontSeen.has(el)) {
      fontSeen.add(el);
      const own = [...el.childNodes].filter((c) => c.nodeType === 3).map((c) => c.nodeValue.trim()).join(" ");
      if (own.length >= 20) fonts.push({ px: parseFloat(getComputedStyle(el).fontSize), chars: own.length, text: own.slice(0, 40) });
    }
    const layer = layerOf(el);
    if (isFloat(layer)) { addFloat(layer); continue; }
    if (inChrome(el)) continue;
    const range = document.createRange();
    range.selectNodeContents(n);
    for (const rr of range.getClientRects()) {
      const r = clip(rr);
      if (!r) continue;
      const text = (el.innerText || t).trim().slice(0, 120);
      // grow the glyph box to its line box, so the leading of a paragraph is part of the paragraph
      const lh = parseFloat(getComputedStyle(el).lineHeight) || r.h * 1.2;
      const pad = Math.max(0, (lh - r.h) / 2);
      const anc = [];
      for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) anc.push(idOf(p));
      boxes.push({ y: Math.max(0, r.y - pad), h: r.h + 2 * pad, kind: "content", text, id: idOf(el), anc, cite: !!el.closest("cite"),
        tbl: setOf(el) });
      if (inert(el)) continue;
      contentRects.push({ ...r, text });
      textLines.push({ el, r, text });
    }
  }
  const shown = (el) => {
    const q = el.getBoundingClientRect();
    let t = q.top, b = q.bottom, l = q.left, r = q.right;
    for (let p = el.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
      const cs = getComputedStyle(p);
      if (cs.overflowY !== "visible" || cs.overflowX !== "visible") {
        const pr = p.getBoundingClientRect();
        if (cs.overflowY !== "visible") { t = Math.max(t, pr.top); b = Math.min(b, pr.bottom); }
        if (cs.overflowX !== "visible") { l = Math.max(l, pr.left); r = Math.min(r, pr.right); }
      }
      if (cs.position === "fixed") break;
    }
    return { top: t, bottom: b, left: l, right: r, width: Math.max(0, r - l), height: Math.max(0, b - t) };
  };
  const dataPlot = (svg) => {
    if (!svg.closest("figure,[role=img][aria-label],[role=img][aria-labelledby]")) return false;
    for (const p of svg.querySelectorAll("path,polyline")) {
      const d = p.tagName.toLowerCase() === "polyline" ? "M" + (p.getAttribute("points") || "") : p.getAttribute("d") || "";
      if (/[CcQqSsTtAa]/.test(d)) continue;
      const n = (d.match(/-?\d*\.?\d+(?:e-?\d+)?/gi) || []).map(Number);
      let run = 1, best = 1;
      for (let i = 2; i + 1 < n.length; i += 2) { run = n[i] >= n[i - 2] ? run + 1 : 1; if (run > best) best = run; }
      if (best >= 12) return true;
    }
    return false;
  };
  const boxedEl = (el) => {
    const cs = getComputedStyle(el);
    const solid = (c) => c && c !== "transparent" && !/rgba\([^)]*,\s*0\)$/.test(c);
    return (solid(cs.backgroundColor) && cs.backgroundColor !== getComputedStyle(document.body).backgroundColor) ||
      cs.backgroundImage !== "none" || (parseFloat(cs.borderTopWidth) > 0 && solid(cs.borderTopColor));
  };
  // media and controls
  for (const el of document.querySelectorAll("*")) {
    if (inChrome(el) && !isFloat(layerOf(el))) continue;
    const tag = el.tagName;
    let kind = null;
    const rect = shown(el);
    if (rect.width < 2 || rect.height < 2 || rect.bottom <= 0 || rect.top >= H) continue;
    if (/^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(tag)) kind = "content";
    else if (el.matches("a[href],[role=button]") && tileSet(el) && boxedEl(el)) kind = "content";
    else if (/^(CANVAS|IFRAME)$/.test(tag) || el.matches(".leaflet-container,.maplibregl-map,.mapboxgl-map")) kind = "content";
    else if (tag === "svg") {
      if (el.parentElement && el.parentElement.closest("svg")) continue;
      if (rect.width < 48 || rect.height < 48) continue; // icons ride along with their text
      kind = el.querySelector("text") || el.querySelectorAll("*").length > 40 || dataPlot(el) ? "content" : media;
    } else if (/^(IMG|VIDEO)$/.test(tag)) kind = rect.width >= 48 && rect.height >= 48 ? media : null;
    else if (tag !== "PICTURE") {
      const bg = getComputedStyle(el).backgroundImage;
      if (bg && bg.includes("url(") && rect.width >= 120 && rect.height >= 60) kind = media;
    }
    if (!kind || !visible(el)) continue;
    const layer = layerOf(el);
    if (isBackdrop(layer)) continue;
    if (isFloat(layer)) { addFloat(layer); continue; }
    const r = clip(rect);
    if (r) boxes.push({ y: r.y, h: r.h, kind });
  }
  const overDeco = [];
  const decoSeen = new Set();
  for (const el of document.querySelectorAll("body *")) {
    if (inChrome(el) || !textLines.length) continue;
    const tag = el.tagName;
    let deco = false;
    if (tag === "IMG") deco = true;
    else if (tag === "svg") deco = !(el.parentElement && el.parentElement.closest("svg")) && !el.querySelector("text");
    else deco = /url\(/.test(getComputedStyle(el).backgroundImage);
    if (!deco) continue;
    const q = shown(el);
    if (q.width < 48 || q.height < 24 || q.bottom <= 0 || q.top >= H || !visible(el)) continue;
    const band = el.offsetParent || el.parentElement;
    if (band) {
      const b = band.getBoundingClientRect();
      if (b.width * b.height > 0 && (q.width * q.height) / (b.width * b.height) >= 0.8) continue;
    }
    for (const t of textLines) {
      if (el.contains(t.el)) continue; // its own background: a card, a bullet, a button
      const ix = Math.min(q.right, t.r.x + t.r.w) - Math.max(q.left, t.r.x);
      const iy = Math.min(q.bottom, t.r.y + t.r.h) - Math.max(q.top, t.r.y);
      if (ix > 4 && iy > 4) {
        const name = tag.toLowerCase() + (el.id ? `#${el.id}` : "") + (typeof el.className === "string" && el.className.trim() ? `.${el.className.trim().split(/\s+/)[0]}` : "");
        if (!el.hasAttribute("data-ux-deco")) el.setAttribute("data-ux-deco", String(decoSeen.size));
        decoSeen.add(el);
        const sel = `[data-ux-deco="${el.getAttribute("data-ux-deco")}"]`;
        // one candidate per text LINE, with every decoration crossing it: layers stack (hills under a fence), so the
        // pixel check hides them all at once. A box overlap is only a candidate: lib/overdeco.mjs looks at the paint
        // (a ridge's box can overlap a line while its hills stay below it; soft white clouds behind dark text read fine)
        let c = overDeco.find((o) => o._t === t);
        if (!c) {
          c = { _t: t, deco: name, text: t.text.slice(0, 60), px: Math.round(iy), sels: [], decos: [],
            line: { x: t.r.x, y: t.r.y, w: t.r.w, h: t.r.h }, color: getComputedStyle(t.el).color };
          overDeco.push(c);
        }
        c.sels.push(sel); c.decos.push(name);
        if (iy > c.px) { c.px = Math.round(iy); c.deco = name; }
      }
    }
  }
  // visible edges of boxed blocks (background, border, shadow) crossing the first screen: a blank run is split there,
  // so card padding + section gap + card padding is not read as one dead band (score.mjs longestBlank)
  const edges = [];
  const pageBg = getComputedStyle(document.body).backgroundColor;
  const opaque = (c) => c && c !== "transparent" && !/rgba\([^)]*,\s*0\)$/.test(c);
  for (const el of document.querySelectorAll("body *")) {
    const rect = el.getBoundingClientRect();
    if (rect.width < W * 0.5 || rect.height < 8 || rect.bottom <= 0 || rect.top >= H) continue;
    const cs = getComputedStyle(el);
    const boxed = (opaque(cs.backgroundColor) && cs.backgroundColor !== pageBg) || cs.backgroundImage !== "none" || cs.boxShadow !== "none" ||
      (parseFloat(cs.borderTopWidth) > 0 && opaque(cs.borderTopColor)) || (parseFloat(cs.borderBottomWidth) > 0 && opaque(cs.borderBottomColor));
    if (!boxed || !visible(el)) continue;
    for (const y of [rect.top, rect.bottom]) if (y > 0 && y < H) edges.push(Math.round(y));
  }
  const borders = [];
  const drawnEls = [];
  const ring = (bs) => bs !== "none" && bs.split(/,(?![^(]*\))/).some((s) => {
    const col = (s.match(/rgba?\([^)]*\)/) || ["rgb(0,0,0)"])[0];
    const n = s.replace(/rgba?\([^)]*\)/, "").match(/-?[\d.]+px/g) || [];
    return opaque(col) && n.length >= 4 && parseFloat(n[2]) === 0 && parseFloat(n[3]) > 0;
  });
  for (const el of document.querySelectorAll("body *")) {
    if (el.closest("td,th,svg")) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2 || !(r.bottom > 0 && r.top < H && r.right > 0 && r.left < W) || !visible(el)) continue;
    const cs = getComputedStyle(el);
    const side = (s) => parseFloat(cs[`border${s}Width`]) > 0 && !/^(none|hidden)$/.test(cs[`border${s}Style`]) && opaque(cs[`border${s}Color`]);
    let draws = { t: side("Top"), r: side("Right"), b: side("Bottom"), l: side("Left") };
    const thin = Math.min(r.width, r.height) <= 8 && Math.max(r.width, r.height) >= 12 && opaque(cs.backgroundColor) && !(el.innerText || "").trim();
    if (ring(cs.boxShadow) || thin) draws = { t: true, r: true, b: true, l: true };
    if (!draws.t && !draws.r && !draws.b && !draws.l) continue;
    const w = (s) => (side(s) ? parseFloat(cs[`border${s}Width`]) : 0);
    const name = el.tagName.toLowerCase() + (el.id ? `#${el.id}` : "") + (typeof el.className === "string" && el.className.trim() ? `.${el.className.trim().split(/\s+/)[0]}` : "");
    drawnEls.push(el);
    borders.push({ name, x: r.left, y: r.top, w: r.width, h: r.height, draws, inset: { t: w("Top"), r: w("Right"), b: w("Bottom"), l: w("Left") }, parent: -1 });
  }
  const drawnAt = new Map(drawnEls.map((el, i) => [el, i]));
  drawnEls.forEach((el, i) => {
    for (let e = el.parentElement; e && e !== document.body; e = e.parentElement) {
      const k = drawnAt.has(e) ? drawnAt.get(e) : -1;
      if (k >= 0) { borders[i].parent = k; break; }
    }
  });
  // tap targets on the whole page
  const targets = [];
  const actions = [];
  const BAR = "header,nav,footer,[role=banner],[role=navigation],[role=contentinfo]";
  // a pinned bar whose button does the thing the page is for (Add to bag) is an action; a cookie bar's is not
  const PINNED_CTA = /^\s*(add to (bag|cart|basket)|buy|order|book|check ?out|start)\b/i;
  for (const el of document.querySelectorAll('a[href],button,input:not([type=hidden]),select,textarea,summary,[role=button],[role=tab],[role=link]')) {
    if (!visible(el)) continue;
    if (el.checkVisibility && !el.checkVisibility()) continue;
    let r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) continue;
    // a "stretched" link: its ::after is absolute over the card, so the card is the tap target
    const after = getComputedStyle(el, "::after");
    if (after.content !== "none" && after.position === "absolute" && getComputedStyle(el).position === "static" && el.offsetParent) {
      const c = el.offsetParent.getBoundingClientRect();
      if (c.width * c.height > r.width * r.height) r = c;
    }
    if (el.tagName === "INPUT" && /^(radio|checkbox)$/.test(el.type) && el.labels) {
      for (const lab of el.labels) {
        const c = lab.getBoundingClientRect();
        if (c.width * c.height > r.width * r.height) r = c;
      }
    }
    const block = el.parentElement ? (el.parentElement.innerText || "").length : 0;
    const inline = el.tagName === "A" && getComputedStyle(el).display === "inline" && block > (el.innerText || "").length + 20;
    targets.push({ w: Math.round(r.width), h: Math.round(r.height), label: ((el.innerText || el.getAttribute("aria-label") || el.tagName) + "").trim().slice(0, 30), inline });
    const layer = layerOf(el);
    if (!el.closest(BAR) && (!layer || isScreen(layer) || layer.matches("main,[role=main]") || (el.tagName === "BUTTON" && PINNED_CTA.test(el.innerText || "")) || (el.tagName === "BUTTON" && isStage() && !ASIDE.test(el.innerText || el.getAttribute("aria-label") || "")))) {
      let external = false;
      try { external = !!el.href && new URL(el.href, location.href).origin !== location.origin; } catch (e) { external = false; }
      actions.push({ label: ((el.innerText || el.getAttribute("aria-label") || el.value || el.tagName) + "").trim().slice(0, 60), external });
    }
  }
  let pageEnd = 0;
  const pinnedLow = (el) => { const l = layerOf(el); return !!l && !isScreen(l) && Math.abs(H - l.getBoundingClientRect().bottom) <= 1; };
  const inkTw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = inkTw.nextNode(); n; n = inkTw.nextNode()) {
    const el = n.parentElement;
    if (!n.nodeValue.trim() || !el || /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE)$/.test(el.tagName) || !visible(el) || pinnedLow(el)) continue;
    const range = document.createRange();
    range.selectNodeContents(n);
    for (const rr of range.getClientRects()) if (rr.height > 0) pageEnd = Math.max(pageEnd, rr.bottom);
  }
  for (const el of document.querySelectorAll("img,svg,video,canvas,iframe,input,button,select,textarea,picture")) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0 && visible(el) && !pinnedLow(el)) pageEnd = Math.max(pageEnd, r.bottom);
  }
  const onFirst = (r) => r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < H && r.right > 0 && r.left < W;
  let logo = null;
  const LOGO = '[class*="logo" i],[id*="logo" i],[aria-label*="logo" i],[alt*="logo" i],[class*="wordmark" i],[class*="brand" i]';
  for (const el of document.querySelectorAll(LOGO)) {
    if (visible(el) && onFirst(el.getBoundingClientRect())) { logo = (el.getAttribute("alt") || el.getAttribute("aria-label") || el.innerText || el.tagName).trim().slice(0, 30) || el.tagName; break; }
  }
  if (!logo) {
    for (const im of document.querySelectorAll("h1 img[alt]")) {
      const alt = im.getAttribute("alt").trim();
      if (alt && visible(im) && onFirst(im.getBoundingClientRect())) { logo = alt.slice(0, 30); break; }
    }
  }
  if (!logo) {
    for (const im of document.querySelectorAll('h1 img[alt=""]')) {
      const h1 = im.closest("h1"), r = im.getBoundingClientRect();
      if (!visible(im) || !onFirst(r) || r.width < h1.getBoundingClientRect().width / 2) continue;
      const name = [...h1.querySelectorAll("*")].find((e) => { const b = e.getBoundingClientRect(); return b.width <= 1 && b.height <= 1 && e.textContent.trim(); });
      if (name) { logo = name.textContent.trim().slice(0, 30); break; }
    }
  }
  if (!logo) {
    for (const a of document.querySelectorAll("header a[href],nav a[href],[role=banner] a[href]")) {
      const raw = a.getAttribute("href") || "";
      let home = /^\/([a-z]{2}(-[a-z]{2})?\/?)?$/i.test(raw); // "/" or "/en/" (works on about:blank fixtures too)
      try { const u = new URL(raw, location.href); home = home || (u.origin === location.origin && /^\/([a-z]{2}(-[a-z]{2})?\/?)?$/i.test(u.pathname)); } catch (e) { /* not a URL */ }
      if (home && visible(a) && onFirst(a.getBoundingClientRect()) && (a.querySelector("img,svg") || (a.innerText || "").trim().length >= 2)) { logo = (a.innerText || "home link").trim().slice(0, 30); break; }
    }
  }
  const icon = !!document.querySelector('link[rel~="icon" i],link[rel="apple-touch-icon" i],link[rel="apple-touch-icon-precomposed" i]');
  const colours = [];
  for (const el of document.body.querySelectorAll("*")) {
    const r = el.getBoundingClientRect();
    if (!onFirst(r) || !visible(el)) continue;
    const cs = getComputedStyle(el);
    const area = Math.max(0, Math.min(H, r.bottom) - Math.max(0, r.top)) * Math.max(0, Math.min(W, r.right) - Math.max(0, r.left));
    if (cs.backgroundColor) colours.push({ hex: cs.backgroundColor, area });
    const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.nodeValue.trim());
    if (own) colours.push({ hex: cs.color, area: area * 0.15 }); // text ink covers a fraction of its box
    if (el.tagName === "path" || el.tagName === "circle" || el.tagName === "rect") colours.push({ hex: cs.fill, area: area * 0.5 });
  }
  return {
    brand: { logo, icon, themeColor: (document.querySelector('meta[name="theme-color"]') || {}).content || null, colours },
    viewport: { w: W, h: H },
    pageEnd: Math.ceil(pageEnd),
    boxes, floats, contentRects, overDeco: overDeco.map(({ _t, ...c }) => c), borders, targets, actions, fonts, edges: [...new Set(edges)].sort((a, b) => a - b),
    overflow390: Math.max(0, document.documentElement.scrollWidth - W),
    cls: typeof window.__uxCls === "number" ? window.__uxCls : null,
  };
}
