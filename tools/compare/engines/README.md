# In the engines of Safari and Firefox

All scenes play in Chrome, because only there a tool can stop the clock. In the other two engines, somebody does things by chance in both versions side by side, while time goes by as it does for people:

```sh
pnpm compare:engines                      # a minute in each, and with a finger on an iPhone and an iPad
pnpm compare:engines firefox --minutes 5  # five minutes in one
pnpm compare:engines iphone ipad          # only with a finger, in Safari's engine
pnpm compare:engines webkit 4711          # that walk again
```

Each walk has a library that chance makes up, and twenty things that somebody does in it: clicks, words and keys in the document, names, drags, files to import, and windows of another size. After each step both versions have five seconds to show the same. That's everything that scenes compare, apart from requests, the clipboard and what a screen reader gets. A busy computer can hold up one of the two, so only what differs three times in a row counts. Then the tool leaves out what isn't needed to see it, and shows what remains, as for [scenes that chance makes up](../scenes/README.md#scenes-that-chance-makes-up) in Chrome.

What is known to differ in one of these engines has its reason in [known.mjs](known.mjs). A walk ends there, and doesn't count.

On an iPhone and an iPad, where every browser has Safari's engine, people tap, write, mark text, scroll and turn the device. [devices.mjs](devices.mjs) has what such a device tells a page, and what somebody does there.

Every night, two of GitHub's machines walk for five minutes at each of these places, always somewhere else, and the report has what they found. `gh workflow run compare.yml --ref BRANCH -f engines=5` does only that for a branch.

Those machines run Linux, which moves the edges of letters onto pixels. How far depends on what else a font has, and the new version first loads only parts of its fonts. So [fonts.mjs](fonts.mjs) brings it the whole ones there.
