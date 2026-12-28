// ux-audit --flows. UX-20: nothing scrolls behind an open popup. UX-21: the page's Back and the browser's Back land on the
// page you came from. UX-22 (with --core-url): taps from the page to the core action, and what competes with it.
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Tap targets in document order, tagged data-ux-flow=<i>. Bars (nav, tab lists, banner) are marked, not dropped.
const TARGETS = `(() => {
  const H = innerHeight, W = innerWidth;
  const sel = 'a[href], button, [role=button], summary';
  const alpha = (c) => { const m = String(c).match(/rgba?\\(([^)]+)\\)/); if (!m) return 0; const p = m[1].split(/[ ,\\/]+/).filter(Boolean); return p.length > 3 ? parseFloat(p[3]) : 1; };
  const out = [];
  for (const el of document.querySelectorAll(sel)) {
    if (el.closest('[aria-hidden=true],[inert]') || el.disabled) continue;
    if (el.parentElement && el.parentElement.closest(sel)) continue; // the outer target is the one a finger hits
    if (el.checkVisibility && !el.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 8 || r.height < 8) continue;
    const cs = getComputedStyle(el);
    const filled = alpha(cs.backgroundColor) > 0.1 || cs.backgroundImage !== 'none' || cs.boxShadow !== 'none' ||
      ['Top', 'Right', 'Bottom', 'Left'].some((s) => parseFloat(cs['border' + s + 'Width']) > 0 && alpha(cs['border' + s + 'Color']) > 0.1);
    const a = el.closest('a[href]');
    const href = a ? a.href : null;
    el.setAttribute('data-ux-flow', String(out.length));
    out.push({
      i: out.length, tag: el.tagName.toLowerCase(), href,
      external: !!href && new URL(href, location.href).origin !== location.origin,
      hashOnly: !!a && /^#/.test(a.getAttribute('href') || ''),
      newTab: !!a && (a.target === '_blank' || a.hasAttribute('download')),
      inBar: !!el.closest('nav, [role=navigation], [role=tablist], header, [role=banner], footer'),
      inDialog: !!el.closest('dialog, [role=dialog], [role=alertdialog], [aria-modal=true]'),
      popup: el.getAttribute('aria-haspopup') === 'dialog' || el.getAttribute('aria-haspopup') === 'true' || !!el.getAttribute('aria-controls'),
      onFirst: r.bottom > 0 && r.top < H && r.right > 0 && r.left < W,
      box: { x: Math.round(r.left), y: Math.round(r.top + scrollY), w: Math.round(r.width), h: Math.round(r.height) },
      filled,
      label: (el.getAttribute('aria-label') || el.textContent || el.tagName).trim().replace(/\\s+/g, ' ').slice(0, 40),
    });
  }
  return out;
})()`;

// The open dialog/sheet panel, if any: [role=dialog], dialog[open], [aria-modal=true], visible and on screen.
const DIALOG = `(() => {
  for (const el of document.querySelectorAll('dialog[open], [role=dialog], [role=alertdialog], [aria-modal=true]')) {
    if (el.closest('[aria-hidden=true]')) continue;
    if (el.checkVisibility && !el.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 40 || r.height < 40 || r.bottom <= 0 || r.top >= innerHeight) continue;
    return { x: r.left, y: r.top, w: r.width, h: r.height };
  }
  return null;
})()`;

// A page element outside any dialog whose screen position shows whether the page behind moved. Tagged data-ux-ref.
const REF = `(() => {
  const inDlg = (el) => el.closest('dialog, [role=dialog], [role=alertdialog], [aria-modal=true]');
  const pinned = (el) => { for (let e = el; e && e !== document.body; e = e.parentElement) { const p = getComputedStyle(e).position; if (p === 'fixed' || p === 'sticky') return true; } return false; };
  for (const el of document.querySelectorAll('main *, body > *, body > * > *, h1, h2, p, img, section')) {
    if (inDlg(el) || pinned(el) || el.querySelector('dialog, [role=dialog], [aria-modal=true]')) continue;
    const r = el.getBoundingClientRect();
    if (r.height >= 16 && r.width >= 40 && r.bottom > 0 && r.top < innerHeight) { el.setAttribute('data-ux-ref', ''); return true; }
  }
  return false;
})()`;
const REF_TOP = `(() => { const el = document.querySelector('[data-ux-ref]'); return el ? el.getBoundingClientRect().top : null; })()`;
const SCROLLABLE = `document.documentElement.scrollHeight - innerHeight`;

// The page's own Back control: in the top quarter of the screen (or a header), labelled back or a left chevron.
const BACK = `(() => {
  const H = innerHeight;
  const modal = ${DIALOG};
  for (const el of document.querySelectorAll('a[href], button, [role=button]')) {
    if (el.closest('[aria-hidden=true],[inert]')) continue;
    if (el.checkVisibility && !el.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 8 || r.height < 8 || r.bottom < 0 || r.top > H * 0.25) continue;
    const t = (el.getAttribute('aria-label') || el.getAttribute('title') || el.textContent || '').trim();
    if (/back to top/i.test(t)) continue;
    // under an open dialog's scrim no finger reaches it
    const hit = modal && document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    if (modal && !(hit && (el.contains(hit) || hit.contains(el)))) continue;
    if (/\\bback\\b|\\bvolver\\b|\\batr[aá]s\\b|\\bzur[uü]ck\\b|^[‹←❮<]/i.test(t) || /(^|[-_ ])back([-_ ]|$)/i.test(String(el.className))) {
      el.setAttribute('data-ux-back', '');
      return t.replace(/\\s+/g, ' ').slice(0, 30) || 'back';
    }
  }
  return null;
})()`;

/** Same page for Back purposes: origin + path (trailing slash ignored) + query; the hash is ignored. */
export function samePage(a, b) {
	if (!a || !b) return false;
	const n = (u) => { const x = new URL(u); return x.origin + (x.pathname.replace(/\/+$/, '') || '/') + x.search; };
	return n(a) === n(b);
}

async function goto(page, url) {
	await page.goto(url, { waitUntil: 'load', timeout: 45000 });
	await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
	await sleep(250);
}

/** Wait for the URL to leave `from`; returns the new URL or null. */
async function urlChange(page, from, ms = 3000) {
	for (const t0 = Date.now(); Date.now() - t0 < ms; await sleep(50)) {
		if (page.url() !== from) {
			await page.waitForLoadState('load', { timeout: 8000 }).catch(() => {});
			await sleep(400);
			return page.url();
		}
	}
	return null;
}

async function tapTarget(page, i) {
	const loc = page.locator(`[data-ux-flow="${i}"]`);
	await loc.scrollIntoViewIfNeeded({ timeout: 2000 }).catch(() => {});
	await loc.click({ timeout: 3000 });
}

async function touchDrag(cdp, x, y, dy) {
	const at = (yy) => [{ x, y: yy, id: 7 }];
	await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(y) });
	for (let k = 1; k <= 8; k++) {
		await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(y + (dy * k) / 8) });
		await sleep(16);
	}
	await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
	await sleep(250);
}

// ---------------------------------------------------------------- UX-20

/** Opens each popup a button on `url` opens and tries to scroll the page behind it. */
export async function probeScrollLock(fresh, url, { max = 8 } = {}) {
	const out = [];
	const { page, close } = await fresh();
	try {
		await goto(page, url);
		if ((await page.evaluate(SCROLLABLE)) < 60) return { url, testable: false, popups: out };
		const all = await page.evaluate(TARGETS);
		var cands = all.filter((t) => !t.href && !t.inDialog).sort((a, b) => b.popup - a.popup).slice(0, max);
	} finally {
		await close();
	}
	for (const c of cands) {
		const { page, close } = await fresh();
		try {
			await goto(page, url);
			await page.evaluate(TARGETS);
			if (await page.evaluate(DIALOG)) continue; // something already open: not this button's popup
			const from = page.url();
			await tapTarget(page, c.i).catch(() => {});
			await sleep(600);
			// a popup may add its own history entry (?sheet=help, #menu): only a new path is a new page
			if (new URL(page.url()).pathname !== new URL(from).pathname) continue;
			const dlg = await page.evaluate(DIALOG);
			if (!dlg || !(await page.evaluate(REF))) continue;
			const top0 = await page.evaluate(REF_TOP);
			const cdp = await page.context().newCDPSession(page);
			const H = page.viewportSize().height, W = page.viewportSize().width;
			const moves = [];
			// the backdrop: above the panel when there is room, else beside it, else the panel's edge
			const bx = W / 2, by = dlg.y > 120 ? dlg.y / 2 : Math.min(H - 40, dlg.y + dlg.h + 40);
			const tries = [
				['drag on the backdrop', () => touchDrag(cdp, bx, Math.max(by, 260), -220)],
				['drag down on the backdrop', () => touchDrag(cdp, bx, Math.min(by, H - 260), 220)],
				['drag on the sheet past its end', () => touchDrag(cdp, dlg.x + dlg.w / 2, Math.min(dlg.y + dlg.h - 20, H - 20), -Math.min(300, H / 2))],
				['wheel over the backdrop', async () => { await page.mouse.move(bx, by); await page.mouse.wheel(0, 400); await sleep(350); }],
			];
			for (const [how, go] of tries) {
				await go().catch(() => {});
				const top = await page.evaluate(REF_TOP);
				if (top != null && Math.abs(top - top0) > 2) moves.push({ how, px: Math.round(top - top0) });
				if (!(await page.evaluate(DIALOG))) break; // the gesture closed it: stop, the page is free again
			}
			await cdp.detach().catch(() => {});
			out.push({ opener: c.label, moves });
		} finally {
			await close();
		}
	}
	return { url, testable: true, popups: out };
}

export function scoreScrollLock(r) {
	const moved = r.popups.filter((p) => p.moves.length);
	if (!moved.length) return [];
	return [{
		id: 'UX-20', level: 'fail', rule: 'nothing scrolls behind a popup',
		what: `the page scrolls behind ${moved.length} popup(s): ${moved.slice(0, 4).map((p) => `"${p.opener}" (${p.moves.map((m) => `${m.how} ${m.px}px`).join(', ')})`).join('; ')}`,
	}];
}

// ---------------------------------------------------------------- UX-21

/** Follows in-app links/buttons on `url`; on each page reached, the page's Back and history Back must return. */
export async function probeBack(fresh, url, { max = 6 } = {}) {
	let from, cands;
	{
		const { page, close } = await fresh();
		try {
			await goto(page, url);
			from = page.url();
			const all = await page.evaluate(TARGETS);
			const seen = new Set();
			cands = all.filter((t) => {
				if (t.inBar || t.inDialog || t.external || t.hashOnly || t.newTab) return false;
				const key = t.href || 'btn:' + t.label;
				if (seen.has(key)) return false;
				seen.add(key);
				return true;
			}).sort((a, b) => (b.href ? 1 : 0) - (a.href ? 1 : 0)).slice(0, max);
		} finally {
			await close();
		}
	}
	const trips = [];
	for (const c of cands) {
		const trip = { via: c.label, to: null, own: null, history: null };
		for (const mode of ['own', 'history']) {
			const { page, close } = await fresh();
			try {
				await goto(page, url);
				await page.evaluate(TARGETS);
				const start = page.url();
				await tapTarget(page, c.i).catch(() => {});
				const to = await urlChange(page, start);
				if (!to || new URL(to).origin !== new URL(start).origin || samePage(to, start)) break;
				trip.to = to;
				if (mode === 'own') {
					const label = await page.evaluate(BACK);
					if (!label) continue;
					await page.locator('[data-ux-back]').first().click({ timeout: 3000 }).catch(() => {});
					trip.own = { label, landed: await urlChange(page, to) };
				} else {
					await page.goBack({ waitUntil: 'commit', timeout: 5000 }).catch(() => {});
					await sleep(400);
					// A page that guards leaving (a player: Back opens Pause / Leave?) may add its own history entry
					// and show a dialog on the SAME path; one more Back must then leave to the page it came from.
					if (new URL(page.url()).pathname === new URL(to).pathname && !samePage(page.url(), start) && (await page.evaluate(DIALOG))) {
						await page.goBack({ waitUntil: 'commit', timeout: 5000 }).catch(() => {});
						await sleep(400);
						trip.guarded = true;
					}
					trip.history = { landed: page.url() };
				}
			} finally {
				await close();
			}
		}
		if (trip.to) trips.push(trip);
	}
	return { url: from, trips };
}

export function scoreBack(r) {
	const bad = [];
	for (const t of r.trips) {
		const path = (u) => (!u ? 'nowhere (nothing happened)' : /^(about|chrome-error):/.test(u) ? 'out of the site (' + u + ')' : new URL(u).pathname + new URL(u).search);
		if (t.own && !samePage(t.own.landed, r.url)) bad.push(`"${t.via}" -> ${path(t.to)}, its Back "${t.own.label}" -> ${path(t.own.landed)}`);
		if (t.history && !samePage(t.history.landed, r.url)) bad.push(`"${t.via}" -> ${path(t.to)}, browser Back -> ${path(t.history.landed)}`);
	}
	if (!bad.length) return [];
	return [{
		id: 'UX-21', level: 'fail', rule: 'Back returns to the page you came from',
		what: `Back does not return to ${new URL(r.url).pathname}: ${bad.slice(0, 4).join('; ')}`,
	}];
}

// ---------------------------------------------------------------- UX-22

const weight = (t) => t.box.w * t.box.h * (t.filled ? 1 : 0.4);

/** Taps from `url` to the core action (a URL matching `core`), up to 2 deep; and what competes with it. */
export async function probeTaps(fresh, url, core, { max = 14, deep = 6 } = {}) {
	const hits = (u) => !!u && core.test(new URL(u).pathname + new URL(u).search);
	const tryTargets = async (prefix, list) => {
		for (const t of list) {
			if (t.href && !t.external && !t.newTab) {
				if (hits(t.href)) return { path: [...prefix, t.label], target: t };
				if (!prefix.length) continue; // a link elsewhere is tried at depth 2 only through its page
			}
			const { page, close } = await fresh();
			try {
				await goto(page, url);
				for (const p of prefix) {
					const all = await page.evaluate(TARGETS);
					const q = all.find((x) => x.label === p);
					if (!q) throw new Error('gone');
					const was = page.url();
					await tapTarget(page, q.i);
					await urlChange(page, was, 1500);
				}
				const now = await page.evaluate(TARGETS);
				const same = now.find((x) => x.label === t.label && (x.href || null) === (t.href || null));
				if (!same) continue;
				const was = page.url();
				await tapTarget(page, same.i).catch(() => {});
				const to = (await urlChange(page, was, 2500)) || page.url();
				if (hits(to)) return { path: [...prefix, t.label], target: t };
			} catch {
			} finally {
				await close();
			}
		}
		return null;
	};
	const { page, close } = await fresh();
	let first, start;
	try {
		await goto(page, url);
		start = page.url();
		first = await page.evaluate(TARGETS);
	} finally {
		await close();
	}
	const order = (l) => [...l].filter((t) => !t.external && !t.newTab && !t.hashOnly).sort((a, b) => b.onFirst - a.onFirst || weight(b) - weight(a));
	const firstScreen = first.filter((t) => t.onFirst);
	if (hits(start)) return { url: start, taps: 0, path: [], firstScreen };
	let found = await tryTargets([], order(first).slice(0, max));
	if (found) return { url: start, taps: 1, path: found.path, core: found.target, firstScreen };
	// depth 2: through the heaviest first-screen targets that are not links out of the bar
	for (const t of order(first).filter((x) => !x.inBar).slice(0, deep)) {
		const { page: p2, close: c2 } = await fresh();
		let next = [];
		try {
			await goto(p2, url);
			const all = await p2.evaluate(TARGETS);
			const q = all.find((x) => x.label === t.label);
			if (!q) continue;
			const was = p2.url();
			await tapTarget(p2, q.i).catch(() => {});
			await urlChange(p2, was, 1500);
			next = order(await p2.evaluate(TARGETS)).slice(0, deep);
		} finally {
			await c2();
		}
		found = await tryTargets([t.label], next);
		if (found) return { url: start, taps: 2, path: found.path, firstScreen };
	}
	return { url: start, taps: null, path: [], firstScreen };
}

export function scoreTaps(r, B = { maxTaps: 1, rivals: 3, share: 0.75 }) {
	const f = [];
	const at = new URL(r.url).pathname;
	if (r.taps == null) f.push({ id: 'UX-22', level: 'fail', rule: 'one tap to the core action', what: `no way to the core action within 2 taps from ${at}` });
	else if (r.taps > B.maxTaps) f.push({ id: 'UX-22', level: 'fail', rule: 'one tap to the core action', what: `${r.taps} taps from ${at} to the core action (${r.path.map((p) => `"${p}"`).join(' > ')}); one is the most` });
	else if (r.taps === 1 && r.core && !r.core.onFirst) f.push({ id: 'UX-22', level: 'warn', rule: 'one tap to the core action', what: `the core action "${r.core.label}" is one tap away but below the first screen on ${at}` });
	const primary = r.core && r.core.onFirst ? r.firstScreen.find((t) => t.i === r.core.i) : null;
	if (primary) {
		const inside = (a, b) => a.box.x >= b.box.x && a.box.y >= b.box.y && a.box.x + a.box.w <= b.box.x + b.box.w && a.box.y + a.box.h <= b.box.y + b.box.h;
		const rivals = r.firstScreen.filter((t) => t.i !== primary.i && !t.inBar && !t.inDialog && !(t.href && primary.href && t.href === primary.href) &&
			!inside(t, primary) && !inside(primary, t) && weight(t) >= B.share * weight(primary));
		if (rivals.length >= B.rivals)
			f.push({
				id: 'UX-22', level: 'fail', rule: 'one recommended path; the rest behind More or a peeking strip',
				what: `the core action "${primary.label}" competes with ${rivals.length} equal-weight choices on the first screen of ${at}: ${rivals.slice(0, 5).map((t) => `"${t.label}"`).join(', ')}`,
			});
	}
	return f;
}
