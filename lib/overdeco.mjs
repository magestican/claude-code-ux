// UX-12: a box overlap is not paint. Compares the pixels under a line of text with and without the decoration behind it.
import { shoot } from "./browser.mjs";

export const MIN_CONTRAST = 3;
export const MIN_SHARE = 0.03;

const HIDE_TEXT = "*,*::before,*::after{color:transparent!important;text-shadow:none!important;-webkit-text-stroke:0!important;caret-color:transparent!important}";

// In-page: decode two PNGs (base64) and return the share of pixels that are low contrast with `color` in the first
// (decoration shown) but not in the second (decoration hidden).
function compare([a, b, color, minC]) {
  const lum = (r, g, bl) => {
    const f = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(bl);
  };
  const m = String(color).match(/[\d.]+/g) || ["0", "0", "0"];
  const lt = lum(+m[0], +m[1], +m[2]);
  const con = (l) => (Math.max(l, lt) + 0.05) / (Math.min(l, lt) + 0.05);
  const load = (b64) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = "data:image/png;base64," + b64; });
  return Promise.all([load(a), load(b)]).then(([ia, ib]) => {
    const px = (img) => {
      const c = document.createElement("canvas");
      c.width = img.width; c.height = img.height;
      const x = c.getContext("2d");
      x.drawImage(img, 0, 0);
      return x.getImageData(0, 0, img.width, img.height).data;
    };
    const da = px(ia), db = px(ib);
    let low = 0;
    const n = da.length / 4;
    for (let i = 0; i < da.length; i += 4) {
      const ca = con(lum(da[i], da[i + 1], da[i + 2]));
      const cb = con(lum(db[i], db[i + 1], db[i + 2]));
      if (ca < minC && cb >= minC) low++;
    }
    return n ? low / n : 0;
  });
}

export async function confirmOverDeco(page, candidates, opts = {}) {
  const minC = opts.minContrast ?? MIN_CONTRAST, minShare = opts.minShare ?? MIN_SHARE;
  if (!candidates || !candidates.length) return [];
  const vp = page.viewportSize();
  const style = await page.addStyleTag({ content: HIDE_TEXT });
  const out = [];
  try {
    for (const c of candidates) {
      const x = Math.max(0, Math.floor(c.line.x)), y = Math.max(0, Math.floor(c.line.y));
      const clip = { x, y, width: Math.max(1, Math.min(vp.width - x, Math.ceil(c.line.w))), height: Math.max(1, Math.min(vp.height - y, Math.ceil(c.line.h))) };
      const shot = async () => (await shoot(page, { clip, scale: "css", animations: "disabled" })).toString("base64");
      const withDeco = await shot();
      // every decoration crossing the line goes at once: stacked layers (hills under a fence) would hide each other
      const sel = (c.sels || [c.sel]).join(",");
      await page.evaluate((s) => document.querySelectorAll(s).forEach((e) => { e.dataset.uxVis = e.style.visibility; e.style.visibility = "hidden"; }), sel);
      const without = await shot();
      await page.evaluate((s) => document.querySelectorAll(s).forEach((e) => { e.style.visibility = e.dataset.uxVis || ""; }), sel);
      const share = await page.evaluate(compare, [withDeco, without, c.color, minC]);
      if (share > minShare) out.push({ deco: (c.decos || [c.deco]).join("+"), text: c.text, px: c.px, share: Math.round(share * 100) / 100 });
    }
  } finally {
    await style.evaluate((n) => n.remove());
  }
  return out;
}
