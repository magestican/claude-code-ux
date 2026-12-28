// Apple-style springs for the web (knowledge/NATIVE.md N03). Apple describes a spring by a perceptual `duration` and
// `bounce` (SwiftUI Spring). Its own example Spring(duration: 0.5, bounce: 0.3) equals mass 1, stiffness 157.9,
// damping 17.6: stiffness = (2 pi / duration)^2, damping = 4 pi (1 - bounce) / duration, so the damping ratio is
// 1 - bounce. CSS has no spring, so the step response is sampled into a `linear()` easing that lasts until the
// spring has settled (within 0.1 %).

/** Physical parameters of an Apple spring (mass 1). */
export function appleSpring(duration, bounce = 0) {
	if (!(duration > 0)) throw new Error('duration must be > 0');
	if (bounce < 0 || bounce >= 1) throw new Error('bounce must be in [0, 1)');
	const omega = (2 * Math.PI) / duration;
	return { mass: 1, stiffness: omega * omega, damping: 4 * Math.PI * (1 - bounce) / duration, zeta: 1 - bounce, omega };
}

/** Position at time t (seconds) of a spring released from 0 towards 1. */
export function springAt(t, duration, bounce = 0) {
	const { zeta, omega } = appleSpring(duration, bounce);
	if (zeta >= 1) return 1 - (1 + omega * t) * Math.exp(-omega * t);
	const wd = omega * Math.sqrt(1 - zeta * zeta);
	return 1 - Math.exp(-zeta * omega * t) * (Math.cos(wd * t) + ((zeta * omega) / wd) * Math.sin(wd * t));
}

/** Seconds until the spring stays within `tol` of 1. */
export function settleTime(duration, bounce = 0, tol = 0.001) {
	const dt = 0.001;
	let last = 0;
	for (let t = 0; t < duration * 10; t += dt) if (Math.abs(1 - springAt(t, duration, bounce)) > tol) last = t;
	return last + dt;
}

/** A CSS `linear()` easing plus the duration it must run for. */
export function springEasing(duration, bounce = 0, points = 40) {
	const total = settleTime(duration, bounce);
	const stops = [];
	for (let i = 0; i <= points; i++) {
		const v = i === points ? 1 : springAt((total * i) / points, duration, bounce);
		stops.push(Number(v.toFixed(4)).toString());
	}
	return { css: `linear(${stops.join(', ')})`, ms: Math.round(total * 1000) };
}

/** The three springs of the kit (02 section 2.3). */
export const SPRINGS = {
	smooth: { duration: 0.5, bounce: 0 },
	snappy: { duration: 0.35, bounce: 0.15 },
	bouncy: { duration: 0.5, bounce: 0.3 }
};
