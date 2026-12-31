# claude-code-ux

[![Listed on ClaudePluginHub](https://www.claudepluginhub.com/badge/magestican-ux)](https://www.claudepluginhub.com/plugins/magestican-ux)

claude-code-ux gives Claude Code a set of UX rules and a tool that measures a page the way a phone shows it. Claude reads the rules when it works on a website, measures the first screen before and after a change, and has to look at its own screenshots before it ends the turn.

It is a Claude Code plugin written in plain Node, with one dependency, `playwright-core`. It sends no telemetry. The audit opens the addresses you give it in a headless browser, and nothing else goes over the network. This is an independent project, not affiliated with or endorsed by Anthropic.

## Plain Claude compared with this plugin

Both sides got the same prompts, model and starting files. Each picture shows the middle one of three runs.

<picture>
  <source media="(max-width: 700px)" srcset="compare/results/phone-narrow.png">
  <img src="compare/results/phone.png" alt="First phone screens of six pages, plain Claude beside the plugin. Shop: plain Claude hides part of the returns line behind the buy bar, the plugin's page shows everything. The calculators look much alike. Article, dashboard, search results and checkout all start higher with the plugin.">
</picture>

<img src="compare/results/desktop.png" alt="The same six pages at 1440 x 900. With the plugin the whole checkout fits on one screen and the search shows six cabins; plain Claude stops at the address and shows four.">

A page with the plugin cost $1.20 at API prices, against $1.04 without. See [every run](compare/results/all-runs.png) and [the numbers](compare/README.md).

## What it does

The plugin has three parts.

1. **A skill, `ux`.** It holds the rules for the first phone screen, spacing, navigation, touch, text and motion. The sources are in [knowledge/PRACTICES.md](knowledge/PRACTICES.md) and [knowledge/NATIVE.md](knowledge/NATIVE.md).
2. **A tool, `ux-audit`.** It loads a page at 390 x 664, the part of an iPhone screen the browser leaves visible. It reports how much of that screen is content, header, decoration and empty space, then lists what fails.
3. **Two groups of hooks.** One loads the skill once per session, when your prompt is about a page or when Claude edits a UI file. The other runs when Claude ends its turn, and asks for the look described below.

## Install

You need Node 20 or newer on your PATH, and Chrome or Edge. In a Claude Code session, run:

```
/plugin marketplace add magestican/claude-code-ux
/plugin install ux@magestican-ux
```

Start a new session afterwards. The first time Claude measures a page, it runs `npm install` inside the plugin folder to fetch `playwright-core`. If you have neither Chrome nor Edge, Claude asks before it downloads a browser.

You can also use the audit without Claude:

```
git clone https://github.com/magestican/claude-code-ux
cd claude-code-ux
npm install
node bin/ux-audit.mjs https://example.com/ --shots shots
```

## Options

| Option | What it adds |
|---|---|
| `--shots <dir>` | Saves the first screen at 390 and 1440 wide, with a form to fill in |
| `--page home` | Treats the page as a home page, where decoration may be larger |
| `--media content` | Counts pictures as content, for a product photo or a map |
| `--screen app` or `reading` | Says whether long text is a fault on this page |
| `--flows` | Opens each popup and scrolls behind it, then follows links and presses Back |
| `--core-url <regex>` | With `--flows`, counts the taps to the page that matters |
| `--core <words>` | Fails a page whose body has no button with one of these words |
| `--interact` | Checks press feedback, long animations and reduced motion |
| `--set` | Compares the screens of one product and names the plain ones |
| `--experience` | Checks a landing page for motion, type and depth |
| `--palette <colours>` | Fails a page that strays from your colours |
| `--no-brand` | Skips the logo, icon and colour checks |
| `--state <file>` | Loads a Playwright storage state, for pages behind a sign-in |
| `--json <file>` | Writes the results as JSON |

The command exits with 1 when a page fails, so you can put it in a build.

## Why it asks Claude to look

Numbers miss plain mistakes. I took 18 live pages and planted one fault in each of 11, such as a cut heading, faint text or two overlapping blocks. The findings of `ux-audit` changed on 1 of the 11. Claude Opus 5.6, looking at the screenshots, named the fault on all 11 and passed the 7 untouched pages.

So `--shots` also writes `ux-look.json`. Claude opens each picture, writes down what it sees and every defect, and answers whether it would ship the page. `ux-look` checks that form. If Claude tries to end its turn without it, the hook sends it back, twice at most.

That test was small, and Claude itself planted the faults it later looked for. It knew the kinds of fault, though not which pages had them. It says little about taste, and nobody can prove that Claude looked with care.

## What it changes on your machine

- The hooks run on each prompt, after each file edit and at the end of each turn. If one of them fails, it stays silent and Claude carries on.
- The skill adds its text to the context of any session that touches a page. The word list is broad, so a prompt with "page" or "menu" in it can load the skill when you did not need it.
- Small state files go in `~/.claude/state/ux-look` and in your temp folder.
- `--flows` clicks buttons and links on the page. Do not point it at a live page where a click buys, sends or deletes something.

## Limits

- The audit measures the first screen only. A few checks, such as tap targets and font sizes, read the whole page.
- It runs Chromium with the size and name of an iPhone. It is not Safari, so test on a real phone too.
- It cannot judge beauty. A page can pass and still be ugly.
- The thresholds, such as 55 % content, are my choices. The published sources support the direction, not the exact number.

For a full accessibility check, use a tool made for it, such as axe. For loading speed, use Lighthouse.

## Tests

```
npm test
```

The tests need Chrome or Edge, because most of them measure small pages in a real browser.

## Licence

MIT
