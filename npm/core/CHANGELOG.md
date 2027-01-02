# @gt-grader/core

## 0.0.2

No changes in this release.

## 0.0.1

### Patch Changes

- [#5](https://github.com/generaltranslation/gt.page/pull/5) [`40d0fad`](https://github.com/generaltranslation/gt.page/commit/40d0fadfae794e86f42742817ff238f251573841) Thanks [@archie-mckenzie](https://github.com/archie-mckenzie)! - Inspect `grader.localeResolution` to see which language configuration matched. Use `localeAliases` to map tags such as `en-CA` to a configured locale.

  English grading now distinguishes “writes” from legal “writs” and uses spelling, grammar and context to reduce publishing and medical penalties for TypeScript and ICU in software documentation. Some scores and difficulty warnings can change. The 12-word minimum and scoring weights stay the same.

- [#5](https://github.com/generaltranslation/gt.page/pull/5) [`40d0fad`](https://github.com/generaltranslation/gt.page/commit/40d0fadfae794e86f42742817ff238f251573841) Thanks [@archie-mckenzie](https://github.com/archie-mckenzie)! - Add `opaque` ranges to `grade`, `gradeAsync` and editing sessions. Each range, such as inline code, counts as one word with a low, fixed cost. It can't end a sentence, and findings inside it are dropped. Plugins and scoring functions can recognize these words by `word.opaque`. `grade` and `gradeAsync` reject a second argument that isn't an options object, so use `texts.map((text) => grade(text))` in place of `texts.map(grade)`. `session.apply` keeps ranges in place as the text changes and takes `opaque` for new text.

- [#5](https://github.com/generaltranslation/gt.page/pull/5) [`40d0fad`](https://github.com/generaltranslation/gt.page/commit/40d0fadfae794e86f42742817ff238f251573841) Thanks [@archie-mckenzie](https://github.com/archie-mckenzie)! - Add `@gt-grader/en-us` and move the scoring formula out of the core. Scores and findings for American spellings are unchanged. All English configurations now also recognize forms such as "learnt", "whilst" and "BST".
  - Import `enUS` and `issueLabels` from `@gt-grader/en-us`. `@gt-grader/en` now exports `en`, which holds only words that dialects share, and `defineEnglish` for adding a dialect's own. American words such as "utilize" and "faucet" are in `enUS`.
  - The core no longer estimates grades for languages it has no configuration for. The `Grader` constructor throws unless the selected language or the caller supplies `scoring.sentence`. In `gt-grader`, this affects every locale except `en-US` and `en`.
  - `new Grader({ locale: 'en' })` from `gt-grader` now selects US English.
  - `scoring.sentence` receives the text as a second argument. It replaces `scoring.adjustments` and the `LanguageScoring` type. List a language's sentence scorer in `blockLocal` to keep incremental edits.
  - Set `difficulty` on a language to enable its default sentence difficulty checks. In the core, `sentenceDifficulty` requires all three thresholds and `defaultDifficulty` is gone. Both keep their defaults in `gt-grader/plugins`.

## 0.0.0

Initial release.

- Register language configurations on a grader or use native segmentation with structural scoring.
- Return typed findings from synchronous, asynchronous or batched plugins.
- Reuse analysis across edits, cancel obsolete work and retry failed inputs.
- Opt custom segmenters into incremental edits at line and sentence boundaries.
