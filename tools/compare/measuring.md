# Measuring

```sh
pnpm measure:app                                  # everything, about two minutes for each run
pnpm measure:app typing                           # the parts whose name has that word
pnpm measure:app --new http://localhost:9471      # a build of your own
pnpm measure:app --on phone                       # as on a phone
pnpm measure:app --list                           # which parts there are
```

Measures both versions in the same browser, one after the other, and says what each needed and how they compare: a first visit, also on a slow line, later visits, typing in documents of 500 to 100,000 words, opening those of 10,000 to 100,000 words, and memory. `--runs 9` takes more runs than three. Measure a real build and not the development server, because that one may be building while you measure. If your computer is busy, [a machine of GitHub's](README.md#on-githubs-machines) isn't: `gh workflow run compare.yml --ref BRANCH -f measure=9`.

[`pnpm bench:app`](../bench/README.md) measures in the way of the original's own benchmark, with limits that ours has to keep. This tool says what is behind such a number: how long the processor worked, what went through the line, and how both grow with a document.

- **Times** are what somebody sees on the clock, so other programs on the machine make them longer. **Work** is the time in which the processor really worked for the page, which is steadier. Both versions take turns, so a busy machine is as busy for one as for the other.
- **A visit** ends when the first letter that somebody types is there. On a first one, that is in the HTML of the new version, before its program runs. A later one is the third with the same profile, so that the browser has kept what it compiled, and has a tab of its own. **A key** ends with the frame that shows its letter.
- **After it.** When a visit or the typing is over, and when the results of the checks are there, it goes on for three seconds. Only then a long document gets what nobody sees yet. The longest block of that time says whether somebody who goes on writing would feel it.
- **How far to trust a number.** GitHub's machines differ: the original, which hadn't changed, took 112 to 185 ms to its first letter in 15 runs of one day. So compare the last column ("2.6 times less"), and never the milliseconds of two runs. With `--runs 9` that column is the same to 4% the next time. Typing in 500 and in 100,000 words jumps more: measure it three times and take the middle one. "Until something is shown" counts in frames of 16 ms, and "longest block after it" depends on when the checks begin.
- **The servers make no difference.** A small one in between serves both the way the website's host does: HTTP/2, brotli, and files that the browser keeps. Bytes are what then goes through the line.
- **Memory** is what only the process of the page has, after it has been cleaned up.

`--on phone` measures visits and typing as on a phone: the page's own work takes four times as long as on your computer, or as often as `--slower 6` says, and visits come through the line of a busy mobile network. These are the numbers with which Google's Lighthouse stands for a phone. Work in the background, such as the writing checks, isn't slowed down. `gh workflow run compare.yml --ref BRANCH -f measure=9 -f device=phone` measures it on one of GitHub's machines, and `-f slower=6` is there as well.

`--save` keeps what the original needed in [original.json](original.json). Those numbers stand in for it when it isn't running. They belong to the machine on which they were taken, which the file names.
