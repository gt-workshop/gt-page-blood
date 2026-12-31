# gt-grader Quickstart

Use gt-grader to estimate reading difficulty and find the words behind each suggestion in a JavaScript or TypeScript project.

## Before you start

Use Node.js 22, 24 or 26, or a browser with ES2022. For TypeScript projects, use TypeScript 5.9 or later with `NodeNext` or `Bundler` module resolution.

## Quickstart

### 1. Install the grader

```sh
npm install gt-grader
```

The package includes US English scoring and writing checks. It has no runtime dependencies and runs locally by default.

### 2. Grade a sentence

Save this code as `check.mjs` and run `node check.mjs`.

```js
import { grade } from 'gt-grader';

const text = 'The letter was written by Sam.';
const { score, counts, issues } = grade(text);

console.log(score); // 4
console.log(counts); // { letters: 24, words: 6, sentences: 1 }
for (const { type, range } of issues) {
  console.log(type, text.slice(range.start, range.end));
}
// english.passive was written
```

Change the sentence to “Sam wrote the letter.” Run the script again. The score drops to 3 and the passive voice suggestion disappears.

### 3. Configure a grader

Create a `Grader` once to reuse the same settings across drafts. This version flags only passive voice.

```js
import { Grader } from 'gt-grader';
import { passive } from 'gt-grader/plugins';

const grader = new Grader({ plugins: [passive()] });
const result = grader.grade('The letter was written by Sam.');
console.log(result.issues);
// [{ type: 'english.passive', range: { start: 11, end: 22 } }]
```

You can [add your own plugin](/grader/checks#add-a-custom-plugin) or [use issues to calculate the document score](/grader/api#usage).

For [asynchronous plugins](/grader/checks#asynchronous-plugins), use `await grader.gradeAsync(text)`. To reuse results across edits, [create a session](/grader/checks#grade-as-you-type) for the document.
