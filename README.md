<div align="center">
  <a href="https://generaltranslation.com">
    <img src="apps/page/public/gt-logo.svg" alt="General Translation" width="64" height="64">
  </a>
  <h1>gt.page</h1>
  <p>Open-source, AI-native writing tools by <a href="https://generaltranslation.com">General Translation</a></p>
  <a href="apps/docs/content/page/index.md"><img alt="Editor guide" src="https://img.shields.io/badge/Editor%20guide-000000.svg?style=for-the-badge"></a>
  <a href="apps/docs/content/grader/api.md"><img alt="gt-grader API" src="https://img.shields.io/badge/gt--grader%20API-265BD6.svg?style=for-the-badge&amp;logo=typescript&amp;logoColor=white&amp;labelColor=000000"></a>
  <a href="LICENSE.md"><img alt="MIT License" src="https://img.shields.io/badge/License-MIT-750014.svg?style=for-the-badge&amp;labelColor=000000"></a>
</div>

<br/>

[gt.page](https://gt.page/) is General Translation's set of customizable, composable writing tools. We built it to help humans and agents write better.

## gt-grader: Readability engine in code

`gt-grader` scores how hard a text is to read according to the US-standard [automated readability index](https://en.wikipedia.org/wiki/Automated_readability_index) and flags phrases to improve. It runs in Node.js and the browser with no network calls or runtime dependencies. `@gt-grader/core` is fully configurable, down to the language, tokenizer, and scoring algorithm: use the built-in checks or [write your own plugin](apps/docs/content/grader/checks.md).

```ts
import { grade } from 'gt-grader';

const text = 'The report was quickly reviewed by the committee.';
const { score, issues } = grade(text);

console.log(score); // 6

for (const { type, range } of issues) {
  console.log(type, text.slice(range.start, range.end));
}
// english.passive was quickly reviewed
// english.adverb quickly
```

## gt.page: Open-source, AI-native word processor

[gt.page](https://gt.page/) runs `gt-grader` as you type and highlights phrases to improve. Start a new draft, edit a Google Doc, or open Markdown from GitHub. On desktop, you can also [ask ChatGPT](apps/page/README.md#suggested-fixes-with-chatgpt) to suggest fixes.

<img src=".github/assets/gt-page.png" alt="A gt.page document with highlighted phrases, writing suggestions beside the text and a reading grade of 8">

### Run gt.page locally

With Node.js 26.15.1 and pnpm 12.29.0 installed, run these commands from the repository root.

```sh
pnpm install --frozen-lockfile
pnpm dev:web
```

Open [localhost:9463](http://localhost:9463/) in your browser. To launch the desktop app instead, run `pnpm dev`.

## Apps and Packages

<pre>
<a href="apps/page">gt.page</a>                Document editor
<a href="npm/grader">gt-grader</a>              Readability engine
├── <a href="npm/core">@gt-grader/core</a>    Language-independent grading
├── <a href="npm/en">@gt-grader/en</a>      Rules shared by English dialects
└── <a href="npm/en_us">@gt-grader/en-us</a>   US English rules
<a href="apps/docs">docs</a>                   Guides for gt.page and gt-grader
</pre>

## License

All original gt.page code and documentation are available under the [MIT License](LICENSE.md). The bundled Katagami fonts retain their [SIL Open Font License](apps/page/public/fonts/Katagami-OFL.txt), also included in [the docs app](apps/docs/public/Katagami-OFL.txt).
