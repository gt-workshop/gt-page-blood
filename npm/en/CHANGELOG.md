# @gt-grader/en

## 0.0.2

### Patch Changes

- [#16](https://github.com/generaltranslation/gt.page/pull/16) [`d770fe1`](https://github.com/generaltranslation/gt.page/commit/d770fe133b8f447ed4002fd43717f8310652a475) Thanks [@archie-mckenzie](https://github.com/archie-mckenzie)! - Flag less ordinary wording:
  - The `adverb` check is off by default, because most adverbs carry meaning. To turn it back on, pass `plugins: [...defaultPlugins, adverb()]` with both imported from `gt-grader/plugins`. With `@gt-grader/core`, use `{ ...enUS, rules: { ...enUS.rules, ...enUS.optionalRules } }`. The rule moved from `en.rules.adverb` to `en.optionalRules.adverb`, and likewise on `enUS`.
  - The default checks still flag adverbs that only add emphasis, such as “very” and “extremely”, and pairs that one stronger verb can replace, such as “ran quickly”. `intensifier` and `weakVerbUse` now use shorter lists, without words such as “especially”, “highly” and “so” or pairs such as “went rapidly”.
  - The `adverb` check skips words for time, frequency and extent, such as “still”, “already”, “often” and “exactly”, and connecting words such as “finally”.
  - “Get started” is no longer passive unless an agent is named, as in “get started by a timer”. States and purposes such as “is based on”, “is intended to”, “is known” and “is needed” are no longer passive either.
  - “Fails to” and “unable to” are no longer indirect wording. Negated forms such as “never fails to” are still flagged.
  - “Purchase” is complex wording only as a verb.
  - “Anomaly” is no longer read as an adverb, “not” before a contrasted noun is no longer indirect, and “don't just want” is no longer filler.

## 0.0.1

### Patch Changes

- [#5](https://github.com/generaltranslation/gt.page/pull/5) [`40d0fad`](https://github.com/generaltranslation/gt.page/commit/40d0fadfae794e86f42742817ff238f251573841) Thanks [@archie-mckenzie](https://github.com/archie-mckenzie)! - Inspect `grader.localeResolution` to see which language configuration matched. Use `localeAliases` to map tags such as `en-CA` to a configured locale.

  English grading now distinguishes “writes” from legal “writs” and uses spelling, grammar and context to reduce publishing and medical penalties for TypeScript and ICU in software documentation. Some scores and difficulty warnings can change. The 12-word minimum and scoring weights stay the same.

- [#5](https://github.com/generaltranslation/gt.page/pull/5) [`40d0fad`](https://github.com/generaltranslation/gt.page/commit/40d0fadfae794e86f42742817ff238f251573841) Thanks [@archie-mckenzie](https://github.com/archie-mckenzie)! - Add `@gt-grader/en-us` and move the scoring formula out of the core. Scores and findings for American spellings are unchanged. All English configurations now also recognize forms such as "learnt", "whilst" and "BST".
  - Import `enUS` and `issueLabels` from `@gt-grader/en-us`. `@gt-grader/en` now exports `en`, which holds only words that dialects share, and `defineEnglish` for adding a dialect's own. American words such as "utilize" and "faucet" are in `enUS`.
  - The core no longer estimates grades for languages it has no configuration for. The `Grader` constructor throws unless the selected language or the caller supplies `scoring.sentence`. In `gt-grader`, this affects every locale except `en-US` and `en`.
  - `new Grader({ locale: 'en' })` from `gt-grader` now selects US English.
  - `scoring.sentence` receives the text as a second argument. It replaces `scoring.adjustments` and the `LanguageScoring` type. List a language's sentence scorer in `blockLocal` to keep incremental edits.
  - Set `difficulty` on a language to enable its default sentence difficulty checks. In the core, `sentenceDifficulty` requires all three thresholds and `defaultDifficulty` is gone. Both keep their defaults in `gt-grader/plugins`.

## 0.0.0

Initial release.

- Configure `@gt-grader/core` with `enUS` and look up display text in `issueLabels` by the full issue type.
- Extend `enUS` with custom checks while keeping the original `english.*` issue names.
- Use `enUS.scoring.adjustments` and the nine matchers in `enUS.rules`. Import `@gt-grader/en/segmenter` for just sentence and word boundaries.
