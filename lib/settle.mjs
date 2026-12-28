// Waits until finite animations are over: a page caught mid-move measures wrong.
const RUNNING = `document.getAnimations().filter((a) => a.playState === "running" &&
  Number.isFinite((a.effect && a.effect.getComputedTiming().endTime) || 0)).length`;

export async function settle(page, { quietMs = 600, maxMs = 5000, step = 100 } = {}) {
  const end = Date.now() + maxMs;
  let quietSince = Date.now();
  while (Date.now() < end) {
    const n = await page.evaluate(RUNNING).catch(() => 0);
    if (n > 0) quietSince = Date.now();
    else if (Date.now() - quietSince >= quietMs) return;
    await page.waitForTimeout(step);
  }
}
