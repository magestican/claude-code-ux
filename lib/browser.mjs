// Opening a page with a deadline. Playwright's newPage() has none: on an overloaded machine Chrome can fail to start the
// renderer, and the call then waits for ever.

const LATE = Symbol("late");

/** Playwright's own Chromium when it is installed, else the machine's Chrome, else Edge. Any other failure is thrown as it is. */
export async function launch(chromium) {
  const tried = [];
  for (const options of [{}, { channel: "chrome" }, { channel: "msedge" }]) {
    try {
      return await chromium.launch(options);
    } catch (e) {
      if (!/Executable doesn't exist|is not found at/.test(e?.message)) throw e;
      tried.push(options.channel || "chromium");
    }
  }
  throw new Error(`no browser found (tried ${tried.join(", ")}): install Chrome, or run: npx playwright-core install chromium`);
}

/** ctx.newPage(), asked again when it does not answer in `ms`; throws after `tries`. A page that comes late is closed. */
export async function openPage(ctx, { ms = 45000, tries = 3 } = {}) {
  for (let n = 1; n <= tries; n++) {
    const asked = ctx.newPage();
    let timer;
    const first = await Promise.race([asked, new Promise((r) => { timer = setTimeout(r, ms, LATE); })]).finally(() => clearTimeout(timer));
    if (first !== LATE) return first;
    asked.then((p) => p.close()).catch(() => {});
  }
  throw new Error(`the browser did not open a page in ${tries} tries of ${ms} ms: Chrome started no renderer (machine overloaded?)`);
}

/** Closes a browser, context or page; false when it did not answer in `ms`. Playwright's close() has no deadline either:
 *  On an overloaded machine it can wait for minutes.
 *  Going on is safe: when the process ends, Playwright kills the Chrome it started. */
export async function shut(it, { ms = 20000 } = {}) {
  if (!it) return true;
  let timer;
  const late = new Promise((r) => { timer = setTimeout(r, ms, false); });
  return Promise.race([it.close().then(() => true), late]).finally(() => clearTimeout(timer));
}

/** page.screenshot(), asked again when Chrome says it could not take the picture; throws Chrome's reason after `tries`.
 *  Under heavy load Chrome says "Unable to capture screenshot" about pages that are fine. Only that refusal is asked again: any other error is real. */
export async function shoot(page, options, { tries = 4, wait = 500 } = {}) {
  for (let n = 1; ; n++) {
    try {
      return await page.screenshot(options);
    } catch (e) {
      if (n >= tries || !/Unable to capture screenshot/.test(e?.message)) throw e;
      await new Promise((r) => setTimeout(r, wait * n));
    }
  }
}
