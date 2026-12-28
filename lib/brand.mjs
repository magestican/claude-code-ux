// UX-13 (logo, app icon, a brand colour that is not a framework default) and UX-14 (colours off the given palette).
import { openPage, shoot, shut } from "./browser.mjs";

// Accents that ship as a framework's or a template's default: a page whose main colour is one of these has not been
// branded. Sources: Bootstrap 4/5 primary, Tailwind blue-500/600 + indigo-500/600, Vite/Svelte/Next starters,
// Material 2/3 baselines, iOS system blue, plain CSS "blue".
export const DEFAULT_ACCENTS = {
  "#007bff": "Bootstrap 4 primary", "#0d6efd": "Bootstrap 5 primary", "#3b82f6": "Tailwind blue-500",
  "#2563eb": "Tailwind blue-600", "#6366f1": "Tailwind indigo-500", "#4f46e5": "Tailwind indigo-600",
  "#646cff": "Vite starter", "#ff3e00": "Svelte starter", "#0070f3": "Next.js starter", "#1976d2": "Material 2 primary",
  "#6200ee": "Material 2 baseline", "#6750a4": "Material 3 baseline", "#007aff": "iOS system blue",
  "#0000ff": "CSS blue", "#0000ee": "browser link blue", "#551a8b": "browser visited link",
};

export function hex(c) {
  if (!c) return null;
  const s = String(c).trim().toLowerCase();
  let m = s.match(/^#([0-9a-f]{3})$/);
  if (m) return "#" + m[1].split("").map((x) => x + x).join("");
  m = s.match(/^#([0-9a-f]{6})([0-9a-f]{2})?$/);
  if (m) return m[2] === "00" ? null : "#" + m[1];
  m = s.match(/^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/);
  if (!m) return null;
  if (m[4] != null && parseFloat(m[4]) === 0) return null; // transparent
  return "#" + [m[1], m[2], m[3]].map((v) => Math.round(+v).toString(16).padStart(2, "0")).join("");
}

// HSL saturation and lightness of a #rrggbb colour
export function sl(h) {
  const n = parseInt(h.slice(1), 16);
  const r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
  const s = mx === mn ? 0 : (mx - mn) / (1 - Math.abs(2 * l - 1));
  return { s, l };
}

// A colour that can carry a brand: saturated, neither near-black nor near-white.
export const isBrandColour = (h) => { const { s, l } = sl(h); return s >= 0.25 && l >= 0.12 && l <= 0.88; };

function near(a, b, tol = 24) {
  const x = parseInt(a.slice(1), 16), y = parseInt(b.slice(1), 16);
  const d = [16, 8, 0].map((k) => Math.abs(((x >> k) & 255) - ((y >> k) & 255)));
  return Math.max(...d) <= tol;
}

// ---- what a page shows -----------------------------------------------------------------------------------------
// b = { logo: string|null, icon: bool, themeColor, colours: [{ hex, area }], pixelShare? } from lib/collect.js (first phone screen)
// palette = the product's own colours, when ux-audit is given --palette
export function scoreBrand(b, palette = null) {
  const F = [];
  if (!b) return F;
  const add = (id, what, rule) => F.push({ id, level: "fail", what, rule });
  if (!b.logo) add("UX-13", "no logo or wordmark on the first screen (an image, svg or home link in the header)", "every screen says whose it is");
  if (!b.icon) add("UX-13", "no app icon (link rel=icon / apple-touch-icon)", "every product has its icon");
  const brandCols = (b.colours || []).map((c) => ({ ...c, hex: hex(c.hex) })).filter((c) => c.hex && isBrandColour(c.hex));
  const total = brandCols.reduce((a, c) => a + c.area, 0);
  const pixelsColoured = b.pixelShare != null && b.pixelShare >= PIXEL_SHARE_MIN;
  if (!brandCols.length && !pixelsColoured) add("UX-13", `the first screen is greyscale: no brand colour anywhere${b.pixelShare != null ? ` (${(b.pixelShare * 100).toFixed(1)} % coloured pixels)` : ""}`, "brand colour, not black and grey");
  else if (brandCols.length) {
    const byHex = new Map();
    for (const c of brandCols) byHex.set(c.hex, (byHex.get(c.hex) || 0) + c.area);
    const accent = [...byHex].sort((a, c) => c[1] - a[1])[0][0];
    if (DEFAULT_ACCENTS[accent]) add("UX-13", `the main colour ${accent} is the ${DEFAULT_ACCENTS[accent]} default, not a brand`, "brand colour, not a default");
    if (palette && palette.length) {
      const off = [...byHex].filter(([h]) => !palette.some((p) => near(h, p))).sort((a, c) => c[1] - a[1]);
      const offShare = off.reduce((a, [, ar]) => a + ar, 0) / (total || 1);
      if (offShare > 0.2)
        add("UX-14", `${Math.round(offShare * 100)} % of the coloured area is off the brand palette (${off.slice(0, 3).map(([h]) => h).join(", ")})`, "the page uses its own palette");
    }
  }
  return F;
}

export const PIXEL_SHARE_MIN = 0.02;
function sharePx(b64) {
  return new Promise((ok, no) => {
    const i = new Image();
    i.onerror = no;
    i.onload = () => {
      const c = document.createElement("canvas");
      c.width = i.width; c.height = i.height;
      const x = c.getContext("2d");
      x.drawImage(i, 0, 0);
      const d = x.getImageData(0, 0, i.width, i.height).data;
      let n = 0, hit = 0;
      for (let k = 0; k < d.length; k += 16) {
        const r = d[k] / 255, g = d[k + 1] / 255, b = d[k + 2] / 255;
        const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
        const s = mx === mn ? 0 : (mx - mn) / (1 - Math.abs(2 * l - 1));
        n++;
        if (s >= 0.25 && l >= 0.12 && l <= 0.88) hit++;
      }
      ok(n ? hit / n : 0);
    };
    i.src = "data:image/png;base64," + b64;
  });
}
export async function pixelColourShare(page) {
  const b64 = (await shoot(page, { scale: "css" })).toString("base64");
  const blank = await openPage(page.context());
  try {
    return await blank.evaluate(`(${sharePx})(${JSON.stringify(b64)})`);
  } finally {
    await shut(blank);
  }
}
