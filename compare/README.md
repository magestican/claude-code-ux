# Plain Claude compared with this plugin

I gave Claude Code the same three prompts with and without the plugin, three times each. Model, effort and starting files were the same. The pictures in the [main README](../README.md) show the middle run of each side, by share of content on the first screen.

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

Plain Claude won some of it. It needed about half the time and money, and two of its three shop pages show the product details on the first desktop screen. The plugin's pages make you scroll for them.

Read the audit row with care, because the plugin tells Claude to pass that same audit. The axe-core rules are not mine, and there the two sides tie. While measuring I also found two faults in the audit that marked plain pages down unfairly. I fixed both and measured all the pages again. Three runs a side is a small test, and I chose the prompts.

You can look at [every run](results/all-runs.png), [the pages](results/pages), [the raw numbers](results/results.json) and [the prompts](tasks). To repeat it on your own Claude account, run these in the main folder:

```
npm install
npm install --prefix compare
node compare/run.mjs runs
node compare/measure.mjs runs
node compare/picture.mjs runs
```
