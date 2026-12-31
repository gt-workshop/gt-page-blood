# @gt-grader/en-us

The US English configuration for [`@gt-grader/core`](https://www.npmjs.com/package/@gt-grader/core), with display names for its checks. It adds American words such as “utilize,” “faucet” and “trapezoid” to the dialect-neutral English code from [`@gt-grader/en`](https://www.npmjs.com/package/@gt-grader/en). It bundles that code and has no runtime dependencies.

If you just want to grade US English, install [`gt-grader`](https://www.npmjs.com/package/gt-grader), which includes this configuration.

```sh
npm install @gt-grader/core @gt-grader/en-us
```

```ts
import { enUS, issueLabels } from '@gt-grader/en-us';
import { Grader } from '@gt-grader/core';

const grader = new Grader({ languages: [enUS] });
const { issues } = grader.grade('It was quickly reviewed.');
issues.map(({ type }) => type); // ['english.passive', 'english.adverb']
issues.map(({ type }) => issueLabels[type]); // ['Passive voice', 'Adverb']
```

`enUS` has the same parts as `en` from `@gt-grader/en`. The segmenter and thresholds are the same. The rules and scoring also cover the American words. See that package for the individual parts.

`issueLabels` provides read-only US English names for all 11 built-in checks. Each key matches the full `type` that the grader returns. Unknown codes return `undefined`. For a custom check, extend the labels with its complete code, for example `{ ...issueLabels, 'draft.todo': 'Unfinished draft' }`.

## Compatibility

Use an ES module environment with ES2022 and `Intl.Segmenter`. We test Node.js 22, 24 and 26 and browser bundles in Chromium, Firefox and WebKit. For TypeScript, use 5.9 or later with `NodeNext` or `Bundler` module resolution.

`gt-grader`, `@gt-grader/core`, `@gt-grader/en` and `@gt-grader/en-us` use the same version. From 0.1.0, patch releases preserve public imports, issue codes, result fields and UTF-16 offset conventions. Bug fixes can affect individual matches or grades. Until then, any 0.0.x release can break compatibility, with migration notes in the changelog. During later 0.x versions, intentional scoring or threshold changes and breaking API changes require at least a minor release with migration notes. Pin the package versions and runtime, including ICU data, for reproducible results.

## License

MIT. The full license is included in `LICENSE.md`.
