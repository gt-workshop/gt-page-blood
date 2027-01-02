# Working in the gt.page workspace

Use the Node.js and pnpm versions pinned in the root and run `pnpm install --frozen-lockfile` there. Keep a single lockfile. Run [`pnpm check`](#checks) from the root before handing off workspace changes.

## The product and the original

- **The product** is what people get: [the websites](apps/web/README.md) in `apps/web`, [gt-grader](npm/grader/README.md) and its packages in `npm`, and [the app for computers](apps/native/README.md) in `apps/native`. Its code is in `packages`, in Blood.
- **The original** in TypeScript is in `apps/page`, `apps/docs` and `apps/desktop`. Our tests and [tools/compare](tools/compare/README.md) read it to find out what is right, so don't change, move or delete anything there yourself. A feature or a fix belongs in the product. The commands of the original start with `original:`, such as `pnpm original:preview`.
- **When the original changes** in its own repository, that comes here with a merge, and the product has to follow: see [how](packages/ORIGINAL.md#when-the-original-changes).
- `apps/web` still takes the guides, stylesheets, fonts and pictures from the original.
- **What is open** stands on [one page](packages/OPEN.md): what the product lacks, what it does otherwise than the original by mistake, and what only a person can try. Change it in the same commit as the code.

For the grader, core engine or English packages, read [the grading instructions](npm/grader/AGENTS.md). Grader-relative paths start at `npm/grader`. All four npm packages must run without the editor, workspace links or external runtime dependencies.

Keep credentials, blind corpora, generated files and reports out of Git.

## Checks

`pnpm check` runs all that has to be right before a merge and stops at the first mistake. `pnpm check types unit` runs only these parts, and `pnpm check:changed` only what your changes since `origin/main` can break. Add `--list` to see what that is. Before the first time, install the browsers for its tests with `pnpm browsers`, on Linux with `pnpm browsers --with-deps`.

| Part       | What it checks                                                                                                                          | Time   |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| `types`    | Types and ownership of all Blood code                                                                                                   | 40 s   |
| `lint`     | Blood's advice, oxlint, the format of all files, and what messages say                                                                  | 10 s   |
| `tools`    | Tests of `scripts` and `tools`                                                                                                          | 5 s    |
| `compiler` | Tests in Blood of our compiler to JavaScript                                                                                            | 75 s   |
| `unit`     | Tests in Blood, which run natively                                                                                                      | 5 min  |
| `npm`      | `gt-grader`: types, tests, size, the quality of its findings, its packages, and its answers beside those of its last TypeScript version | 90 s   |
| `web`      | The websites: lint, types, production builds and tests                                                                                  | 4 min  |
| `app`      | The app for computers: lint, types and tests of its packaging                                                                           | 3 min  |
| `js`       | Tests of the packages in JavaScript, many of them beside the original                                                                   | 35 min |

These are times of a Linux machine at GitHub with four cores, where our compiler was there already. Building it takes four minutes there, which only the first run and one after a change to it do. On a Mac, `js` has more tests, which compare the app's window with Chrome and take another 25 minutes at GitHub.

Random tests try the same input each time, so a red one is about your change. [The guide to our packages](packages/AGENTS.md) says when to try something new, and how.

While you work on one package, `pnpm alone json` does all of that for this package by itself. `pnpm lint:fix packages/json` puts right what the linter and the formatter can.

The same parts run [in GitHub's workflows](.github/workflows/check.yml), side by side in about 14 minutes, and in about 20 after a change to our compiler. One check needs all five Macs that GitHub gives us at once, so a second one waits for them. For a branch that has been pushed, `gh workflow run check.yml --ref BRANCH` starts them. `pnpm compare:app` and `pnpm bench:app` are separate, because they need a built original. GitHub builds that too and plays all scenes in a few minutes: `gh workflow run compare.yml --ref BRANCH` in a browser, and `compare-native.yml` in the app's own window.

## Blood

[Blood](https://blood-lang.org) is pinned in `workspace.blood`. Install that version with `curl -fsSL https://blood-lang.org/install.sh | sh -s -- --version 0.0.28`. A newer one refuses to work here. Before you write Blood, read [the guide to our packages](packages/AGENTS.md), which says what each one holds, how the app fits together and how to work on it, and [Blood in short](packages/BLOOD.md).

- **One source of truth.** Logic is written once in Blood. Native apps link it, and [our compiler](tools/bloodjs/README.md) turns the same code into JavaScript for npm and the web.
- **Layout.** `packages/` holds all Blood code, with what only JavaScript needs in `packages/js` and `packages/npm`. `npm/` holds what we publish to npm: the package files, tests, and a thin `src/` for the few types Blood can't express. `tools/` holds our own tools.
- **Types.** The declarations we publish are generated from Blood, so give every public function and field its real type. Keep `js.Value` for what may be anything, such as options before they are checked. [Lines for JavaScript](tools/bloodjs/README.md#lines-for-javascript) in a `///` comment say what a Blood signature can't.
- **Structure.** A package's folder, name and namespace match: `packages/grader/en` is the package and namespace `grader.en`. Give each file one subject and a `///` line that says what it holds. Group three or more files of one subject into a folder. Name things for what they are: no `utils`, `common` or `helpers`.
- **Visibility.** Mark what other namespaces use `pub` and the rest `priv`. A `priv` function, struct or constant can be used from every file of its namespace. A `priv` method can't, so leave the mark off a method, or a struct with methods, that other files of the namespace call.
- **Lint.** Lint advice fails the check. Fix it rather than excusing it.
- **Text.** Step through text with `chars.at`, `chars.before` and `chars.width`. An offset counts UTF-8 bytes in native code and UTF-16 units in JavaScript, so never assume how wide a character is.
- **Speed.** Measure with `pnpm bench:app`, `bench:sessions` or `bench:grader` before and after a change to code that runs on every keystroke. Read what the compiler printed when JavaScript is slower than expected.
- **Tests.** Unit tests sit beside the code in `*_tests.blood`. Tests that compare a build with JavaScript or run it in a browser are `test/*.test.mjs`.
