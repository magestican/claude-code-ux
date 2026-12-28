// ux-audit --interact: the native-feel checks a still screenshot cannot make (knowledge/NATIVE.md).
// N01 press feedback: touch each tap target on the first screen (CDP touchStart, then touchCancel so nothing is
//     clicked or navigated) and look for a visible change within 100 ms: its background, transform, opacity, shadow,
//     filter or outline, its ::before/::after, or a new child (a ripple wave).
// N02 durations: every declared transition/animation over 500 ms (a spring easing, linear() of >= 20 stops, may run
//     750 ms: Spring(0.5 s) settles in 735; an element inside [data-celebrate] is exempt; endless spinners ignored).
// N07 reduced motion: the same scan with prefers-reduced-motion: reduce; anything still moving over 150 ms fails.

const TARGETS = `(() => {
  const H = innerHeight, W = innerWidth;
  const sel = 'button, a[href], [role=button], [role=tab], summary, input[type=checkbox], input[type=radio], label[for]';
  const out = [];
  for (const el of document.querySelectorAll(sel)) {
    if (el.closest('[aria-hidden=true],[inert]') || el.disabled) continue;
    if (el.checkVisibility && !el.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 8 || r.height < 8 || r.bottom <= 0 || r.top >= H || r.right <= 0 || r.left >= W) continue;
    const x = Math.min(Math.max(r.left + r.width / 2, 1), W - 1), y = Math.min(Math.max(r.top + r.height / 2, 1), H - 1);
    const hit = document.elementFromPoint(x, y);
    if (!hit || !(hit === el || el.contains(hit))) continue; // covered: not what a finger reaches
    el.setAttribute('data-ux-probe', String(out.length));
    out.push({ i: out.length, x, y, label: (el.getAttribute('aria-label') || el.textContent || el.tagName).trim().replace(/\\s+/g, ' ').slice(0, 40) });
  }
  return out;
})()`;

const FIND = `(document.querySelector('[data-ux-probe="' + i + '"]') || (document.elementFromPoint(x, y) || document.body).closest('button, a[href], [role=button], [role=tab], summary, input[type=checkbox], input[type=radio], label[for]'))`;

const LOOK = `((i, x, y) => {
  const el = ${FIND};
  if (!el) return null;
  const pick = (cs) => [cs.backgroundColor, cs.backgroundImage, cs.transform, cs.opacity, cs.boxShadow, cs.filter,
    cs.outlineStyle + cs.outlineColor, cs.color, cs.borderColor, cs.scale].join('|');
  const parts = [pick(getComputedStyle(el)), pick(getComputedStyle(el, '::before')), pick(getComputedStyle(el, '::after'))];
  return parts.join('#') + '#' + el.querySelectorAll('*').length; // what shows, not class names
})`;

// CDP touch never sets :active in headless Chromium (measured: touchStart -> no :active within 600 ms;
// a mouse press -> 30 ms), so a CSS :active rule that matches the target is read from the stylesheets instead.
// Cross-origin sheets cannot be read and do not count (the probe then reports no feedback).
const ACTIVE_RULE = `((i, x, y) => {
  const el = ${FIND};
  if (!el) return false;
  const split = (sel) => {
    const out = [''];
    let deep = 0;
    for (const c of sel) {
      if (c === '(' || c === '[') deep++;
      if (c === ')' || c === ']') deep--;
      if (c === ',' && !deep) out.push('');
      else out[out.length - 1] += c;
    }
    return out;
  };
  const walk = (rules) => {
    for (const r of rules) {
      if (r.cssRules && !r.selectorText) { if (walk(r.cssRules)) return true; continue; }
      const sel = r.selectorText;
      if (!sel || !sel.includes(':active')) continue;
      for (const one of split(sel)) {
        if (!one.includes(':active')) continue;
        const bare = one.replace(/:active(?![-\\w])/g, ':not(#ux-none)').trim(); // true for every element, wherever it stands
        try { if (el.matches(bare) || el.matches(bare + ' *')) return true; } catch {}
      }
    }
    return false;
  };
  for (const s of document.styleSheets) { try { if (walk(s.cssRules)) return true; } catch {} }
  return false;
})`;

const DURATIONS = `(() => {
  const ms = (v) => Math.max(0, ...String(v).split(',').map((s) => s.trim().endsWith('ms') ? parseFloat(s) : parseFloat(s) * 1000).filter((n) => Number.isFinite(n)));
  const out = [];
  for (const el of document.querySelectorAll('body *')) {
    if (el.closest('[data-celebrate]')) continue;
    const name = el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (typeof el.className === 'string' && el.className ? '.' + el.className.trim().split(/\\s+/).slice(0, 2).join('.') : '');
    for (const pseudo of [null, '::before', '::after']) {
      const cs = getComputedStyle(el, pseudo);
      if (pseudo && (cs.content === 'none' || cs.content === 'normal')) continue;
      const t = cs.transitionProperty === 'none' ? 0 : ms(cs.transitionDuration);
      const endless = cs.animationIterationCount.split(',').some((s) => s.trim() === 'infinite');
      const a = cs.animationName === 'none' || endless ? 0 : ms(cs.animationDuration);
      const worst = Math.max(t, a);
      // a spring (kit/native/spring.mjs) is a linear() easing of many stops; it runs until it settles
      const spring = /linear\\(([^,]*,){19,}/.test(cs.transitionTimingFunction + ' ' + cs.animationTimingFunction);
      if (worst > 0) out.push({ ms: worst, what: name + (pseudo || ''), endless, spring });
    }
  }
  for (const an of document.getAnimations()) {
    const t = an.effect && an.effect.getTiming();
    const target = an.effect && an.effect.target;
    if (!t || t.iterations === Infinity || (target && target.closest && target.closest('[data-celebrate]'))) continue;
    if (typeof t.duration === 'number' && t.duration > 0) out.push({ ms: t.duration, what: 'script animation', endless: false });
  }
  return out;
})()`;

// The page times its own answer: Node's clock across CDP round trips counted harness lag on a loaded
// machine as the page's (3 s "no feedback" on a button that changes at once). ARM waits for the press to reach the
// page (pointerdown or touchstart, capture phase), then looks every few ms on performance.now() for a visible change,
// for `watch` ms of PAGE time. window.__uxPress holds { t0, at, done }; at = ms from press to change, or null.
const ARM = `((i, x, y, watch) => {
  const look = ${LOOK};
  const before = look(i, x, y);
  const st = { t0: null, at: null, done: false };
  const tick = () => {
    if (st.done) return;
    if (look(i, x, y) !== before) { st.at = Math.round(performance.now() - st.t0); st.done = true; return; }
    if (performance.now() - st.t0 > watch) { st.done = true; return; }
    setTimeout(tick, 4);
  };
  const start = () => {
    if (st.t0 != null) return;
    st.t0 = performance.now();
    removeEventListener('pointerdown', start, true);
    removeEventListener('touchstart', start, true);
    setTimeout(tick, 0); // after the page's own handlers for this event
  };
  addEventListener('pointerdown', start, true);
  addEventListener('touchstart', start, { capture: true, passive: true });
  st.disarm = () => { removeEventListener('pointerdown', start, true); removeEventListener('touchstart', start, true); st.done = true; };
  window.__uxPress = st;
  return true;
})`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * N01: press feedback on up to `max` first-screen tap targets. A target that did not answer within `withinMs` is pressed
 * again, up to `tries` times: on a loaded machine one press can be late by a frame or two, a page that is
 * late or silent is so every time. Each press is watched for WATCH_MS, so a late answer is over before the next press
 * and is never taken for that press's own.
 */
const WATCH_MS = 600;
export async function probePress(page, { max = 12, withinMs = 100, tries = 3 } = {}) {
	const targets = (await page.evaluate(TARGETS)).slice(0, max);
	const cdp = await page.context().newCDPSession(page);
	const results = [];
	for (const t of targets) {
		let changedAt = await pressOnce(page, cdp, t, withinMs);
		let via = changedAt == null ? null : 'pointer';
		if (changedAt == null && (await page.evaluate(`${ACTIVE_RULE}(${t.i}, ${t.x}, ${t.y})`))) {
			changedAt = 0;
			via = 'css-active';
		}
		for (let n = 1; changedAt == null && n < tries; n++) {
			await sleep(250); // the last press fades first
			changedAt = await pressOnce(page, cdp, t, withinMs);
			if (changedAt != null) via = 'pointer';
		}
		if (via === 'pointer') await sleep(250); // let the state layer fade before the next target
		results.push({ label: t.label, feedbackMs: changedAt, via });
	}
	await cdp.detach();
	return results;
}

/** One press at the target: ms of page time to the first visible change, or null when none came within `withinMs`. */
async function pressOnce(page, cdp, t, withinMs) {
	await page.evaluate(`${ARM}(${t.i}, ${t.x}, ${t.y}, ${Math.max(WATCH_MS, withinMs)})`);
	await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: t.x, y: t.y, id: 1 }] });
	// Node only waits for the page's verdict (generously: a loaded machine is slow, the page's clock is the judge)
	let st = null;
	for (const w0 = Date.now(); Date.now() - w0 < 5000; await sleep(10)) {
		st = await page.evaluate('window.__uxPress && { t0: window.__uxPress.t0, at: window.__uxPress.at, done: window.__uxPress.done }');
		if (st && st.done) break;
	}
	await page.evaluate('window.__uxPress && window.__uxPress.disarm()');
	await cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
	return st && st.done && st.at != null && st.at <= withinMs ? st.at : null;
}

/** N02 / N07: declared motion longer than the budget. */
export async function motionDurations(page) {
	return page.evaluate(DURATIONS);
}

/** Pure verdict for the three checks. Returns { pass, findings: [{ code, level, msg }] }. */
export function scoreNative({ press = [], motion = [], reduced = [] }, B = { pressMs: 100, maxMs: 500, springMs: 750, reducedMs: 150 }) {
	const findings = [];
	const silent = press.filter((p) => p.feedbackMs == null || p.feedbackMs > B.pressMs);
	if (silent.length)
		findings.push({
			code: 'N01',
			level: 'FAIL',
			msg: `${silent.length} of ${press.length} tap targets show no press feedback within ${B.pressMs} ms: ${silent.map((p) => `"${p.label}"`).slice(0, 6).join(', ')}`
		});
	const long = dedupe(motion.filter((m) => !m.endless && m.ms > (m.spring ? B.springMs : B.maxMs)));
	if (long.length)
		findings.push({ code: 'N02', level: 'FAIL', msg: `motion over ${B.maxMs} ms (a spring: ${B.springMs} ms; longer only for celebrations, in [data-celebrate]): ${fmt(long)}` });
	const still = dedupe(reduced.filter((m) => m.ms > B.reducedMs));
	if (still.length)
		findings.push({ code: 'N07', level: 'FAIL', msg: `with reduced motion on, still moving over ${B.reducedMs} ms: ${fmt(still)}` });
	return { pass: !findings.some((f) => f.level === 'FAIL'), findings, probed: press.length };
}

function dedupe(list) {
	const seen = new Map();
	for (const m of list) if (!seen.has(m.what) || seen.get(m.what).ms < m.ms) seen.set(m.what, m);
	return [...seen.values()].sort((a, b) => b.ms - a.ms);
}
const fmt = (list) => list.slice(0, 5).map((m) => `${m.what} ${Math.round(m.ms)} ms`).join(', ');
