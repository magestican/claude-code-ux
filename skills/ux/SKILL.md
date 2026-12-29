---
name: ux
description: UX rules and a measuring tool for websites, web apps, landing pages, dashboards and menus. Use whenever a task builds, changes, reviews or fixes a page, layout, header, hero, navigation, card, button, form, dialog, CSS or responsive behaviour, or when someone says a page wastes space, looks cheap, is cluttered or is hard to use on a phone. The first phone screen is the content. Measure with ux-audit before and after, then look at the screenshots.
---

# UX: the first phone screen is the content

Sources for the rules are in `${CLAUDE_PLUGIN_ROOT}/knowledge/PRACTICES.md` (P01 to P37) and
`${CLAUDE_PLUGIN_ROOT}/knowledge/NATIVE.md` (N01 to N08). The project's own design system and the person's own words
come before anything here.

## Before all else: one tap to the thing they came for

- A first visit reaches the core action in one tap: read the answer, start the task, play. No account, form or tour stands in front of it.
- Setup comes later and is optional. Whatever can have a sensible default has one.
- Count the taps from a cleared browser at 390 wide. More than one, or a form first, is fixed before any visual work.
- No dead ends: the body of every page offers the core action. The header, tab bar and footer do not count (UX-18).
- One recommended path. Everything else stays reachable but second: behind "More", or in a strip of smaller cards (UX-22).

## Big picture first

Look at the whole first phone screen (390 x 664) and the first desktop screen (1440 x 900) before any CSS detail. What does a
person see before scrolling, and is it what they came for? Fix order and layout before colours, radii and shadows.

## The first phone screen (P01 to P08)

1. **The answer is on it.** The content fills at least 55 % and starts in the top 30 %.
2. **Header, navigation and search take at most 15 %.** One compact row. On a detail page search is an icon, or sits below the answer.
3. **Decoration is small on answer pages:** at most 25 %, and never above 45 % anywhere.
4. **Say each fact once.** A date in the title is not repeated in a pill and a table.
5. **No dead bands** (over 40 px of nothing) and no double gutters, where a card's padding sits inside the page's.
6. **Nothing covers content.** Dock floating buttons, banners and chat bubbles, or reserve room for them.
7. **Results before the map or the big picture.**

## The desktop screen (P10, P32 to P37)

A desktop page is laid out again, never the phone page stretched. The phone is designed first; then, at 1440 x 900:
1. **What belongs together stands side by side on the first screen.** Everything needed to decide or act is there without
   scrolling: for a product the picture, name, price, options, button, delivery AND its few details. Before anything goes
   below the fold, look for empty space above it. A fold that hides four short facts beside an empty half screen is a defect.
2. **A big showpiece section below may repeat facts, never be their only place.** Say them small on the first screen, then
   show them large. The same goes for text that waits for a scroll effect.
3. **Pick the shape by the content** (P34): one thing with its facts = main pane about 2/3 + side pane; a list you open things
   from = list and detail side by side; many equal things = a grid that adds columns; reading = one column with the contents,
   notes or the next step beside it. A tool keeps its inputs and its result next to each other, in one group.
4. **Use the width, not the size.** Do not fill a wide screen by blowing up the title or the picture. A panel holding two lines
   in half a screen of colour is empty space, and a full-height colour band reads as the end of the page.
5. **Text lines 50 to 75 characters** (`max-width: 70ch`), whatever the window.
6. **Show what the phone had to hide:** open the accordions and tabs, show the menu, keep filters in view. Tables: the first
   column names the row, headers stay, a row opens beside the table and not in a dialog over it (P35).
Check: `ux-audit` **UX-25** measures the page at 1440 x 900: it fails when the few things below the fold would have fitted in the
empty room above it, and warns on lines of 100 characters or more. It cannot judge the shape: open the desktop shot.

## Spacing

On a phone keep at least a 16 px page gutter, 16 px inside cards, 12 px between list items and 20 to 32 px between
sections. When space is tight, cut in this order: decoration, font sizes (headings first), line height, layout. Spacing
goes last. A bordered shape keeps 2 px or more clear of its parent's border (UX-19).

## Navigation

- One model for the whole site. Tabs change the view in place, links go to another page and look like links, the logo goes home.
- Back always returns to the view you came from. The page's Back and the browser's Back land on the same place (UX-21).
- Each dialog, sheet or menu that changes the view adds one history entry, and Back closes it.
- Nothing scrolls behind an open popup (UX-20). iOS Safari ignores `overflow: hidden` on the body: pin the body and give the sheet `overscroll-behavior: contain`.
- Reserve space for late content. Cumulative layout shift stays at or under 0.1 (P22).

## Finished, not cheap

- Loading states hold their final size. No flash of the wrong state.
- Icons come from an icon set, not emojis. Motion is short, 150 to 250 ms, and respects reduced motion.
- Every product shows whose it is: a logo or wordmark, an app icon, and a colour that is not a framework default (UX-13).
- Colours that mean something (success, warning, danger, a data series) are fixed tokens, apart from the brand accent, and each has a cue that is not colour (P27 to P30).
- Every screen reaches the level of the best one, returning visits, settings and empty states included (UX-16).
- A landing or brand page is art-directed: one strong idea, its own typeface, type used as an image, depth, a signature motion (UX-15).

## Standard things work the standard way

Look at how the best sites of the kind do it before building a feature, and match their conventions: tap a chart to
read a value, share the current URL, show what is playing, looping or saved, report a problem in place and quietly.

## Touch, text and words

- Tap targets are 44 x 44 px or more. Body text is 16 px or more, nothing under 12. Contrast is 4.5:1. No sideways scroll at 320 px.
- On an app screen a wall of text is never the answer: show it, then one short line. A block over 20 words fails (UX-24). Articles and docs are not judged.
- Headings state the finding, not the topic. Label a thing where it is.
- Ask for little. Each question changes what the person gets, or it is dropped, defaulted or asked later.

## App feel

For web apps used many times a day, copy `${CLAUDE_PLUGIN_ROOT}/kit/native/tokens.css` and `ripple.mjs` instead of
writing a ripple or a spring by hand. A press shows within 100 ms, nothing runs over 500 ms, motion never blocks input.

## Prove it, on every UI change

`ux-audit` needs one setup, once: `npm install --prefix "${CLAUDE_PLUGIN_ROOT}"`. It drives the Chrome or Edge already
on the machine. If there is none, ask before running `npx --prefix "${CLAUDE_PLUGIN_ROOT}" playwright-core install chromium`.

1. **Measure before:** `node "${CLAUDE_PLUGIN_ROOT}/bin/ux-audit.mjs" <url> --shots <dir>`. Live and localhost URLs work.
   Use `--page home` for a home page and `--media content` when the picture is the content (a product photo, a map).
2. **Change it.**
3. **Measure after.** Every FAIL is gone, or you say why it stays.
4. **Look, and answer for it.** Open every screenshot, fill `ux-look.json` from what you see, then run
   `node "${CLAUDE_PLUGIN_ROOT}/bin/ux-look.mjs" <dir>`. The numbers miss overlaps, cut headings and missing pictures.
5. **Show the person the pictures** and name what is still wrong.

For an app add `--flows` (popups and Back) with `--core-url "<path regex>"` (taps to the core action), and `--interact`
(press feedback, motion, reduced motion). A pass is a floor: a passing page can still be ugly.
