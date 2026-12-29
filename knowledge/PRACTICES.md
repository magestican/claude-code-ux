# The practice behind the rules

Each entry says what the source holds, in our words, and gives its address. The summaries come from knowledge of these
well-known pages, not from a line by line reading, so open a page before you quote it.

## Attention and the first screen

- **P01** NN/g, "Scrolling and Attention": people do scroll, but most viewing time still goes to the top of the page;
  what sits on the first screen gets far more attention than what sits below it. Put the most important content at
  the top. https://www.nngroup.com/articles/scrolling-and-attention/
- **P02** NN/g, "The Fold Manifesto": the fold still matters; the first screen must show that the page has what the
  visitor came for, or they leave without scrolling. https://www.nngroup.com/articles/page-fold-manifesto/
- **P03** NN/g, "Mobile UX" and "Mobile Content": a phone screen holds a fraction of a desktop screen, so content is
  harder to understand on it; cut chrome and secondary content, prioritise, and defer the rest.
  https://www.nngroup.com/articles/mobile-ux/  https://www.nngroup.com/articles/mobile-content/
- **P04** Luke Wroblewski, "Mobile First": the small screen forces focus on what matters; content first, navigation
  later. https://www.lukew.com/ff/entry.asp?933
- **P05** NN/g, "Inverted Pyramid": lead with the conclusion, then details, then background.
  https://www.nngroup.com/articles/inverted-pyramid/
- **P06** NN/g, "F-Shaped Pattern": people scan headings and the starts of lines; headings must carry the
  information. https://www.nngroup.com/articles/f-shaped-pattern-reading-web-content/
- **P07** NN/g, "Banner Blindness": things that look like ads or decoration at the top are skipped, and they push the
  real content down. https://www.nngroup.com/articles/banner-blindness-old-and-new-findings/
- **P08** NN/g, "Visual Hierarchy": size, colour, contrast and spacing tell the eye what matters first; one clear
  focal point per screen. https://www.nngroup.com/articles/visual-hierarchy-ux-definition/

## Structure and navigation

- **P09** NN/g, "Progressive Disclosure": show the few things most people need; put the rest one tap away.
  https://www.nngroup.com/articles/progressive-disclosure/
- **P10** NN/g, "Content Dispersion": a phone layout
  stretched to a desktop shows too little at a time. In 13 usability tests the stretched pages cost more scrolling and
  memory, were harder to understand and were trusted less; large empty areas and colour bands made people think the page
  had ended. Keep related content in one viewport, look at every design on a desktop, use fewer accordions there. Large
  pictures are fine where they inform. https://www.nngroup.com/articles/content-dispersion/
- **P11** NN/g, "Hamburger Menus": hidden navigation is used less; keep the top few destinations visible.
  https://www.nngroup.com/articles/hamburger-menus/
- **P12** Material Design 3, "Structure": layouts are built from panes and regions with consistent margins; compact
  (phone) windows use one pane. https://m3.material.io/foundations/designing/structure
- **P13** Google Search, "Avoid intrusive interstitials": overlays that cover the main content on phones hurt users
  (and are penalised). https://developers.google.com/search/docs/appearance/avoid-intrusive-interstitials

## Sizes and legibility

- **P14** Apple HIG, "Layout" and "Accessibility": hit targets at least 44 x 44 pt; respect the safe areas; keep
  content readable at Dynamic Type sizes. https://developer.apple.com/design/human-interface-guidelines/layout
  https://developer.apple.com/design/human-interface-guidelines/accessibility
- **P15** NN/g, "Touch Target Size": about 1 cm x 1 cm (roughly 44-48 CSS px) targets, with space between them.
  https://www.nngroup.com/articles/touch-target-size/
- **P16** WCAG 2.2 SC 2.5.8 "Target Size (Minimum)": at least 24 x 24 CSS px, or enough spacing.
  https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html
- **P17** Lighthouse "Document uses legible font sizes": most text at 12 px or more; 16 px is the readable body size
  on phones. https://developer.chrome.com/docs/lighthouse/seo/font-size
- **P18** WCAG 2.2 SC 1.4.3 "Contrast (Minimum)": 4.5:1 for body text, 3:1 for large text.
  https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html
- **P19** WCAG 2.2 SC 1.4.4 "Resize Text" and 1.4.12 "Text Spacing": the layout must survive 200 % text and wider
  line/letter spacing. https://www.w3.org/WAI/WCAG22/Understanding/resize-text.html
  https://www.w3.org/WAI/WCAG22/Understanding/text-spacing.html

## Layout behaviour

- **P20** WCAG 2.2 SC 1.4.10 "Reflow": content works at 320 CSS px wide with no sideways scrolling.
  https://www.w3.org/WAI/WCAG22/Understanding/reflow.html
- **P21** WCAG 2.2 SC 2.4.11 "Focus Not Obscured": sticky headers, footers and floating buttons must not hide the
  thing the user is on. https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum.html
- **P22** web.dev, "Cumulative Layout Shift": good is 0.1 or less; reserve space for images, ads and late content.
  https://web.dev/articles/cls
- **P23** web.dev, "Responsive web design basics": viewport meta, fluid layout, content-led breakpoints, no fixed
  widths. https://web.dev/articles/responsive-web-design-basics
- **P24** MDN, `env()` safe-area insets: keep fixed controls clear of the notch and home bar.
  https://developer.mozilla.org/en-US/docs/Web/CSS/env
- **P25** Refactoring UI (Wathan, Schoger): start with too much white space and remove; use a spacing scale; reduce
  emphasis on secondary content instead of adding boxes and borders; avoid nested cards.
  https://www.refactoringui.com/
- **P26** MDN, `overflow` / `position: sticky`: `overflow-x:hidden` on `body` (with `html` also non-visible) makes body a
  scroll container that never scrolls, so every `position:sticky` inside it silently stops sticking. Use
  `overflow-x:clip`.
  https://developer.mozilla.org/en-US/docs/Web/CSS/overflow
- **P27** Material Design 3, colour roles: `error` is its own role beside `primary`; dynamic/brand colour changes
  primary, secondary and tertiary, never what a state means. https://m3.material.io/styles/color/roles
- **P28** Apple HIG, Color: use system/semantic colours for status consistently; do not use the same colour to mean
  different things, and do not rely on colour alone. https://developer.apple.com/design/human-interface-guidelines/color
- **P29** WCAG 2.2 SC 1.4.1 Use of Color: colour is never the only way to convey information; pair it with a pattern,
  label or icon. https://www.w3.org/WAI/WCAG22/Understanding/use-of-color.html
- **P30** Atlassian Design System, colour tokens: semantic tokens (success, warning, danger, information) are named by
  meaning, separate from brand tokens, so a rebrand changes no meaning. https://atlassian.design/foundations/color-new
- **P31** Brand identity systems (Wheeler, *Designing Brand Identity*): a brand is a system of name, logo, type,
  colour, imagery and voice seen in use, not a palette. Directions are shown applied to real touchpoints.

## The desktop screen

Read for this list in December 2026. P36 and P37 come from search results, not from the full page.

- **P32** NN/g, "Content Dispersion: methodology": condensed pages showed about 8 to 14 different content elements a screen
  and left 17 % unused; dispersed ones fewer than 7, and 30 %. How "unused" was measured is not stated, so UX-25 does not use
  these numbers as a limit. https://www.nngroup.com/articles/content-dispersion-methodology/
- **P33** Baymard, "Line Length": 50 to 75 characters a line for body text; over 100 tires readers. WCAG 1.4.8 (AAA) sets 80 at
  most. `max-width: 70ch`. https://baymard.com/blog/line-length-readability
- **P34** Android / Material, "Canonical layouts": three shapes for a wide window. List and detail side by side; a feed whose
  grid adds columns; a main pane of about two thirds with a supporting pane beside it, which goes below on a phone.
  https://developer.android.com/develop/adaptive-apps/guides/canonical-layouts
- **P35** NN/g, "Data Tables": the first column names the record, headers stay in view, active filters are visible, and a
  record opens in a side panel that leaves the table in sight, not in a dialog over it.
  https://www.nngroup.com/articles/data-tables/
- **P36** Baymard, "Avoid Horizontal Tabs": 27 % of people overlooked product content behind horizontal tabs, 8 % behind
  collapsed vertical sections. https://baymard.com/blog/avoid-horizontal-tabs
- **P37** NN/g, "Scrolling and Attention" (2018 eye tracking): 57 % of viewing time is spent above the fold, 74 % in the first
  two screens. https://www.nngroup.com/articles/scrolling-and-attention/
- Not found: a study that compares filters in a left column with filters on top. The skill says only that they stay visible.
