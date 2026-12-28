// ux-audit --set, UX-16: scores each screen of one product for five brand devices. A screen 2 or more below the best fails.
// Runs inside the page (Playwright evaluate). Self-contained: no closures over module scope.
export function levelCollect() {
  const W = innerWidth, H = innerHeight;
  const onFirst = (r) => r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < H && r.right > 0 && r.left < W;
  const els = [...document.body.querySelectorAll("*")].filter((el) => {
    const cs = getComputedStyle(el);
    return cs.display !== "none" && cs.visibility !== "hidden" && cs.opacity !== "0" && onFirst(el.getBoundingClientRect());
  });
  const rgb = (s) => { const m = /rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?/.exec(s || ""); return m && (m[4] == null || +m[4] > 0.5) ? [+m[1], +m[2], +m[3]] : null; };
  const sat = (c) => { if (!c) return 0; const mx = Math.max(...c) / 255, mn = Math.min(...c) / 255; const l = (mx + mn) / 2; return mx === mn ? 0 : (mx - mn) / (1 - Math.abs(2 * l - 1)); };
  const vivid = (c) => !!c && sat(c) >= 0.45 && Math.max(...c) >= 90;
  const DEFAULTS = /^(system-ui|-apple-system|blinkmacsystemfont|ui-sans-serif|sans-serif|serif|monospace|arial|helvetica|helvetica neue|segoe ui|roboto|inter|times|times new roman)$/i;
  const first = (ff) => String(ff || "").split(",")[0].trim().replace(/^["']|["']$/g, "");
  // 1 display
  let bigPx = 0, bigFam = "";
  for (const el of els) {
    if (![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
    const px = parseFloat(getComputedStyle(el).fontSize);
    if (px > bigPx) { bigPx = px; bigFam = first(getComputedStyle(el).fontFamily); }
  }
  const famLoaded = [...document.fonts].some((f) => f.status === "loaded" && first(f.family) === bigFam);
  const display = bigPx / W >= 0.07 && !DEFAULTS.test(bigFam) && famLoaded;
  // 2 primary, 3 surfaces, 4 accent, 5 art
  let primary = false, surfaces = 0, accentArea = 0;
  const depth = new Set();
  let art = false;
  for (const el of els) {
    const cs = getComputedStyle(el), r = el.getBoundingClientRect(), area = r.width * r.height, share = area / (W * H);
    const grad = /gradient\(/.test(cs.backgroundImage);
    const bg = rgb(cs.backgroundColor);
    const act = el.matches("a,button,[role=button],input[type=submit]");
    const fill = vivid(bg) || (grad && [...cs.backgroundImage.matchAll(/rgba?\([^)]*\)/g)].some((m) => vivid(rgb(m[0]))));
    if (act && r.width >= 120 && r.height >= 40 && fill) primary = true;
    if (share >= 0.03 && !fill && (grad || (cs.boxShadow && cs.boxShadow !== "none"))) surfaces++;
    if (vivid(bg)) accentArea += area;
    if (vivid(rgb(cs.borderTopColor)) && parseFloat(cs.borderTopWidth) >= 1) accentArea += r.width * 2;
    if ([...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && vivid(rgb(cs.color))) accentArea += area * 0.5;
    if ((el.tagName === "IMG" || el.tagName === "PICTURE" || el.tagName === "VIDEO") && share >= 0.05) art = true;
    if ((el.tagName === "svg" || el.tagName === "CANVAS") && share >= 0.05) art = true;
    if (/url\(/.test(cs.backgroundImage) && share >= 0.05) art = true;
    if (cs.mixBlendMode !== "normal") depth.add("blend");
    if (cs.clipPath !== "none") depth.add("clip");
    if ((cs.maskImage && cs.maskImage !== "none") || (cs.webkitMaskImage && cs.webkitMaskImage !== "none")) depth.add("mask");
    if (cs.filter !== "none") depth.add("filter");
    if (parseFloat(cs.webkitTextStrokeWidth) > 0) depth.add("stroke");
    if (cs.transform !== "none" && !/^matrix\(1, 0, 0, 1,/.test(cs.transform)) depth.add("transform");
    if ((cs.position === "absolute" || cs.position === "fixed") && share >= 0.02 && !el.closest("header[role=banner],nav,dialog") && el.tagName !== "NAV") depth.add("overlap");
  }
  if (depth.size >= 2) art = true;
  return {
    display: { px: Math.round(bigPx), family: bigFam, ok: display },
    primary,
    surfaces,
    accentShare: +(accentArea / (W * H)).toFixed(4),
    art: { ok: art, depth: [...depth].sort() },
  };
}
// end levelCollect

export const LEVEL = { accentMin: 0.01, failGap: 2, warnGap: 1 };

export function devices(s) {
  return {
    display: !!s.display.ok,
    primary: !!s.primary,
    surfaces: s.surfaces >= 1,
    accent: s.accentShare >= LEVEL.accentMin,
    art: !!s.art.ok,
  };
}

const SAY = {
  display: "no display headline (own display type at >= 27 px)",
  primary: "no filled primary action",
  surfaces: "flat surfaces (no dressed card or panel)",
  accent: "brand accent not visible",
  art: "no brand moment (picture, svg/canvas or layered depth)",
};

/** screens: [{ name, sig }]. Returns per-screen level and UX-16 findings against the best screen of the set. */
export function scoreSet(screens) {
  const rows = screens.map(({ name, sig }) => {
    const have = devices(sig);
    return { name, have, level: Object.values(have).filter(Boolean).length };
  });
  if (!rows.length) return { pass: true, best: null, rows, findings: [] };
  const best = rows.reduce((a, b) => (b.level > a.level ? b : a));
  const findings = [];
  for (const r of rows) {
    const gap = best.level - r.level;
    if (gap < LEVEL.warnGap) continue;
    const lacks = Object.keys(r.have).filter((k) => !r.have[k] && best.have[k]).map((k) => SAY[k]);
    findings.push({
      id: "UX-16",
      level: gap >= LEVEL.failGap ? "fail" : "warn",
      screen: r.name,
      what: `${r.name}: level ${r.level} of 5 against ${best.name} at ${best.level}: ${lacks.join("; ") || "fewer brand devices"}`,
      rule: "one level of design across the whole product; a plain screen beside a rich one is a UX fault",
    });
  }
  return { pass: !findings.some((f) => f.level === "fail"), best: best.name, rows, findings };
}
