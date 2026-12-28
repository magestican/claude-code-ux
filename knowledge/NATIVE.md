# NATIVE: app feel on the web (N01-N08)

These rules apply to every web APP (a tool used many times a day, an
installed PWA, a game menu); a plain reading page needs only N01, N02 and N07.

The kit that implements them: `kit/native/` (copy `tokens.css` and `ripple.mjs` into the app; never hand-roll a ripple or a spring).
`ux-audit <url> --interact` measures N01, N02 and N07; the rest are checked by eye and in the app's own tests.

## Sources

- **S1** Material Web 2.5.0 source, `@material/web/ripple/internal/ripple.js` (constants read from the npm package):
  TOUCH_DELAY_MS 150, PRESS_GROW_MS 450, MINIMUM_PRESS_MS 225, INITIAL_ORIGIN_SCALE 0.2, PADDING 10; state layer
  opacity hover 0.08, pressed 0.12; easing standard `cubic-bezier(0.2, 0, 0, 1)`.
- **S2** Material Web 2.5.0, `tokens/versions/v0_192/_md-sys-motion.scss`: durations short1-4 50-200 ms, medium1-4
  250-400, long1-4 450-600, extra-long 700-1000; easings standard, standard-accelerate (0.3, 0, 1, 1),
  standard-decelerate (0, 0, 0, 1), emphasized.
- **S3** Apple HIG, Motion: https://developer.apple.com/design/human-interface-guidelines/motion ("Aim for brevity
  and precision in feedback animations"; "In apps, generally avoid adding motion to UI interactions that occur
  frequently"; "Let people cancel motion"; "Make motion optional").
- **S4** SwiftUI `Spring`: https://developer.apple.com/documentation/swiftui/spring (duration + bounce;
  Spring(duration: 0.5, bounce: 0.3) = mass 1, stiffness 157.9, damping 17.6).
- **S5** web.dev, Interaction to Next Paint: https://web.dev/articles/inp (good <= 200 ms at p75).
- **S6** firt.dev, iOS PWA notes: https://firt.dev/notes/pwa-ios/ (no Vibration API on iPhone; Wake Lock in
  installed PWAs from 18.4; View Transitions same-document 18+).

## Rules

**N01 Press feedback at once.** Every tap target shows a press state on `pointerdown`, within 100 ms: a state layer
(currentColor at 0.12) or, on cards, scale 0.97 over 100 ms. The ripple wave is the flourish after it: it starts 150 ms
after a touch if the finger has not moved (a scroll that starts on a button must not flash it), grows over 450 ms from
0.2 scale to the diagonal + 10 px, and stays at least 225 ms. Sources S1, S3. Kit: `ripple(node)` + `.mn-press`.
Measured by `--interact` (touch each first-screen target, look for a change; a matching CSS `:active` rule counts).
**On touch the state layer waits 60 ms too.** Lit at pointerdown, every finger that landed on a button to scroll would
flash it. So it shows after 60 ms if
the finger stayed put, at the lift of a quicker tap, never on a scroll; a mouse still gets it at once. 80 ms failed
the 100 ms probe (the ::before fades in, so the first visible change is a frame later). A bare CSS `:active` layer
on touch devices flashes on scroll the same way: keep it under `@media (hover: hover)` and let `ripple()` do touch.

**N02 Short durations from the token table.** Micro 100-150 ms, small 200, a sheet or screen 300-400 entering; exits
one or two steps shorter with accelerate easing. Nothing over 500 ms, except a spring (N03, which may run until it
settles: 750 ms, Spring 0.5 s settles in 735) and celebrations inside `[data-celebrate]`. Endless spinners are not
transitions. Sources S2, S3. Kit: `--d-micro` .. `--d-large`, `--e-standard`. Measured by `--interact`.

**N03 Springs for what the finger moves.** Sheets, swipe-to-delete, drag and pull follow the finger and settle on a
spring (`--spring-smooth`, `--spring-snappy`); things the app moves on its own use the duration curves of N02.
`--spring-bouncy` is for celebrations only. Source S4. Kit: `spring.mjs` samples Apple's spring into CSS `linear()`.

**N04 Frequent actions get the smallest feedback.** An action repeated many times a session (log a set, tick a box,
+/- a number) answers with a quick tick (N01 + one 100-150 ms change), never a big animation. Source S3.

**N05 Motion never blocks.** Every animation can be interrupted: a new tap cancels or retargets it, and no input is
ignored while a transition runs. Never make a person wait for motion to finish. Source S3.

**N06 Fast taps.** INP <= 100 ms for an app's 10 most frequent taps on a mid-range phone (stricter than web.dev's
200 ms "good"); only `transform` and `opacity` animate; no layout read after a write in a tap handler. Source S5.

**N07 Reduced motion is honoured.** Under `prefers-reduced-motion: reduce`, transitions become cross-fades of 150 ms
or less, the ripple becomes the static state layer, nothing slides, scales or bounces. Sources S2, S3. Kit: the reduce
block in `tokens.css` and `pressTimeline({ reducedMotion: true })`. Measured by `--interact` (a second context).

**N08 Haptics are never the only feedback.** iPhone web apps have no Vibration API, and Apple says make motion
optional: every result is visible (and may also sound). Sources S3, S6.

## What the audit cannot judge

Whether the motion looks good, whether a spring is used where a finger moves (N03), N04-N06 inside the app's flows,
scroll feel, and anything on a real iPhone. Those are checked by eye on the device and in the app's own tests.
