# gt-grader

`Grader` estimates reading difficulty and finds writing issues. The default grader uses US English and 10 built-in checks. The adverb check is [off by default](#english-writing-plugins). It runs synchronously and locally with no runtime dependencies or network calls.

```sh
npm install gt-grader
```

```ts
import { Grader } from 'gt-grader';

const grader = new Grader();
const text = 'The report was quickly reviewed by the committee.';
const result = grader.grade(text);
// {
//   score: 6,
//   counts: { letters: 41, words: 8, sentences: 1 },
//   issues: [{ type: 'english.passive', range: { start: 11, end: 31 } }]
// }

for (const { type, range } of result.issues) {
  console.log(type, text.slice(range.start, range.end));
}
```

Use `grade(text)` for the defaults. To customize grading, pass options to `new Grader(options)` and reuse the instance across documents. An unconfigured [locale](#input-language) throws unless you supply its scoring. Use `grader.grade(text)` for synchronous plugins and `await grader.gradeAsync(text)` for asynchronous ones. Each call starts fresh. For live editing, [create a session](#grading-an-editable-document) to reuse work between revisions.

## Public imports

| Import                    | Use it for                                                                                                                          |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `gt-grader`               | `grade`, `Grader`, `GradeOptions`, `GraderOptions`, `LocaleResolution`, `ReadabilityResult`, `GradingSession` and `SessionSnapshot` |
| `gt-grader/plugins`       | `definePlugin`, `passages`, defaults, factories and the `Plugin`, `PluginContext`, `Issue` and `DifficultyOptions` types            |
| `@gt-grader/core`         | Language-independent `Grader`, `defineLanguage`, `defineSegmenter` and custom plugin APIs                                           |
| `@gt-grader/en-us`        | The `enUS` configuration and `issueLabels`                                                                                          |
| `@gt-grader/en`           | The dialect-neutral `en` and `defineEnglish`                                                                                        |
| `@gt-grader/en/segmenter` | English `segment`, `normalizeWord` and the `Sentence` and `Word` types                                                              |

The first two imports come with `gt-grader`. Install the scoped packages separately to use their APIs. For explicit annotations, `@gt-grader/core` also exports `Counts`, `TextRange`, `GraderScoring`, `SessionOptions`, `Scope`, `SyncPlugin`, `AsyncPlugin` and `BatchPlugin`.

## Scoring a document from its issues

Configure plugins and scoring on the grader. This example starts at 1 and adds one point per finding, up to 18. The passive phrase and the adverb each count once, even though they overlap.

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

The grader shares one analysis across the scoring functions and plugins. You can replace either scoring function independently. TypeScript infers the scoring callbacks from your plugins. For a reusable scoring object, you can use `GraderOptions['scoring']`.

1. `scoring.sentence(sentence, text)` runs once per sentence with words. It receives the sentence's original `start` and `end` offsets and its `words` array, followed by the document text. Omit it to use the locale's sentence formula.
2. A plugin with `scope: 'document'` receives a read-only analysis of the document, including `text`, `locale`, `counts` and `sentences`. Read the totals from `counts.letters`, `counts.words` and `counts.sentences`. Each entry in `sentences` includes its unrounded `score`. Choose a [smaller scope](#choosing-a-scope) to process one word, sentence, paragraph or passage at a time.
3. The grader validates and sorts findings before calling `scoring.document(context)` once. The read-only context includes the analysis and the `issues` from synchronous plugins and any asynchronous plugins the scorer depends on. The default English formula averages sentence scores by word count and ignores issues.

Both scoring functions must return finite numbers from 1 to 18. The grader rounds the final score to a whole number. When the text contains no words, the grader returns 0 without calling either scoring function. Plugins can still flag punctuation or other text.

## Choosing a segmenter

`en-US` uses `@gt-grader/en/segmenter` by default. Other locales have no default, so the constructor throws unless you supply a `segmenter`.

To supply another algorithm, pass a synchronous function. Install `@gt-grader/core` for the `Segmenter`, `SentenceSpan` and `WordSpan` types used to describe the splitter. This example treats each line of a transcript as one sentence and counts runs of letters and numbers as words.

```ts
import { Grader } from 'gt-grader';
import type { Segmenter } from '@gt-grader/core';

const transcript: Segmenter = function* (text) {
  for (const line of text.matchAll(/\S[^\r\n]*/gu)) {
    const start = line.index;
    const end = start + line[0].trimEnd().length;
    const words = Array.from(
      line[0].matchAll(/[\p{L}\p{M}\p{N}]+/gu),
      (match) => {
        const from = start + match.index;
        return { start: from, end: from + match[0].length };
      }
    );
    yield { start, end, words };
  }
};

const grader = new Grader({ segmenter: transcript });
grader.grade('Wait. Stay.\nGo!').counts.sentences; // 2
```

A plain function receives the original text and canonical locale once per document, including empty input. Return an array or other synchronous iterable of `SentenceSpan` objects. Each sentence supplies an iterable of `WordSpan` objects. The `segment` function from `@gt-grader/en/segmenter` also works directly as a callback.

- Use nonempty, ordered, nonoverlapping ranges at each level. Both sentence and word offsets are absolute UTF-16 indices into the document, with an exclusive end. Words must fit inside their sentence. Invalid ranges and split surrogate pairs throw.
- The callback controls line breaks and sentence trimming. The grader skips sentences without words. It derives each word's lowercase, NFC-normalized form from its range unless you supply a nonblank `form` for scoring and matching.
- Changing boundaries can change counts, scores and issue ranges. The locale still controls vocabulary and writing checks. The letter count always covers the original document.

## Skipping inline code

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

## Choosing plugins

Omit `plugins` to use the locale defaults. An explicit array replaces the defaults. Use `plugins: []` for scoring alone, or spread `defaultPlugins` to extend the US English set. Explicit plugins run for any locale.

Use `definePlugin<Issues>()` to map local issue types to their data shapes in TypeScript. Use `null` for a finding without data. Choose a unique `name` without dots. The name `scoring` is reserved. Use local issue names without dots. Select a `scope` and set `mode: 'sync'` to return findings immediately.

This plugin flags exclamation marks in each sentence. The grader prepends the plugin name and translates the range into document offsets.

```ts
import { Grader } from 'gt-grader';
import { defaultPlugins, definePlugin, type Issue } from 'gt-grader/plugins';

type Emphasis = { exclamation: null };

const emphasis = definePlugin<Emphasis>()({
  name: 'emphasis',
  mode: 'sync',
  scope: 'sentence',
  *run({ text }): Iterable<Issue<Emphasis>> {
    for (const match of text.matchAll(/!/g)) {
      const start = match.index;
      yield { type: 'exclamation', range: { start, end: start + 1 } };
    }
  },
});

const grader = new Grader({ plugins: [...defaultPlugins, emphasis] });
grader.grade('We left. Go!').issues;
// [{ type: 'emphasis.exclamation', range: { start: 11, end: 12 } }]
```

Return an array or any synchronous iterable of issues. For no matches, return `[]` or yield nothing. A plugin can declare multiple issue types. TypeScript checks the `data` field against the shape for each type. Use plain JSON objects for `data`. The grader copies and freezes the data before caching it.

Import `Issue`, `PluginContext` and `Plugin` from `gt-grader/plugins`. Use `Issue<Emphasis>` for a local finding and `PluginContext<'sentence'>` for the input to a separate sentence handler. The `Plugin` type covers synchronous, asynchronous and batched plugins. When you use `definePlugin`, TypeScript preserves the literal plugin name and infers the context from `scope`.

### Choosing a scope

Choose the smallest unit that provides all the context your plugin needs. The grader calls `run` with a read-only context that includes the unit’s exact `text`, the canonical `locale` and the unit’s entire `range`, from 0 to `text.length`.

| Scope           | Additional context                                        |
| --------------- | --------------------------------------------------------- |
| `'word'`        | `word`, including its normalized `form`                   |
| `'sentence'`    | `sentence` with its words and unrounded score             |
| `'paragraph'`   | `counts` and scored `sentences` for a nonempty line       |
| `'document'`    | `counts` and scored `sentences` for the whole input       |
| Custom function | `counts` and scored `sentences` for each selected passage |

A custom `scope(analysis)` function receives the full document analysis and returns a synchronous iterable of nonempty, absolute `{ start, end }` ranges. The grader calls the plugin on each selected slice.

Return ranges **relative to the unit**. Use inclusive starts and exclusive ends in UTF-16 units, as in `text.slice(range.start, range.end)`. For example, a word plugin flags all of “utilize” with `{ start: 0, end: 7 }`. In “We utilize it.” the grader returns `{ start: 3, end: 10 }`. A range must be nonempty, stay within the unit and preserve surrogate pairs.

### Asynchronous plugins

Set `mode: 'async'` and return a promise for an iterable of findings from `run`. The context also includes an `AbortSignal`. Pass `signal` to cancellable operations such as `fetch`. Check the shape of external responses before converting them into typed issues.

This example simulates a glossary lookup locally. It mixes a synchronous check with an asynchronous plugin that supplies a replacement. The score depends on the glossary.

```ts
import { Grader } from 'gt-grader';
import { definePlugin, passive } from 'gt-grader/plugins';

const glossary = definePlugin<{
  jargon: { replacement: string };
}>()({
  name: 'glossary',
  mode: 'async',
  scope: 'word',
  debounce: 150,
  concurrency: 2,
  async run({ word, range, signal }) {
    const replacement = await Promise.resolve(
      word.form === 'utilize' ? 'use' : undefined
    );
    signal.throwIfAborted();
    if (!replacement) return [];
    return [{ type: 'jargon' as const, range, data: { replacement } }];
  },
});

const grader = new Grader({
  plugins: [passive(), glossary],
  scoring: {
    dependsOn: ['glossary'],
    document: ({ issues }) => Math.min(18, 1 + issues.length),
  },
});

const result = await grader.gradeAsync('We utilize it.');
result.score; // 2
for (const issue of result.issues) {
  if (issue.type === 'glossary.jargon') {
    issue.data.replacement; // 'use'
    issue.range; // { start: 3, end: 10 }
  }
}
```

If any plugin is asynchronous, TypeScript disallows `grader.grade(text)` and JavaScript throws if you call it. `gradeAsync` skips the debounce delay, waits for all plugins and rejects on failure. Both methods produce the same result shape on success and retain no document history between calls.

### Review a passage with a service

This browser plugin sends each passage to your app’s `/api/review` endpoint. Keep service credentials on the server and tell users which text leaves their device. The example expects a JSON response such as `{ "confidence": 0.94, "model": "v2" }` and flags the whole passage at a threshold you choose.

```ts
import { Grader } from 'gt-grader';
import { definePlugin, passages } from 'gt-grader/plugins';

const review = definePlugin<{
  possibleAI: { confidence: number; model: string };
}>()({
  name: 'review',
  mode: 'async',
  scope: passages({ minWords: 50, targetWords: 150 }),
  debounce: 1500,
  concurrency: 2,
  async run({ text, range, signal }) {
    const response = await fetch('/api/review', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
      signal,
    });
    if (!response.ok) {
      throw new Error(`Review failed (HTTP ${response.status})`);
    }

    const result: unknown = await response.json();
    if (
      !result ||
      typeof result !== 'object' ||
      !('confidence' in result) ||
      typeof result.confidence !== 'number' ||
      !Number.isFinite(result.confidence) ||
      result.confidence < 0 ||
      result.confidence > 1 ||
      !('model' in result) ||
      typeof result.model !== 'string'
    ) {
      throw new Error('Invalid review response');
    }

    const { confidence, model } = result;
    if (confidence < 0.9) return [];
    return [
      { type: 'possibleAI' as const, range, data: { confidence, model } },
    ];
  },
});

const reviewer = new Grader({ plugins: [review] });
```

Pass `signal` through to `fetch` so the session can cancel obsolete requests. A confidence value is a model estimate. The grader makes no independent judgment about authorship.

### Grouping passages and batching requests

`passages()` groups complete sentences, prefers paragraph breaks and merges a short final passage into its predecessor. With the default 50-word minimum and 150-word target, a document under 50 words produces no units. Share one scope function across plugins to compute the boundaries once.

With default scoring, both the bundled grader and `@gt-grader/core` can reanalyze just the edited region for word, sentence, paragraph and built-in passage scopes. Pass `passages(...)` directly. A word count or sentence boundary change can shift later passages until all configured sizes agree on where to resume.

The native splitter can restart at line breaks. The US English splitter also supports edits inside long lines. To opt in a custom splitter, import `defineSegmenter` from `@gt-grader/core` and use `defineSegmenter(split)` when each line is independent. If the splitter can also restart at a confirmed sentence boundary after a space, supply its maximum lookahead as `defineSegmenter(split, { words, codeUnits })`. Both bounds must hold. Fragment offsets start at zero and the grader translates findings back to the document.

Plain custom splitters, custom sentence or document scorers, document plugins, custom scopes and `cache: false` require full analysis. Cached plugins still reuse results for matching inputs. Language rules, rule compilers and scoring adjustments can also require full analysis. List only callbacks that work on fragments in the language’s `blockLocal` array.

For a service that accepts multiple inputs, set `batchSize` and implement `runBatch` in place of `run`. This local example flags a placeholder in each passage.

```ts
import { definePlugin, passages } from 'gt-grader/plugins';

const placeholders = definePlugin<{ placeholder: null }>()({
  name: 'placeholders',
  mode: 'async',
  scope: passages(),
  batchSize: 8,
  async runBatch({ texts, signal }) {
    signal.throwIfAborted();
    return texts.map((text) => {
      const start = text.indexOf('TODO');
      if (start < 0) return [];
      return [
        { type: 'placeholder' as const, range: { start, end: start + 4 } },
      ];
    });
  },
});
```

Return one list of relative issues per input in order. A session drops obsolete inputs before dispatch. If a batch is already in flight, it ignores obsolete results and aborts the request when all inputs disappear. Concurrency limits count requests, including batches.

## Grading an editable document

Create one session per open document. Use the grader from the [glossary example](#asynchronous-plugins). A single lookup within this session covers “utilize” in both revisions, even though the edit moves the word two characters to the right.

```ts
const session = grader.createSession({
  onListenerError: (cause) => console.error('Preview failed', cause),
});
const unsubscribe = session.subscribe(({ revision, pending }) => {
  console.log(revision, pending);
});

try {
  const draft = session.update('We utilize it.');
  draft.pending; // ['glossary']
  draft.result.score; // null

  session.apply({ from: 0, to: 2, insert: 'They' });
  const done = await session.flush();
  done.errors; // []
  done.result.score; // 2
  done.result.issues[0]?.type; // 'glossary.jargon'
  done.result.issues[0]?.range; // { start: 5, end: 12 }
} finally {
  unsubscribe();
  session.dispose();
}
```

### Retry failed requests

If a request fails, the session reports the failure in `errors`. For the review service above, start a session with `reviewer.createSession()` and pass it to this function when the user chooses Retry.

```ts
import type { GradingSession, ReadabilityResult } from 'gt-grader';

type Finding = ReadabilityResult['issues'][number];

async function retry<I extends Finding>(session: GradingSession<I>) {
  session.retryFailed();
  const { result, errors } = await session.flush();
  for (const { plugin, message } of errors) console.warn(plugin, message);
  return result;
}
```

`retryFailed()` returns an immediate snapshot for the current revision and schedules only the failed async inputs. Successful results and requests in progress are reused. `flush()` skips any remaining debounce delay and resolves with the settled snapshot.

### Session behavior

- `update(text)` replaces the entire text. `apply({ from, to, insert })` replaces the half-open UTF-16 range `[from, to)` in the current text. Both return an immediate `SessionSnapshot` with `revision`, `result`, `pending` plugin names and `errors`.
- `subscribe(listener)` publishes local results on edits and further snapshots as asynchronous results arrive. The same revision can have several snapshots. `flush()` skips remaining debounce delays and waits for the session to settle. Async failures appear as `{ plugin, message }` entries in `errors` alongside successful findings. A listener that throws cannot interrupt other listeners. Pass `onListenerError(cause)` to `createSession` to handle listener failures separately.
- The default document score is available immediately. A custom `scoring.document` waits for all async plugins unless you set `scoring.dependsOn` to a list of async plugin names. Use `[]` for synchronous findings only. Other findings still appear in `result.issues`. The score is `null` while a required plugin is pending or if it fails. If the document scorer throws, the score stays `null` and `errors` includes an entry with `plugin: 'scoring'`. No scoring callback reruns as unrelated results arrive.
- Set a plugin’s `debounce` in milliseconds to delay new work while typing. Use `createSession({ concurrency: 4 })` to control the shared limit, which defaults to four concurrent requests. A plugin can set its own lower `concurrency` limit.
- By default, a session reuses matching units, including empty findings and work in progress. A result follows its text when the text moves. Set `cache: false` to opt out of reusing a plugin’s results. To switch models in an open session, supply a getter such as `get cacheVersion() { return model.id; }`. When the value changes, the next `update` or `apply` refreshes that plugin’s results, even for unchanged text. Separate sessions and one-off grading calls have independent caches. Inactive units share an estimated 8 MiB history budget for undo. Set `historyBytes: 0` in `createSession` to disable inactive history.
- When the last occurrence disappears, the session cancels outstanding work for it and ignores late replies. Honor `signal` in async plugins. Call `dispose()` when the document closes to cancel requests, release cached data and remove listeners.

## Languages

### Input language

`gt-grader` ships one configuration, `en-US`. Omitting `locale` selects it. Matching uses the complete tag returned by `Intl.getCanonicalLocales`. For example, `EN-us` selects `en-US`. Plain `en` also selects it. Regional tags such as `en-GB` have no configuration here.

For any other locale, the constructor throws unless you supply a [`segmenter`](#choosing-a-segmenter) and `scoring.sentence`, because neither the English boundaries nor the formula carry over to other languages. The grader then runs only the plugins you list. They receive the requested canonical tag. Only `en-US` has been evaluated here.

Read `grader.localeResolution` to see which configuration a grader selected. To grade another tag as US English, map it explicitly.

```ts
import { Grader } from 'gt-grader';

new Grader({ locale: 'en' }).localeResolution;
// { requested: 'en', locale: 'en-US', language: 'en-US' }

const grader = new Grader({
  locale: 'en-CA',
  localeAliases: { 'en-CA': 'en-US' },
});
grader.localeResolution;
// { requested: 'en-CA', locale: 'en-US', language: 'en-US' }
grader.grade('The file was quickly deleted by the editor.').score; // 6
```

The frozen `LocaleResolution` records the original `requested` tag (or `null` when omitted), the canonical `locale` passed to callbacks, and the matched `language` tag. If no configuration matched, `language` is `null` and the grader relies on your own `scoring.sentence`. Native segmentation may resolve its own locale independently.

Alias keys and values are canonicalized. Each alias must name a registered target directly. Duplicate keys after canonicalization, conflicts with registered tags and missing targets throw. An alias for `en-CA` leaves `en-GB` independent.

### Providing languages to the core

`@gt-grader/core` ships no language data. The core `Grader` accepts one extra constructor option, `languages`. Pass an array of configurations to register them on that instance. The first configuration supplies the default locale. With no configurations, the default tag is `und` (undetermined) and you must supply `scoring.sentence`. Duplicate canonical tags throw.

Run `npm install @gt-grader/core @gt-grader/en-us` to compose your own grader from the two packages. Default grading with `gt-grader` needs no other package.

```ts
import { enUS } from '@gt-grader/en-us';
import { Grader, defineLanguage } from '@gt-grader/core';

// Use the same US English configuration as the default grader.
const standard = new Grader({ languages: [enUS] });

// Share the segmenter, scoring and one check in a separate grader.
const editing = defineLanguage({
  locale: enUS.locale,
  segmenter: enUS.segmenter,
  scoring: enUS.scoring,
  rules: { passive: enUS.rules.passive },
});
const focused = new Grader({ languages: [editing] });
focused.grade('It was quickly reviewed.').issues;
// [{ type: 'language.passive', range: { start: 3, end: 23 } }]
```

For another locale, define a configuration in your application and pass it in `languages`. Each configuration chooses its own functions. Reuse a segmenter, import individual rules or spread a shared rules object. A locale never inherits another locale's rules automatically. The following options belong to a language configuration.

- `segmenter` supplies sentence and word spans. The grader's `segmenter` option overrides it. `normalizeWord(token, locale)` supplies a matching form for words without an explicit `form`.
- By default, each function in `rules` receives the original text and one sentence with normalized words. Return an iterable of absolute UTF-16 ranges inside that sentence. Custom rule names must be nonblank and contain no dots. The default checks reserve the full codes `difficulty.hard` and `difficulty.veryHard`. A rule named `hard` can emit `language.hard`. A new rule named `probe` produces `language.probe`. When you extend `enUS` with `{ ...enUS, rules: { ...enUS.rules, probe } }`, the original rules retain their `english.` prefix. An explicit `plugins` list replaces the language’s default rules and sentence difficulty plugin.
- `scoring.sentence(sentence, text)` grades each sentence. A language needs one unless the grader supplies it. `scoring.document(context)` optionally replaces the average weighted by word count and receives the scored sentences and validated issues. These two callbacks follow the same contract as the [grader’s scoring functions](#scoring-a-document-from-its-issues). A grader can override either language callback independently.
- `difficulty` sets the `hard`, `veryHard` and `minWords` thresholds for the default sentence difficulty checks. Omit it to leave them off.

To support another dialect of English, use `defineEnglish` from `@gt-grader/en` to add its words to the shared configuration. Its formula has only been evaluated on US English.

### Display language

Use stable `type` codes in application logic. For US English display text, import the read-only `issueLabels` lookup from `@gt-grader/en-us`. Each key matches a full built-in issue type, such as `english.passive` or `difficulty.hard`. Supply your own labels for custom checks.

```ts
import { issueLabels } from '@gt-grader/en-us';
import { grade } from 'gt-grader';

const { issues } = grade('It was quickly reviewed.');
issues.map((issue) => issueLabels[issue.type]); // ['Passive voice']
```

## Contract

The synchronous methods return `{ score, counts, issues }`. `gradeAsync` resolves to the same shape. Import `ReadabilityResult` from `gt-grader` for a completed result. Use `ReadabilityResult['counts']` for the totals.

- `score` is a whole number on a 1–18 scale. Zero means there are no words. With the default algorithm, a higher score means harder prose. The weights are hand-set and have not been calibrated against US school grades or reader comprehension.
- `counts.letters` counts Unicode letter code points after NFC normalization.
- `counts.words` counts tokens, including numbers. With the default English splitter, contractions, hyphenated compounds, decimals, email addresses and recognized URLs count as single tokens. Emoji and punctuation alone contribute no words.
- `counts.sentences` counts segments with at least one word. With either built-in segmenter, each line starts fresh, including CRLF and Unicode line separators. Within a line, the default English splitter uses surrounding words and punctuation to handle initials, abbreviations, lists, quotes and dialogue attribution. It normalizes tokens for matching while keeping offsets in the original string.
- `issues` contains findings with a qualified `type`, a `range` and any declared `data`. Ranges are sorted by start, then longest first. They can overlap. Exact ties preserve plugin order. Offsets are inclusive at the start and exclusive at the end, in UTF-16 units just like `String.prototype.slice`.

### Sentence difficulty

The `sentenceDifficulty` factory creates a plugin named `difficulty`. It flags sentences with at least 12 words by default. Rounded sentence scores of 10–13 trigger `difficulty.hard` and 14–18 trigger `difficulty.veryHard`. This example changes the ranges to 8–10 and 11–18.

```ts
import { Grader } from 'gt-grader';
import { sentenceDifficulty } from 'gt-grader/plugins';

const grader = new Grader({
  plugins: [sentenceDifficulty({ hard: 8, veryHard: 11 })],
});
const text =
  'The museum will offer free admission to all visitors on Saturday morning.';
grader.grade(text).issues;
// [{ type: 'difficulty.hard', range: { start: 0, end: 73 } }]
```

Import the `DifficultyOptions` type and the frozen `defaultDifficulty` object from `gt-grader/plugins`. Each option defaults independently to its value in `{ hard: 10, veryHard: 14, minWords: 12 }`. Use integer thresholds satisfying `1 <= hard < veryHard <= 18` and a positive integer for `minWords`.

A difficult sentence gets one finding covering its trimmed range, including terminal punctuation. Shorter sentences still count toward the default document score.

### English writing plugins

Import individual factories from `gt-grader/plugins`. For example, `passive()` produces `english.passive`. The available factories are `passive`, `adverb`, `intensifier`, `qualifier`, `filler`, `complex`, `weakVerbUse`, `hiddenAction` and `negativeOrIndirect`. They use local phrase and verb context. For example, “has written” and “has been written” differ, as do “a weekly report” and “it arrives weekly.” Editorial suggestions can be wrong, especially for participles that double as adjectives.

The default checks flag two kinds of adverb. `intensifier` finds words that only add emphasis, such as “very” and “extremely”. `weakVerbUse` finds pairs that one stronger verb can replace, such as “ran quickly”. Other adverbs often carry meaning, as in “partially blocked”, so `adverb` is off by default. To flag them too, add it to the default list.

```ts
import { Grader } from 'gt-grader';
import { adverb, defaultPlugins } from 'gt-grader/plugins';

const grader = new Grader({ plugins: [...defaultPlugins, adverb()] });
```

For lower-level access, import `enUS` from `@gt-grader/en-us`. Call `enUS.rules.passive(text, sentence)` to get `{ type, start, end }` findings with the same qualified types as the grader. The English formula is available as `enUS.scoring.sentence(sentence, text)`.

## How English scoring works

The default formula combines word and sentence length with English scoring rules for vowel runs, subject knowledge and embedded clauses. The issue count has no direct effect on the grade.

1. For each word, count letters and runs of vowels including `y` after removing accents. Apply a silent-ending adjustment for common final `e` and `ed` patterns. A word contributes `0.18` per letter beyond four (up to seven extra letters) and `0.52` per adjusted vowel run beyond one (up to four extra runs). Numeric tokens contribute `0.25`. Email addresses and common web prefixes have a fixed cost of `1`.
2. Check for specialist usage. A technical term has a minimum word cost of `2.5`. If any term qualifies, set `prerequisite` to two for that sentence. Otherwise it is zero.
3. Compute the mean and root mean square (RMS) of those costs, including two extra costs of `0.3` to stabilize short samples. RMS gives extra weight to difficult words surrounded by easy ones.
4. Count up to four clause cues. These include subordinators, a new subject after “that,” selected punctuation and comma-plus-conjunction pairs. A nested subject with its own verb can add two cues even when the relative pronoun is missing, as in “the map the guide drew showed the path.” Ignore cues too close to either end and suppress adjacent repeats.

```text
n = number of real words in the sentence
load = max(0, n - 3)
length = 0.31 × min(load, 24) + 0.15 × max(0, load - 24)
grade = min(18, 1 + 4 × mean + 1.5 × RMS + length + clauseCues + prerequisite)
score = round(sum(n × grade) / totalWords)
```

Use the unrounded sentence grade in the document average. Round each sentence grade separately for the difficulty thresholds. Short specialist expressions can still score as easy even when the reader needs domain knowledge.

### When a word needs specialist knowledge

The vocabulary groups terms by subject. Topic cues supply context and carry no penalty on their own. A term that has an ordinary reading needs a distinct clue from the same field within six tokens of the same sentence. Two ambiguous words can support each other when adjacent or joined by a conjunction. Repeating a word gives no extra evidence. Unambiguous terms and certain scientific word parts can stand alone.

Plural matching keeps legal “writs” distinct from the verb “writes.” The grader uses original capitalization to recognize the software name “TypeScript.” In other spellings, a publishing “typescript” needs an article or similar marker and a nearby clue such as “editor.” “Write typescript” names the language. “ICU” incurs a medical penalty near a clinical term such as “patient” or in a phrase that suggests a hospital unit, such as “ICU beds” or “left the ICU.” “ICU MessageFormat” and “the ICU docs” name software resources.

This estimates how much background knowledge a general reader might need. A familiar word can have an unfamiliar sense and nearby topic words can be coincidental. The vocabulary has finite coverage. It does not measure a specific reader’s familiarity with a topic.

## Compatibility

Use an ES module environment with ES2022. We test Node.js 22, 24 and 26 and browser bundles in Chromium, Firefox and WebKit. For TypeScript, use 5.9 or later with `NodeNext` or `Bundler` module resolution.

`gt-grader`, `@gt-grader/core`, `@gt-grader/en` and `@gt-grader/en-us` use the same version. From 0.1.0, patch releases preserve public imports, issue codes, result fields and UTF-16 offset conventions. Bug fixes can affect individual matches or grades. Until then, any 0.0.x release can break compatibility, with migration notes in the changelog. During later 0.x versions, intentional scoring or threshold changes and breaking API changes require at least a minor release with migration notes. Pin the package versions and runtime for reproducible results.

## License

MIT. The full license is included in `LICENSE.md`.
