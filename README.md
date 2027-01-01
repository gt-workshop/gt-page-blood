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
```

## gt.page: Open-source, AI-native word processor

[gt.page](https://gt.page/) runs `gt-grader` as you type and highlights phrases to improve. Start a new draft, edit a Google Doc, or open Markdown from GitHub. On desktop, you can also [ask ChatGPT](apps/page/README.md#suggested-fixes-with-chatgpt) to suggest fixes.

<img src=".github/assets/gt-page.png" alt="A gt.page document with highlighted phrases, writing suggestions beside the text and a reading grade of 8">

## One codebase in Blood

gt.page and `gt-grader` are written in [Blood](https://blood-lang.org), a language that compiles to native code. [Our compiler](tools/bloodjs/README.md) turns the same code into JavaScript for browsers and npm, so everything is written once.

### Run gt.page locally

You need a Mac with Apple silicon, macOS 15 or later and the Xcode Command Line Tools, or Linux with Clang 19 or later, LLD and the development files of Fontconfig, FreeType and HarfBuzz. Install Node.js 26.15.1 and pnpm 12.29.0, then run these commands from the repository root. The first one installs the version of Blood that we use.

```sh
curl -fsSL https://blood-lang.org/install.sh | sh -s -- --version 0.0.28
pnpm install --frozen-lockfile
pnpm dev:web
```

Open [localhost:9463](http://localhost:9463/) in your browser. The first start also builds our compiler, which takes a minute on a fast computer and up to a quarter of an hour on a small one. After that, the page loads itself again when you change something. To launch [the desktop app](apps/native/README.md) instead, run `pnpm dev`.

| Command                          | What it does                                                                                                 |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `pnpm dev`, `pnpm start`         | Builds the desktop app and opens it, or opens the one that was built last.                                   |
| `pnpm dev:web`, `pnpm dev:docs`  | Start gt.page at localhost:9463 and the docs at [localhost:3012](http://localhost:3012/).                    |
| `pnpm build`                     | Builds both websites for production and `gt-grader`.                                                         |
| `pnpm preview`, `preview:docs`   | Serve what was built at the same addresses.                                                                  |
| `pnpm browsers`                  | Installs the browsers for the tests.                                                                         |
| `pnpm check`                     | Checks all that has to be right before a merge. `pnpm check:changed` checks only what your change can break. |
| `pnpm compare:app`               | Uses [gt.page and the original](#the-original) in the same way, and says where they differ.                  |
| `pnpm bench:app`, `bench:grader` | Measure how fast the editor and `gt-grader` are.                                                             |

Before you change something, read [the working agreement](AGENTS.md) and [the guide to the Blood packages](packages/AGENTS.md). [What is open](packages/OPEN.md) lists what is missing or wrong today.

## Apps and Packages

<pre>
<a href="apps/web">gt.page</a>                Document editor, website and docs
<a href="apps/native">GT Page</a>                The editor as an app for computers
<a href="npm/grader">gt-grader</a>              Readability engine
├── <a href="npm/core">@gt-grader/core</a>    Language-independent grading
├── <a href="npm/en">@gt-grader/en</a>      Rules shared by English dialects
└── <a href="npm/en_us">@gt-grader/en-us</a>   US English rules
<a href="packages">packages</a>               The Blood code that all of these are built from
<a href="tools">tools</a>                  Compiler to JavaScript, comparisons and benchmarks
</pre>

### The original

The first version of gt.page is written in TypeScript with React, ProseMirror and Electron. It's in [apps/page](apps/page), [apps/docs](apps/docs) and [apps/desktop](apps/desktop) and stays there as the reference: our tests run its code beside ours. When something changes in [its own repository](https://github.com/generaltranslation/gt.page), [this guide](packages/ORIGINAL.md#when-the-original-changes) says how to bring it here. Its commands start with `original:`, such as `pnpm original:dev` for the desktop app. `pnpm original:build:web && pnpm original:preview` serves its editor at [localhost:9464](http://localhost:9464/).

## License

All original gt.page code and documentation are available under the [MIT License](LICENSE.md). The bundled Katagami fonts retain their [SIL Open Font License](apps/page/public/fonts/Katagami-OFL.txt), also included in [the docs app](apps/docs/public/Katagami-OFL.txt). The apps find words in Chinese, Japanese, Thai, Lao, Khmer and Burmese with the dictionaries of Unicode's ICU, which have [licenses of their own](packages/segments/dictionaries/LICENSE).
