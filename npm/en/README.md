# @gt-grader/en

Use English text analysis on its own or through `gt-grader`. Both entry points support ES modules and TypeScript. Importing the segmenter alone loads no writing checks or specialist vocabulary.

```sh
npm install @gt-grader/en
```

This package is dialect-neutral. For US English, use [`@gt-grader/en-us`](https://www.npmjs.com/package/@gt-grader/en-us), which adds American words, the `en-US` tag and issue labels. The `gt-grader` package bundles US English.

## Public imports

| Import                    | Exports                                                        |
| ------------------------- | -------------------------------------------------------------- |
| `@gt-grader/en`           | `en`, `defineEnglish` and the `Dialect` types                  |
| `@gt-grader/en/segmenter` | `segment`, `normalizeWord` and the `Sentence` and `Word` types |

## Segment English text

```ts
import { segment, normalizeWord, type Sentence } from '@gt-grader/en/segmenter';

const sentences: Sentence[] = segment('We left. She stayed.');
sentences.length; // 2
normalizeWord('CAN’T'); // "can't"
```

## Use with the core

Run `npm install @gt-grader/core @gt-grader/en` to use the two packages together. Keep their versions in sync.

```ts
import { en } from '@gt-grader/en';
import { Grader } from '@gt-grader/core';

const grader = new Grader({ languages: [en] });
const { issues } = grader.grade('It was quickly reviewed.');
issues.map(({ type }) => type); // ['english.passive']
```

## Define a dialect

`en` flags and scores only words that dialects share. Its grammar rules recognize spellings from any of them, such as “learned” and “learnt.” Use `defineEnglish` to add a dialect’s own words.

```ts
import { defineEnglish } from '@gt-grader/en';

const enGB = defineEnglish({
  locale: 'en-GB',
  complexVerbs: ['utilise', 'endeavour'],
  complexPhrases: ['utilisation'],
  terms: { aviation: { specialist: ['aerofoil'] } },
});
```

- `complexVerbs` lists regular verbs to flag as complex wording, with their inflected forms. `complexPhrases` lists other words and phrases.
- `terms` adds subject vocabulary. A `specialist` term always raises the grade. An `ambiguous` word counts only near other words from its subject, and a `context` word only supplies that evidence.

The formula and checks have only been evaluated on US English.

If you extend `en` with `{ ...en, rules: { ...en.rules, probe } }`, the original English checks still produce `english.*` findings. Your new check produces `language.probe`.

## Run one rule

```ts
import { en } from '@gt-grader/en';

const text = 'We waited. The report was quickly reviewed.';
for (const sentence of en.segmenter(text)) {
  for (const { type, start, end } of en.rules.passive(text, sentence)) {
    console.log(type); // 'english.passive'
    console.log(text.slice(start, end)); // 'was quickly reviewed'
  }
}
```

Pass the original document and one sentence. Each matcher returns `{ type, start, end }` findings. The type matches the qualified code returned by the grader, such as `english.passive`. The grader groups the offsets under `range`.

The default checks on `en.rules` are `passive`, `complex`, `filler`, `hiddenAction`, `intensifier`, `negativeOrIndirect`, `qualifier` and `weakVerbUse`. `en.optionalRules` holds `adverb`, which is off by default. To use a subset with the core, pass the selected methods as the language's rules.

```ts
import { Grader } from '@gt-grader/core';
import { en } from '@gt-grader/en';

const { passive } = en.rules;
const { adverb } = en.optionalRules;
const grader = new Grader({
  languages: [{ ...en, rules: { passive, adverb } }],
});
grader.grade('It was quickly reviewed.').issues.map(({ type }) => type);
// ['english.passive', 'english.adverb']
```

The default sentence difficulty checks remain active. If you're using the bundled grader, select plugin factories from `gt-grader/plugins` instead.

## Grade one sentence

```ts
import { en } from '@gt-grader/en';

const text = 'The photon was detected because the sensor worked.';
for (const sentence of en.segmenter(text)) {
  en.scoring.sentence(sentence, text); // about 10.03
}
```

Pass the original document and one sentence. The formula combines word and sentence length with vowel runs, specialist terms and embedded clauses. The grader takes the average weighted by word count. `en.difficulty` holds the thresholds for the default sentence difficulty checks.

## Sentence and word boundaries

Each sentence has `start`, `end` and `words`. Each word has `start`, `end` and `form`. Ranges are half-open UTF-16 offsets in the original input. Word forms are lowercase, NFC-normalized and use standard apostrophes and hyphens for matching.

A line break always ends the current sentence. Empty lines and lines without words are skipped. Sentence ranges include terminal punctuation and omit surrounding whitespace. Abbreviations, quoted speech and names depend on context, so ambiguous prose can yield unexpected splits.

- Hyphenated compounds and contractions stay together, including adjacent apostrophes and hyphens in `jack-o’-lantern`. Soft hyphens and word joiners remain in the original range and are omitted from the matching form.
- Decimal numbers, fractions such as `½` and `3/4`, mixed numbers written without a space, and signed scientific exponents count as single tokens. An en dash separates range endpoints.
- A superscript immediately following sentence punctuation is treated as a note marker. A closing parenthesis outside a URL stays outside the word span.

## Compatibility

Use an ES module environment with ES2022. We test Node.js 22, 24 and 26 and browser bundles in Chromium, Firefox and WebKit. For TypeScript, use 5.9 or later with `NodeNext` or `Bundler` module resolution.

`gt-grader`, `@gt-grader/core`, `@gt-grader/en` and `@gt-grader/en-us` use the same version. From 0.1.0, patch releases preserve public imports, issue codes, result fields and UTF-16 offset conventions. Bug fixes can affect individual matches or grades. Until then, any 0.0.x release can break compatibility, with migration notes in the changelog. During later 0.x versions, intentional scoring or threshold changes and breaking API changes require at least a minor release with migration notes. Pin the package versions and runtime for reproducible results.

## License

MIT. The full license is included in `LICENSE.md`.
