// ux-audit --experience, UX-15: counts four art devices on the first screen (motion, own type, type as image, layers).
// It cannot judge taste. Passing is a floor.
// Runs inside the page (Playwright evaluate). Self-contained: no closures over module scope.
export function expCollect() {
  const W = innerWidth, H = innerHeight;
  const onFirst = (r) => r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < H && r.right > 0 && r.left < W;
  const els = [...document.body.querySelectorAll("*")].filter((el) => {
    const cs = getComputedStyle(el);
    return cs.display !== "none" && cs.visibility !== "hidden" && onFirst(el.getBoundingClientRect());
  });
  // 1 motion: running animations on first-screen elements, plus scroll-driven timelines (animation-timeline).
  let running = 0, scrollDriven = 0;
  for (const a of document.getAnimations()) {
    const t = a.effect && a.effect.target;
    if (a.playState !== "running" || !t || !(t instanceof Element) || !onFirst(t.getBoundingClientRect())) continue;
    if (a.timeline && a.timeline !== document.timeline) scrollDriven++; else running++;
  }
  for (const el of els) {
    const tl = getComputedStyle(el).animationTimeline;
    if (tl && tl !== "auto" && tl !== "none") scrollDriven++;
  }
  // 2 own type: the first family of the largest text and of the body.
  const DEFAULTS = /^(system-ui|-apple-system|blinkmacsystemfont|ui-sans-serif|ui-serif|ui-monospace|sans-serif|serif|monospace|cursive|fantasy|arial|helvetica|helvetica neue|segoe ui|roboto|inter|open sans|lato|noto sans|ubuntu|cantarell|times|times new roman|georgia|verdana|tahoma|trebuchet ms|courier new|apple color emoji|segoe ui emoji)$/i;
  const first = (ff) => String(ff || "").split(",")[0].trim().replace(/^["']|["']$/g, "");
  const texts = els.filter((el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()));
  let big = null, bigPx = 0;
  for (const el of texts) {
    const px = parseFloat(getComputedStyle(el).fontSize);
    if (px > bigPx) { bigPx = px; big = el; }
  }
  const fam = first(getComputedStyle(big || document.body).fontFamily);
  const loaded = [...document.fonts].some((f) => f.status === "loaded" && first(f.family) === fam);
  const custom = !DEFAULTS.test(fam) && loaded; // a named family that never loaded renders the fallback
  // 3 type as image
  let outlined = false;
  for (const el of texts) {
    const cs = getComputedStyle(el);
    if (parseFloat(cs.webkitTextStrokeWidth) > 0 || cs.webkitBackgroundClip === "text" || cs.backgroundClip === "text") outlined = true;
  }
  for (const t of document.querySelectorAll("svg text")) if (onFirst(t.getBoundingClientRect()) && t.getBoundingClientRect().height >= 40) outlined = true;
  // 4 layers: distinct depth devices
  const dev = new Set();
  for (const el of els) {
    const cs = getComputedStyle(el), r = el.getBoundingClientRect(), share = (r.width * r.height) / (W * H);
    if (cs.mixBlendMode !== "normal") dev.add("blend");
    if (cs.clipPath !== "none") dev.add("clip");
    if ((cs.maskImage && cs.maskImage !== "none") || (cs.webkitMaskImage && cs.webkitMaskImage !== "none")) dev.add("mask");
    if (cs.filter !== "none" || (cs.backdropFilter && cs.backdropFilter !== "none")) dev.add("filter");
    if (cs.transform !== "none" && !/^matrix\(1, 0, 0, 1,/.test(cs.transform)) dev.add("transform");
    if (cs.perspective !== "none" || cs.transformStyle === "preserve-3d") dev.add("3d");
    if ((cs.position === "absolute" || cs.position === "fixed") && share >= 0.02 && el.tagName !== "HEADER" && el.tagName !== "NAV") dev.add("overlap");
    if ((el.tagName === "svg" || el.tagName === "CANVAS") && share >= 0.1) dev.add(el.tagName === "svg" ? "svg" : "canvas");
    if (/gradient\(/.test(cs.backgroundImage) && share >= 0.1) dev.add("gradient-field");
  }
  return {
    motion: { running, scrollDriven },
    type: { family: fam, custom },
    typeAsImage: { px: Math.round(bigPx), ratio: +(bigPx / W).toFixed(3), outlined },
    layers: { devices: [...dev].sort() },
  };
}
// end expCollect

export const EXP = { typeRatio: 0.15, layersMin: 3, need: 3 };

export function scoreExperience(s, opts = {}) {
  const have = {
    // Under prefers-reduced-motion a page that stops its motion is doing the right thing (N07): not counted missing.
    motion: opts.reducedMotion ? true : s.motion.running + s.motion.scrollDriven > 0,
    type: !!s.type.custom,
    typeAsImage: s.typeAsImage.ratio >= EXP.typeRatio || !!s.typeAsImage.outlined,
    layers: s.layers.devices.length >= EXP.layersMin,
  };
  const missing = Object.keys(have).filter((k) => !have[k]);
  const count = 4 - missing.length;
  const findings = [];
  const say = {
    motion: "nothing moves on the first screen (no signature motion, no scroll-driven timeline)",
    type: `default type "${s.type.family}" (a system or framework stack)`,
    typeAsImage: `largest type ${s.typeAsImage.px}px = ${Math.round(s.typeAsImage.ratio * 100)} % of the width, not outlined or clipped (type as image needs >= ${EXP.typeRatio * 100} %)`,
    layers: `flat: ${s.layers.devices.length} depth devices (${s.layers.devices.join(", ") || "none"}), need >= ${EXP.layersMin}`,
  };
  if (count < EXP.need) {
    findings.push({ id: "UX-15", level: "fail", what: `run of the mill: ${count} of 4 art devices. ${missing.map((m) => say[m]).join("; ")}`, rule: "a brand page is art-directed" });
  } else if (missing.length) {
    findings.push({ id: "UX-15", level: "warn", what: `${count} of 4 art devices; missing: ${missing.map((m) => say[m]).join("; ")}`, rule: "a brand page is art-directed" });
  }
  return { pass: count >= EXP.need, count, missing, have, findings };
}
