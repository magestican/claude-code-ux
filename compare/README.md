# Plain Claude compared with this plugin

I gave Claude Code the same six prompts with and without the plugin, three times each. Model, effort and starting files were the same. The pictures in the [main README](../README.md) show the middle run of each side, by share of content on the first phone screen.

| Middle of three runs | Plain Claude | With the plugin |
|---|---|---|
| Content on the first phone screen, shop | 77 % | **80 %** |
| Content on the first phone screen, calculator | **65 %** | 62 % |
| Content on the first phone screen, article | 73 % | **82 %** |
| Content on the first phone screen, dashboard | **81 %** | 76 % |
| Content on the first phone screen, search | 72 % | **78 %** |
| Content on the first phone screen, checkout | 75 % | **85 %** |
| Words of the article you can read before scrolling, phone | 93 | **117** |
| Orders you see before scrolling, phone | 2 | **3** |
| Cabins with their price before scrolling, phone | 2 | **3** |
| Cabins with their price before scrolling, desktop | 4 | **6** |
| Parts of the checkout before scrolling, desktop, of 8 | 6 | **8** |
| Orders you see before scrolling, desktop | 13 | 13 |
| Faults found by `ux-audit`, all 18 pages | 35 | **5** |
| Rules broken in axe-core, all 18 pages | 10 | **6** |
| Cost of one page, at API prices, all 18 pages | **$1.04** | $1.20 |

The checkout gained the most. On a desktop all three pages made with the plugin show the whole form with the pay button, while plain Claude stops at the address. Search results come second, with six to eight cabins on the first desktop screen where plain Claude shows three to five.

Plain Claude won some of it. Its pages cost less, and the small ones cost about half. Its dashboards and calculators filled more of the first phone screen. One dashboard made with the plugin left an empty band above the orders.

In the first round, two of three shop pages made with the plugin hid the product details below the first desktop screen. I read up on desktop layout, gave the plugin rules for it, and added a check called UX-25. Then I ran every plugin page again. The nine plain pages of the first three tasks are from that first round, because nothing changed for them. All three new shop pages show every detail on the first desktop screen.

Read the audit row with care, because the plugin tells Claude to pass that same audit. The axe-core rules are not mine. Two plugin runs were cut off by a time limit on my computer before they ended, so I started those two again from the beginning. I leave time out of the table, because the computer was much busier during the second round. Three runs a side is a small test, and I chose the prompts.

You can look at [every run](results/all-runs.png), [the pages](results/pages), [the raw numbers](results/results.json) and [the prompts](tasks). To repeat it on your own Claude account, run these in the main folder:

```
npm install
npm install --prefix compare
node compare/run.mjs runs
node compare/measure.mjs runs
node compare/picture.mjs runs
```
