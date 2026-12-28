
export const RIPPLE = {
	TOUCH_DELAY_MS: 150,
	TOUCH_STATE_MS: 60,
	PRESS_GROW_MS: 450,
	MINIMUM_PRESS_MS: 225,
	INITIAL_ORIGIN_SCALE: 0.2,
	PADDING: 10,
	MOVE_CANCEL_PX: 10,
	STATE_PRESSED: 0.12,
	STATE_HOVER: 0.08,
	EASING: 'cubic-bezier(0.2, 0, 0, 1)'
};

/**
 * The press timeline as plain data, so it can be tested without a browser. Times in ms from pointerdown.
 * `moved` = the pointer moved past MOVE_CANCEL_PX before `upAt` (a scroll). Returns when each part shows and ends.
 */
export function pressTimeline({ pointerType = 'touch', upAt, moved = false, reducedMotion = false }) {
	const delay = pointerType === 'touch' ? RIPPLE.TOUCH_DELAY_MS : 0;
	const touch = pointerType === 'touch';
	if (touch && moved) return { state: null, wave: null };
	const stateAt = touch ? (upAt != null && upAt < RIPPLE.TOUCH_STATE_MS ? upAt : RIPPLE.TOUCH_STATE_MS) : 0;
	const state = { start: stateAt, end: moved ? Math.min(upAt ?? 0, delay) : null };
	if (moved || reducedMotion) return { state, wave: null };
	// A quick tap released before the delay still gets its wave, started at release (Material does the same).
	const waveStart = upAt != null && upAt < delay ? upAt : delay;
	const waveEnd = upAt == null ? null : Math.max(upAt, waveStart + RIPPLE.MINIMUM_PRESS_MS);
	state.end = waveEnd;
	return { state, wave: { start: waveStart, grow: RIPPLE.PRESS_GROW_MS, end: waveEnd } };
}

/** Final wave radius for a surface of w x h (diagonal + PADDING). */
export function waveRadius(w, h) {
	return Math.hypot(w, h) + RIPPLE.PADDING;
}

/** Attach press feedback to an element. Needs the CSS in tokens.css (.mn-press). Returns destroy(). */
export function ripple(node, opts = {}) {
	const reduce = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
	node.classList.add('mn-press');
	let timer = 0;
	let stateTimer = 0;
	let downAt = 0;
	let x0 = 0;
	let y0 = 0;
	let wave = null;

	const clear = () => {
		clearTimeout(timer);
		timer = 0;
	};
	const clearState = () => {
		clearTimeout(stateTimer);
		stateTimer = 0;
	};
	const startWave = (cx, cy) => {
		if (opts.wave === false || reduce()) return;
		const r = node.getBoundingClientRect();
		const size = waveRadius(r.width, r.height) * 2;
		wave = document.createElement('span');
		wave.className = 'mn-wave';
		wave.style.width = wave.style.height = `${size}px`;
		wave.style.left = `${cx - r.left - size / 2}px`;
		wave.style.top = `${cy - r.top - size / 2}px`;
		node.appendChild(wave);
		wave.animate(
			[{ transform: `scale(${RIPPLE.INITIAL_ORIGIN_SCALE})` }, { transform: 'scale(1)' }],
			{ duration: RIPPLE.PRESS_GROW_MS, easing: RIPPLE.EASING, fill: 'forwards' }
		);
	};
	const release = () => {
		clear();
		const held = performance.now() - downAt;
		const w = wave;
		wave = null;
		const fadeIn = Math.max(0, RIPPLE.MINIMUM_PRESS_MS - held);
		setTimeout(() => {
			node.classList.remove('mn-pressed');
			if (w) w.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 150, fill: 'forwards' }).onfinish = () => w.remove();
		}, w ? fadeIn : 0);
	};
	const down = (e) => {
		if (e.button > 0 || node.hasAttribute('disabled')) return;
		downAt = performance.now();
		x0 = e.clientX;
		y0 = e.clientY;
		const touch = e.pointerType === 'touch';
		if (touch) {
			stateTimer = setTimeout(() => {
				stateTimer = 0;
				node.classList.add('mn-pressed');
			}, RIPPLE.TOUCH_STATE_MS);
		} else node.classList.add('mn-pressed');
		const delay = touch ? RIPPLE.TOUCH_DELAY_MS : 0;
		timer = setTimeout(() => startWave(x0, y0), delay);
	};
	const move = (e) => {
		if (!timer && !wave && !stateTimer) return;
		if (Math.hypot(e.clientX - x0, e.clientY - y0) > RIPPLE.MOVE_CANCEL_PX && (timer || stateTimer)) {
			clear();
			clearState();
			node.classList.remove('mn-pressed');
		}
	};
	const up = () => {
		if (stateTimer) {
			clearState();
			node.classList.add('mn-pressed'); // a quicker tap shows its press at the lift
		}
		if (timer && performance.now() - downAt < RIPPLE.TOUCH_DELAY_MS) {
			clear();
			startWave(x0, y0);
		}
		if (node.classList.contains('mn-pressed')) release();
	};
	const cancel = () => {
		clear();
		clearState();
		node.classList.remove('mn-pressed');
		if (wave) {
			wave.remove();
			wave = null;
		}
	};
	node.addEventListener('pointerdown', down);
	node.addEventListener('pointermove', move);
	node.addEventListener('pointerup', up);
	node.addEventListener('pointerleave', cancel);
	node.addEventListener('pointercancel', cancel);
	return {
		destroy() {
			cancel();
			node.removeEventListener('pointerdown', down);
			node.removeEventListener('pointermove', move);
			node.removeEventListener('pointerup', up);
			node.removeEventListener('pointerleave', cancel);
			node.removeEventListener('pointercancel', cancel);
			node.classList.remove('mn-press');
		}
	};
}
