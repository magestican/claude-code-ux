// The native-feel kit (kit/native, knowledge/NATIVE.md): springs match Apple's numbers, the press timeline follows
// Material's constants, and tokens.css is exactly what the generator writes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { appleSpring, springAt, springEasing, settleTime } from '../kit/native/spring.mjs';
import { RIPPLE, pressTimeline, waveRadius } from '../kit/native/ripple.mjs';
import { tokensCss } from '../kit/native/build-tokens.mjs';

test("Apple's own example: Spring(0.5, bounce 0.3) = stiffness 157.9, damping 17.6", () => {
	const s = appleSpring(0.5, 0.3);
	assert.equal(s.stiffness.toFixed(1), '157.9');
	assert.equal(s.damping.toFixed(1), '17.6');
});

test('a spring starts at 0, ends at 1; bounce 0 never overshoots, bounce 0.3 does', () => {
	assert.equal(springAt(0, 0.5, 0), 0);
	assert.ok(Math.abs(springAt(5, 0.5, 0) - 1) < 1e-6);
	let maxSmooth = 0;
	let maxBouncy = 0;
	for (let t = 0; t < 2; t += 0.005) {
		maxSmooth = Math.max(maxSmooth, springAt(t, 0.5, 0));
		maxBouncy = Math.max(maxBouncy, springAt(t, 0.5, 0.3));
	}
	assert.ok(maxSmooth <= 1 + 1e-9, `smooth overshoots ${maxSmooth}`);
	// damping ratio 0.7 overshoots exp(-pi*0.7/sqrt(1-0.49)) = 4.6 %
	assert.ok(Math.abs(maxBouncy - 1.046) < 0.002, `bouncy does not overshoot ${maxBouncy}`);
});

test('spring easing: linear() of 41 stops, from 0 to 1, settle time under 1.5 s', () => {
	const e = springEasing(0.5, 0.15);
	const stops = e.css.slice(7, -1).split(', ').map(Number);
	assert.equal(stops.length, 41);
	assert.equal(stops[0], 0);
	assert.equal(stops.at(-1), 1);
	assert.ok(e.ms > 300 && e.ms < 1500, `${e.ms}`);
	assert.ok(settleTime(0.5, 0.3) > settleTime(0.5, 0));
});

test('press: on touch the state layer waits 60 ms (< 100 ms rule); a scroll never shows it', () => {
	assert.ok(RIPPLE.TOUCH_STATE_MS > 0 && RIPPLE.TOUCH_STATE_MS < 100);
	assert.equal(pressTimeline({ pointerType: 'touch', upAt: 600 }).state.start, RIPPLE.TOUCH_STATE_MS);
	assert.equal(pressTimeline({ pointerType: 'touch', upAt: 300, moved: true }).state, null);
	assert.equal(pressTimeline({ pointerType: 'touch', upAt: 30 }).state.start, 30);
	assert.equal(pressTimeline({ pointerType: 'mouse', upAt: 300 }).state.start, 0);
	assert.equal(pressTimeline({ pointerType: 'mouse', upAt: 300, moved: true }).state.start, 0);
});

test('press: the touch wave waits 150 ms, grows 450 ms', () => {
	const t = pressTimeline({ pointerType: 'touch', upAt: 600 });
	assert.equal(t.wave.start, RIPPLE.TOUCH_DELAY_MS);
	assert.equal(t.wave.grow, 450);
	assert.equal(t.wave.end, 600);
});

test('press: a quick tap still shows the wave for at least 225 ms', () => {
	const t = pressTimeline({ pointerType: 'touch', upAt: 40 });
	assert.equal(t.wave.start, 40);
	assert.equal(t.wave.end, 40 + RIPPLE.MINIMUM_PRESS_MS);
});

test('press: a scroll (moved) cancels the wave; a mouse has no delay; reduced motion has no wave', () => {
	assert.equal(pressTimeline({ upAt: 300, moved: true }).wave, null);
	assert.equal(pressTimeline({ pointerType: 'mouse', upAt: 300 }).wave.start, 0);
	const r = pressTimeline({ upAt: 300, reducedMotion: true });
	assert.equal(r.wave, null);
	assert.equal(r.state.start, RIPPLE.TOUCH_STATE_MS);
});

test('wave radius = diagonal + 10 px', () => {
	assert.equal(waveRadius(30, 40), 60);
});

test('tokens.css is what build-tokens.mjs writes (regenerate, never hand-edit)', () => {
	const onDisk = fs.readFileSync(new URL('../kit/native/tokens.css', import.meta.url), 'utf8');
	assert.equal(onDisk.replace(/\r\n/g, '\n'), tokensCss());
});
