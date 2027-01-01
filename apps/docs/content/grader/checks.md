# Configuring checks

Choose which writing suggestions to show and reuse those settings across drafts.

## Select checks

By default, gt-grader runs every check for US English except `adverb`. To choose which issues to flag, pass a list of plugins to the grader.

```ts
import { Grader } from 'gt-grader';
import { passive } from 'gt-grader/plugins';

const grader = new Grader({ plugins: [passive()] });
const result = grader.grade('The plans were quickly approved.');

console.log(result.issues);
// [{ type: 'english.passive', range: { start: 10, end: 31 } }]
```

The default checks flag adverbs only when they add mere emphasis, such as “very”, or prop up a weak verb, as in “ran quickly”. To flag the rest, use `plugins: [...defaultPlugins, adverb()]`. Use `plugins: []` for scoring alone. You can also import `defaultPlugins` from `gt-grader/plugins` and filter the US English list by plugin name. Explicit plugins run for any locale.

## Configure sentence difficulty

The `sentenceDifficulty` factory creates a plugin named `difficulty`. By default, it flags rounded sentence scores of 10–13 as `difficulty.hard` and 14–18 as `difficulty.veryHard`. A sentence needs at least 12 words to qualify. Change `minWords` to adjust that minimum.

This example sets the ranges to 8–10 and 11–18. The sentence scores 8, so it gets a `difficulty.hard` warning.

```ts
import { Grader } from 'gt-grader';
import { sentenceDifficulty } from 'gt-grader/plugins';

const text =
  'The museum will offer free admission to all visitors on Saturday morning.';
const grader = new Grader({
  plugins: [sentenceDifficulty({ hard: 8, veryHard: 11 })],
});
const result = grader.grade(text);

console.log(result.issues);
// [{ type: 'difficulty.hard', range: { start: 0, end: 73 } }]
```

Each threshold defaults independently. Use integers from 1 to 18, with `hard` lower than `veryHard`, and a positive integer for `minWords`. The default document score stays the same when you change the thresholds. A [custom scorer](/grader/api#scoring) can choose to count difficulty issues.

Import `defaultDifficulty` from `gt-grader/plugins` for the frozen defaults `{ hard: 10, veryHard: 14, minWords: 12 }`. The same module exports the `DifficultyOptions` type. To change just one setting and keep all English writing plugins, replace the difficulty plugin in the default list.

```ts
import { Grader } from 'gt-grader';
import {
  defaultPlugins,
  sentenceDifficulty,
  type DifficultyOptions,
} from 'gt-grader/plugins';

const options: DifficultyOptions = { hard: 8 };
const grader = new Grader({
  plugins: defaultPlugins.map((plugin) =>
    plugin.name === 'difficulty' ? sentenceDifficulty(options) : plugin
  ),
});
```

## Add a custom plugin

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

## Choose a scope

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

## Asynchronous plugins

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

The dependency list uses plugin names such as `'glossary'`, even when the issue type is different. See [asynchronous grading](/grader/api#asynchronous-grading) for how to include other plugins in the score.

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

The native splitter can restart at line breaks. The US English splitter also supports edits inside long lines. For a custom splitter, import `defineSegmenter` from `@gt-grader/core` and use `defineSegmenter(split)` when each line is independent. If the splitter can also restart at a confirmed sentence boundary after a space, supply its maximum lookahead as `defineSegmenter(split, { words, codeUnits })`. Both bounds must hold. Fragment offsets start at zero and the grader translates findings back to the document.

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

## Grade as you type

Use the grader from the [glossary example](/grader/checks#asynchronous-plugins) to start a session. The first snapshot shows counts while the glossary is pending. Even though the edit moves “utilize” two characters to the right, the session only needs one lookup for that word.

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

Set `debounce` in milliseconds to delay starting new work while the user types. A plugin can set its own `concurrency` limit within the [session’s shared limit](/grader/api#editing-sessions). Calling `flush()` skips any remaining delay.

By default, a session reuses matching units, including empty findings and work in progress. A result follows its text when the text moves. Set `cache: false` to opt out of reusing a plugin’s results. To switch models in an open session, supply a getter such as `get cacheVersion() { return model.id; }`. When the value changes, the next `update` or `apply` refreshes that plugin’s results, even for unchanged text. Separate sessions and one-off grading calls have independent caches.

When no inputs remain for a request, the session aborts it and ignores late replies. Pass the supplied `signal` to any cancellable operation. Call `dispose()` when closing the document.
