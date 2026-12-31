---
'gt-grader': patch
'@gt-grader/core': patch
'@gt-grader/en': patch
'@gt-grader/en-us': patch
---

The grader is now written in [Blood](https://blood-lang.org) and compiled to JavaScript. Its scores, findings, types and public imports stay the same, apart from native segmentation, which is gone.

- `segmenter: 'intl'` now throws a `TypeError`. English keeps its own segmenter.
- The `Grader` constructor throws a `RangeError` unless the selected language or the caller supplies a segmenter. In `gt-grader`, this affects every locale except `en-US` and `en`, which already needed `scoring.sentence`.
- `Counts` in results are read-only in TypeScript.
