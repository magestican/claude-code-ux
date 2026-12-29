# claude-code-ux

claude-code-ux gives Claude Code a set of UX rules and a tool that measures a page the way a phone shows it. Claude reads the rules when it works on a website, measures the first screen before and after a change, and has to look at its own screenshots before it ends the turn.

It is a Claude Code plugin written in plain Node, with one dependency, `playwright-core`. It sends no telemetry. The audit opens the addresses you give it in a headless browser, and nothing else goes over the network. This is an independent project, not affiliated with or endorsed by Anthropic.

## Plain Claude compared with this plugin

I gave Claude Code the same three prompts with and without the plugin, three times each. Model, effort and starting files were the same. Each picture shows the middle run of its side, by share of content on the first screen.

<picture>
  <source media="(max-width: 700px)" srcset="compare/results/phone-narrow.png">
  <img src="compare/results/phone.png" alt="First phone screens side by side. Shop page: plain Claude hides part of the returns line behind the buy bar, the plugin's page shows everything. The calculators look much alike. The article starts higher with the plugin.">
</picture>

| Middle of three runs | Plain Claude | With the plugin |
|---|---|---|
| Content on the first phone screen, shop | 77 % | **91 %** |
| Content on the first phone screen, calculator | **65 %** | 63 % |
| Content on the first phone screen, article | 73 % | **79 %** |
| Words of the article you can read before scrolling | 93 | **110** |
| Product facts you can read before scrolling, of 11 | 10 | **11** |
| Taps before the calculator answers | 1 | 1 |
| Faults found by `ux-audit`, all nine pages | 17 | **5** |
| Faults found by axe-core, all nine pages | 4 | 4 |
| Time for one page | **2 min 8 s** | 4 min 42 s |
| Cost of one page, at API prices | **$0.50** | $1.07 |

The shop page gained the most. In two of three plain runs the buy bar covered a line of text, and in none with the plugin. The calculators came out close to even on a phone. On a desktop the plugin kept the calculator together, while plain Claude spread it over the whole window.

<img src="compare/results/desktop.png" width="720" alt="The same pages at 1440 x 900, plain Claude on the left and the plugin on the right">

Plain Claude won some of it. It needed about half the time and money, and two of its three shop pages show the product details on the first desktop screen. The plugin's pages make you scroll for them.

Read the audit row with care, because the plugin tells Claude to pass that same audit. The axe-core rules are not mine, and there the two sides tie. While measuring I also found two faults in the audit that marked plain pages down unfairly. I fixed both and measured all the pages again. Three runs a side is a small test, and I chose the prompts.

You can look at [every run](compare/results/all-runs.png), [the pages](compare/results/pages), [the raw numbers](compare/results/results.json) and [the prompts](compare/tasks). To repeat it on your own Claude account:

```
npm install
npm install --prefix compare
node compare/run.mjs runs
node compare/measure.mjs runs
node compare/picture.mjs runs
```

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
