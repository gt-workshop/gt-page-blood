# Working in the gt.page workspace

Use the Node.js and pnpm versions pinned in the root and run `pnpm install --frozen-lockfile` there. Keep a single lockfile. Run `pnpm check` and `pnpm check:package` from the root before handing off workspace changes.

- For the editor, read [the app instructions](apps/page/AGENTS.md). App-relative paths start at `apps/page`.
- For the grader, core engine or English packages, read [the grading instructions](npm/grader/AGENTS.md). Grader-relative paths start at `npm/grader`.
- Keep the editor on the grader's public exports. All four library packages must run without the editor, workspace links or external runtime dependencies.
- Keep credentials, blind corpora, generated files and reports out of Git.

## Blood

The packages are being rewritten in [Blood](https://blood-lang.org), pinned in `workspace.blood`. Install it with `curl -fsSL https://blood-lang.org/install.sh | sh`. `pnpm check:blood` checks, lints and tests every Blood package, natively and as JavaScript, and `pnpm alone json` does it for one package by itself. Before you write Blood, read [the guide to our packages](packages/AGENTS.md), which says what each one holds, how the app fits together and how to work on it, and [Blood in short](packages/BLOOD.md).

- **One source of truth.** Logic is written once in Blood. Native apps link it, and [our compiler](tools/bloodjs/README.md) turns the same code into JavaScript for npm and the web.
- **Layout.** `packages/` holds all Blood code, with what only JavaScript needs in `packages/js` and `packages/npm`. `npm/` holds what we publish to npm: the package files, tests, and a thin `src/` for the few types Blood can't express. `tools/` holds our own tools.
- **Types.** The declarations we publish are generated from Blood, so give every public function and field its real type. Keep `js.Value` for what may be anything, such as options before they are checked. [Lines for JavaScript](tools/bloodjs/README.md#lines-for-javascript) in a `///` comment say what a Blood signature can't.
- **Structure.** A package's folder, name and namespace match: `packages/grader/en` is the package and namespace `grader.en`. Give each file one subject and a `///` line that says what it holds. Group three or more files of one subject into a folder. Name things for what they are: no `utils`, `common` or `helpers`.
- **Visibility.** Mark what other packages use `pub` and the rest `priv`. A `priv` function or struct can be used from every file of its package. A `priv` method can't, so leave the mark off a method, or a struct with methods, that other files of the package call.
- **Lint.** Lint advice fails the check. Fix it rather than excusing it.
- **Text.** Step through text with `chars.at`, `chars.before` and `chars.width`. An offset counts UTF-8 bytes in native code and UTF-16 units in JavaScript, so never assume how wide a character is.
- **Speed.** Measure with the original's benchmarks before and after a change to code that runs on every keystroke. Read what the compiler printed when JavaScript is slower than expected.
- **Tests.** Unit tests sit beside the code in `*_tests.blood`. Tests that compare a build with JavaScript or run it in a browser are `test/*.test.mjs`.
