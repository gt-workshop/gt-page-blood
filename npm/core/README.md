# @gt-grader/core

Grade text with your own languages, writing plugins and scoring functions. This ES module includes no language data and has no runtime dependencies.

```sh
npm install @gt-grader/core
```

```ts
import { Grader, definePlugin, defineSegmenter } from '@gt-grader/core';

// Reads each line as a sentence. A language usually brings its own splitter.
const lines = defineSegmenter(function* (text) {
  for (const { index, 0: line } of text.matchAll(/\S.*/g)) {
    const words = Array.from(line.matchAll(/\w+/g), (word) => ({
      start: index + word.index,
      end: index + word.index + word[0].length,
    }));
    yield { start: index, end: index + line.length, words };
  }
});

const placeholders = definePlugin<{ todo: null }>()({
  name: 'draft',
  mode: 'sync',
  scope: 'word',
  run({ text, range }) {
    return text === 'TODO' ? [{ type: 'todo', range }] : [];
  },
});

const grader = new Grader({
  segmenter: lines,
  plugins: [placeholders],
  scoring: {
    sentence: () => 1,
    document: ({ issues }) => Math.min(18, 1 + issues.length),
  },
});
const { score, counts, issues } = grader.grade('Write TODO here.');
// score is 2. issues[0] has type 'draft.todo' and range { start: 6, end: 10 }.
```

Each result includes a score, counts of letters, words and sentences, and findings in source order. Ranges use UTF-16 offsets with an exclusive end. A plugin returns a local name such as `todo` and a range relative to its input. The grader qualifies the type as `draft.todo` and maps the range back to the document. Use the full type for labels, filtering and scoring. Sentence boundaries and reading grades depend on the language, so you or a language configuration must supply a `segmenter` and `scoring.sentence`. By default, the document score is the average sentence score weighted by word count. Scores range from 1 to 18, with 0 for text without words.

To read inline code or placeholders as single words, [pass `opaque` ranges](https://www.npmjs.com/package/gt-grader#skipping-inline-code) as in `grader.grade(text, { opaque: [{ start, end }] })`.

## Languages

Without a language, the grader uses the locale tag `und` and no default checks. The constructor throws unless you supply a `segmenter` and `scoring.sentence`. An explicit `plugins` list replaces all default checks. Use `plugins: []` for scoring alone.

Pass configurations in `languages`. The first supplies the default locale. Setting `locale` selects an exact canonical tag. An unregistered locale also needs your own `segmenter` and `scoring.sentence`. Set `difficulty: { hard, veryHard, minWords }` on a language to enable its default sentence difficulty checks. Use `defineLanguage` to validate a configuration or pass it directly.

Inspect the frozen `grader.localeResolution` to get the original `requested` tag (or `null` for the default), the canonical `locale` used by callbacks and the matched `language` tag. A `null` language means no configuration matched, so the grader relies on your own `segmenter` and `scoring.sentence`. To share a registered configuration, pass `localeAliases: { en: 'en-US' }` with `languages: [enUS]`. Alias keys must be unique after canonicalization and cannot override a registered locale or point to another alias.

To use US English, install `@gt-grader/en-us` alongside core and pass its `enUS` configuration.

```ts
import { Grader } from '@gt-grader/core';
import { enUS } from '@gt-grader/en-us';

const grader = new Grader({ languages: [enUS] });
grader.grade('The letter was written by Sam.').issues;
// [{ type: 'english.passive', range: { start: 11, end: 22 } }]
```

The [gt-grader package](https://www.npmjs.com/package/gt-grader) bundles this configuration and offers individual English plugin factories. Its plugin and session examples also apply to core. In core, `sentenceDifficulty` requires `hard`, `veryHard` and `minWords`. Import `definePlugin`, `passages`, `sentenceDifficulty` and shared types directly from `@gt-grader/core`.

## Incremental segmentation

A plain segmenter receives the full text and canonical locale. It returns ordered, nonoverlapping sentence spans with word spans inside them. Both use offsets in the input string. The grader validates the spans, copies them and fills in missing word forms.

Use `defineSegmenter` only when each line can be analyzed independently. This example treats each identifier as a separate sentence.

```ts
import { Grader, defineSegmenter } from '@gt-grader/core';

const identifiers = defineSegmenter(function* (text) {
  for (const match of text.matchAll(/[^\s\u0085]+/gu)) {
    const start = match.index;
    const end = start + match[0].length;
    yield { start, end, words: [{ start, end }] };
  }
});

const sentence = () => 1;
const grader = new Grader({
  languages: [
    {
      locale: 'und',
      segmenter: identifiers,
      scoring: { sentence },
      blockLocal: [sentence],
    },
  ],
});
const session = grader.createSession();
session.update('A123\nB456\nC789');
const snapshot = session.apply({ from: 5, to: 9, insert: 'D000' });
// Only the second line is segmented again.
session.dispose();
```

- `defineSegmenter(split)` declares that CR, LF, VT, FF, NEL, line separators and paragraph separators reset all segmentation state. Input fragments may be empty.
- `defineSegmenter(split, { words, codeUnits })` also permits restarting at a confirmed sentence start after an ordinary space. Supply nonnegative bounds on how far the splitter looks into the following text. The engine preserves both bounds and checks the join before reusing the suffix. Use line mode if there is no reliable bound.
- You can supply the segmenter on a language or override it on a grader. An override carries its own guarantees. Plain functions fall back to analyzing the whole document.
- Rules, rule compilers and a language’s `scoring.sentence` may inspect the entire document. Only list functions in a language’s `blockLocal` array if they always produce equivalent results on fragments with relative offsets. Replacing a listed callback requires a fresh opt-in. Rule names default to `language.<name>`. Only the full codes `difficulty.hard` and `difficulty.veryHard` collide with the default sentence checks. A language may supply `ruleNamespace(name, rule)` to choose a nonblank prefix without dots.
- A document plugin, custom scope, `cache: false`, a document scorer, or a sentence scorer passed to the grader requires full analysis. The built-in `passages()` scope can resume at a shared passage boundary. Word count changes may shift several later passages. Identical plugin inputs can still reuse cached results during full analysis.

## Async checks

Async plugins use `mode: 'async'` and return a promise from `run` or `runBatch`. Forward `signal` to any requests. Use `await grader.gradeAsync(text)` for one document or create a session for repeated edits.

`session.update(text)` and `session.apply(edit)` return an immediate snapshot with `revision`, `result`, `pending` and `errors`. Subscribe to later snapshots or use `await session.flush()`. A custom document scorer waits for the async plugins named in `scoring.dependsOn`, defaulting to all. Its score stays null while required work is pending or failed. Call `session.retryFailed()` to retry failed async inputs for the current revision. Dispose the session when the document closes.

## Compatibility and license

Use ES2022. For TypeScript use 5.9 or later with NodeNext or Bundler module resolution. MIT, see `LICENSE.md`.
