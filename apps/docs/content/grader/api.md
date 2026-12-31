# API reference

Call `grade(text)` with the defaults or configure a `Grader` once and reuse it across documents.

## Usage

Import `grade` and `Grader` from `gt-grader` and plugin factories from `gt-grader/plugins`. To supply your own [language configuration](/grader/api#languages), import `Grader` from `@gt-grader/core` and call `grader.grade(text)` on the configured instance.

The default grader runs synchronously and locally. This example selects two plugins, starts the score at 1 and adds a point for each issue.

```ts
import { Grader } from 'gt-grader';
import { adverb, passive } from 'gt-grader/plugins';

const grader = new Grader({
  plugins: [passive(), adverb()],
  scoring: {
    document({ issues }) {
      return Math.min(18, 1 + issues.length);
    },
  },
});

const result = grader.grade('The report was quickly reviewed.');
// {
//   score: 3,
//   counts: { letters: 27, words: 5, sentences: 1 },
//   issues: [
//     { type: 'english.passive', range: { start: 11, end: 31 } },
//     { type: 'english.adverb', range: { start: 15, end: 22 } }
//   ]
// }
```

## TypeScript imports

| Import              | Types                                                                                                         |
| ------------------- | ------------------------------------------------------------------------------------------------------------- |
| `gt-grader`         | `GradeOptions`, `GraderOptions`, `LocaleResolution`, `ReadabilityResult`, `GradingSession`, `SessionSnapshot` |
| `gt-grader/plugins` | `Plugin`, `PluginContext`, `Issue`, `DifficultyOptions`                                                       |

Both paths come with `gt-grader`. If you need more specific annotations, install `@gt-grader/core` for `Counts`, `TextRange`, `GraderScoring`, `SessionOptions`, `Scope`, `SyncPlugin`, `AsyncPlugin` and `BatchPlugin`.

## Parameters

The grading methods take a plain text string and optional [opaque ranges](/grader/api#inline-code). Pass all other settings to `new Grader(options)`. Import `GraderOptions` from `gt-grader` to type a reusable configuration. TypeScript infers the scoring callbacks from the plugins you select.

| Option          | Default         | Purpose                                                                                                |
| --------------- | --------------- | ------------------------------------------------------------------------------------------------------ |
| `locale`        | `'en-US'`       | Input language                                                                                         |
| `localeAliases` | None            | Map additional tags to [configured languages](/grader/api#languages)                                   |
| `segmenter`     | Locale default  | Word and sentence boundaries                                                                           |
| `plugins`       | Locale defaults | [Select plugins](/grader/checks#select-checks) or [write your own](/grader/checks#add-a-custom-plugin) |
| `scoring`       | Locale default  | Replace sentence scoring, document scoring or both                                                     |

An explicit `plugins` array replaces the defaults. Use `plugins: []` to get a score and counts without findings.

## Inline code

Pass `opaque` ranges to read inline code, product names or placeholders as single words. The grader takes plain text, so your Markdown parser or editor supplies the ranges.

```ts
import { grade } from 'gt-grader';

const text = 'We utilize parse.utilize() here.';
const start = text.indexOf('parse');
const end = text.indexOf(' here');

const { counts, issues } = grade(text, { opaque: [{ start, end }] });
counts.words; // 4
issues; // [{ type: 'english.complex', range: { start: 3, end: 10 } }]
```

Each range has the same low reading cost, whatever it contains. It can't end a sentence, and the grader drops any finding that lies entirely inside it. A finding can still span a range. Letters or digits that touch a range join its word, as in the plural “`id`s”.

- Use nonempty, ordered, nonoverlapping UTF-16 ranges with an exclusive end. Invalid ranges throw.
- `grade`, `gradeAsync` and `session.update` take the same options. Each `update` replaces all the ranges.
- `session.apply` moves existing ranges as the text changes. Pass `opaque` with offsets relative to `insert` to mark new text. If you omit it, text typed inside a range joins that range.
- `counts.letters` and the plugin `text` still cover the original document. Words from these ranges have `opaque: true`, and plugins with `scope: 'word'` skip them.
- A custom segmenter receives a short placeholder in place of each range. The grader maps its spans back to the original text.

Import the `GradeOptions` type from `gt-grader` to type these options.

## Plugin options

Import `definePlugin` from `gt-grader/plugins`. In TypeScript, `definePlugin<Issues>()` takes a type argument mapping local issue codes to their data shapes. The same module exports `Issue<Issues>` for a plugin’s local findings, `PluginContext<'sentence'>` for a sentence handler’s input and `Plugin` for synchronous, asynchronous or batched plugins. Use `DifficultyOptions` to configure `sentenceDifficulty`. See the [plugin examples](/grader/checks#add-a-custom-plugin) for complete definitions.

| Option         | Purpose                                                                                                |
| -------------- | ------------------------------------------------------------------------------------------------------ |
| `name`         | Unique name without dots. The name `scoring` is reserved                                               |
| `mode`         | `'sync'` for local results or `'async'` for a promise                                                  |
| `scope`        | `'word'`, `'sentence'`, `'paragraph'`, `'document'` or a [custom scope](/grader/checks#choose-a-scope) |
| `run(context)` | Return an iterable of local findings, or a promise for one in async mode                               |
| `cache`        | Allow sessions to reuse results for matching inputs. Defaults to `true`                                |
| `cacheVersion` | A version string. A change refreshes this plugin on the next update or edit                            |
| `debounce`     | Async only. Delay new work while typing, in milliseconds                                               |
| `concurrency`  | Async only. Maximum simultaneous requests from this plugin within the shared session limit             |

An async plugin can supply `batchSize` and `runBatch({ texts, locale, signal })` in place of `run`. Return a promise for one iterable of issues per input, in order.

## Scoring

The grader shares sentence scores with plugins and validates and sorts findings before calling the document scorer. The scorer can use these findings without rerunning any plugins.

- `scoring.sentence(sentence, text)` receives `start`, `end` and a `words` array, followed by the document text. Each word includes its original offsets and normalized `form`. You can supply a sentence scorer alone and keep the default word-weighted document average.
- `scoring.document(context)` receives `text`, `locale`, `counts`, `sentences` and the `issues` array from the plugins it depends on. Use `context.counts.sentences` for the total and `context.sentences` for the array of sentences with their unrounded scores. The default formula ignores issues.

Both functions return finite numbers from 1 to 18. The grader rounds the document score once. For text without words, the grader returns 0 without calling the scoring functions. Plugins can still report issues.

For example, you can score sentences by length and use the highest score for the document. This grader still reports issues, but its formula ignores them.

```ts
import { Grader } from 'gt-grader';

const grader = new Grader({
  scoring: {
    sentence({ words }) {
      return Math.min(18, 1 + words.length / 2);
    },
    document({ sentences }) {
      return sentences.reduce((max, s) => Math.max(max, s.score), 1);
    },
  },
});

grader.grade('Wait. The letter was written by Sam.').score; // 4
```

## Asynchronous grading

Each call to `grade(text)`, `grader.grade(text)` or `grader.gradeAsync(text)` starts fresh. When you register [asynchronous plugins](/grader/checks#asynchronous-plugins), TypeScript disallows `grader.grade(text)` and JavaScript throws if you call it. Use `await grader.gradeAsync(text)` to skip debounce delays and wait for all plugins. The promise resolves to the [usual result](/grader/api#returns) or rejects on failure.

The default score is independent of asynchronous plugins. A custom `scoring.document` receives all synchronous findings and, by default, waits for all asynchronous findings. Set `scoring.dependsOn` to an array of async plugin names to use just those async findings. An empty array lets the scorer run immediately. All successful plugins still contribute to the returned `issues`.

## Editing sessions

Create one session per document with `grader.createSession(options)`. A session reuses plugin results across edits. See the [working example](/grader/checks#grade-as-you-type).

| Method                                | Behavior                                                                                                                                 |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `session.update(text, options)`       | Replace the document and return an immediate snapshot.                                                                                   |
| `session.apply({ from, to, insert })` | Replace the UTF-16 range `[from, to)` in the current text and return an immediate snapshot. Accepts [`opaque`](/grader/api#inline-code). |
| `session.subscribe(listener)`         | Receive snapshots on edits and as async results arrive. Returns an unsubscribe function.                                                 |
| `session.retryFailed()`               | Reschedule only failed async inputs and return a snapshot for the same revision.                                                         |
| `await session.flush()`               | Skip remaining debounce delays and wait for the latest snapshot with no pending work.                                                    |
| `session.dispose()`                   | Abort outstanding work, clear the cache and remove listeners.                                                                            |

Each `SessionSnapshot` contains `revision`, `result`, `pending` and `errors`. The revision advances on edits. Later snapshots for the same revision add findings or errors. `pending` lists async plugin names. If async work fails, inspect `errors` for `{ plugin, message }` entries. Successful findings remain available. To recover after a service interruption, call `session.retryFailed()` and then `await session.flush()`. This preserves successful results and work in progress.

A listener failure does not interrupt other subscribers or appear in the grading errors. Pass `onListenerError(cause)` in the session options to handle it separately.

A session can report the default score immediately. For a custom document scorer, `result.score` is `null` while required plugins are pending or if one fails. The scorer runs once when its dependencies succeed. Unrelated completions leave the score unchanged. If the document scorer throws, `errors` includes an entry with `plugin: 'scoring'` and the score remains `null`. Text without words still scores 0.

Choose `concurrency` to limit simultaneous requests across plugins (default 4). The `historyBytes` option sets the estimated budget for inactive units (default 8 MiB). Set it to 0 to keep only active units. Import `GradingSession` and `SessionSnapshot` from `gt-grader` to type the session and its updates.

## Languages

`gt-grader` includes only US English. The default `en-US`, equivalent spellings such as `EN-us` and plain `en` select the same configuration. For any other tag, including `en-GB`, the constructor throws unless you supply `scoring.sentence`. With your own formula, the grader uses native word and sentence boundaries and only the plugins you list.

Read `grader.localeResolution` to see which configuration a grader selected. The frozen object records the original `requested` tag (or `null` when omitted), the canonical `locale` used by callbacks and the matched `language` tag. If no configuration matched and the grader relies on your own formula, `language` is `null`.

Use `localeAliases` to grade other tags as US English. Alias keys must be unique after canonicalization. Each must point directly to a registered locale and leave registered tags unchanged.

```ts
import { Grader } from 'gt-grader';

const grader = new Grader({
  locale: 'en-CA',
  localeAliases: { 'en-CA': 'en-US' },
});
grader.localeResolution;
// { requested: 'en-CA', locale: 'en-US', language: 'en-US' }
```

The `Grader` from `@gt-grader/core` accepts an additional `languages` option. Pass an array of language configurations. Each grader uses the first configuration by default. An explicit `locale` selects an exact canonical tag. With no matching configuration, core requires your own `segmenter` and `scoring.sentence`.

For direct access to `enUS` and its components, run `npm install @gt-grader/core @gt-grader/en-us`. Use matching versions of both packages.

```ts
import { enUS } from '@gt-grader/en-us';
import { Grader } from '@gt-grader/core';

const grader = new Grader({ languages: [enUS] });
grader.grade('The letter was written by Sam.');
```

Use `defineLanguage` from `@gt-grader/core` to combine a locale tag with a segmenter, word normalization, scoring functions and named sentence rules. Language configurations use the same `scoring.sentence(sentence, text)` and `scoring.document(context)` callbacks as the grader. Set `difficulty` to `{ hard, veryHard, minWords }` to enable the default sentence difficulty checks. Separate locales can share any of these functions. Custom rule names must be nonblank and contain no dots. The default checks reserve the full codes `difficulty.hard` and `difficulty.veryHard`. A rule named `hard` can emit `language.hard`. A new rule named `probe` produces `language.probe`. When you extend `enUS` with `{ ...enUS, rules: { ...enUS.rules, probe } }`, the original rules retain their `english.` prefix.

Access English rules through `enUS.rules`, for example `enUS.rules.passive`. The English formula is available as `enUS.scoring.sentence`. To support another dialect of English, use `defineEnglish` from `@gt-grader/en`. For word and sentence boundaries alone, import `segment`, `normalizeWord` and the `Sentence` and `Word` types from `@gt-grader/en/segmenter`.

Import the `Segmenter`, `SentenceSpan` and `WordSpan` types from `@gt-grader/core` to write a custom splitter. A splitter receives text and a locale and returns an iterable of sentence spans. Each sentence includes its start and end offsets and an iterable of word spans. If the splitter can process lines independently, use `defineSegmenter` from the same package to enable incremental segmentation.

## Returns

`grade(text)` and `grader.grade(text)` return `{ score, counts, issues }`. `grader.gradeAsync(text)` resolves to the same shape. Import `ReadabilityResult` from `gt-grader` for a completed result. Use `ReadabilityResult['counts']` for the totals or `ReturnType<typeof grader.grade>` to preserve the exact issue types of a configured synchronous grader.

| Field              | Meaning                                              |
| ------------------ | ---------------------------------------------------- |
| `score`            | Difficulty from 1 to 18, or 0 for text without words |
| `counts.letters`   | Unicode letters counted after NFC normalization      |
| `counts.words`     | Word count, including numbers                        |
| `counts.sentences` | Count of sentences containing at least one word      |
| `issues`           | Array of `{ type, range, data? }` findings           |

With default scoring, higher scores indicate harder prose. Each finding uses UTF-16 offsets into the original string. Pass them to `text.slice(range.start, range.end)` to get the flagged words. Ranges can overlap. The grader sorts them by start offset, longest first for ties.

Each custom plugin returns a local type. The grader prefixes it with the plugin name, so `glossary` returning `jargon` produces `glossary.jargon`. Narrowing by `issue.type` in TypeScript gives you access to the [data declared for that issue](/grader/checks#asynchronous-plugins).

For built-in issues, use the full type, such as `english.passive` or `difficulty.hard`, to look up the display name in `issueLabels`.

```ts
import { issueLabels } from '@gt-grader/en-us';
import { grade } from 'gt-grader';

for (const issue of grade('The letter was written by Sam.').issues) {
  console.log(issueLabels[issue.type]); // Passive voice
}
```

## Version compatibility

From 0.1.0, patch releases keep the public imports, issue codes, result fields and UTF-16 offset conventions stable. Fixes can change individual matches or scores. Until then, any 0.0.x release can break compatibility, with migration notes in the changelog. During later 0.x versions, intentional scoring or threshold changes and breaking API changes require at least a minor release with migration notes. For reproducible results, pin both the package and runtime versions.

Default scores are estimates of relative difficulty. They have no established correspondence to US school grades or reader comprehension.
