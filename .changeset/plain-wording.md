---
'gt-grader': patch
'@gt-grader/en': patch
'@gt-grader/en-us': patch
---

Flag less ordinary wording:

- The `adverb` check is off by default, because most adverbs carry meaning. To turn it back on, pass `plugins: [...defaultPlugins, adverb()]` with both imported from `gt-grader/plugins`. With `@gt-grader/core`, use `{ ...enUS, rules: { ...enUS.rules, ...enUS.optionalRules } }`. The rule moved from `en.rules.adverb` to `en.optionalRules.adverb`, and likewise on `enUS`.
- The default checks still flag adverbs that only add emphasis, such as “very” and “extremely”, and pairs that one stronger verb can replace, such as “ran quickly”. `intensifier` and `weakVerbUse` now use shorter lists, without words such as “especially”, “highly” and “so” or pairs such as “went rapidly”.
- The `adverb` check skips words for time, frequency and extent, such as “still”, “already”, “often” and “exactly”, and connecting words such as “finally”.
- “Get started” is no longer passive unless an agent is named, as in “get started by a timer”. States and purposes such as “is based on”, “is intended to”, “is known” and “is needed” are no longer passive either.
- “Fails to” and “unable to” are no longer indirect wording. Negated forms such as “never fails to” are still flagged.
- “Purchase” is complex wording only as a verb.
- “Anomaly” is no longer read as an adverb, “not” before a contrasted noun is no longer indirect, and “don't just want” is no longer filler.
