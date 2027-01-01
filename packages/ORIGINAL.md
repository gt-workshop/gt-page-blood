# The original

`apps/page`, `apps/desktop` and `apps/docs` are GT Page as it was in TypeScript. They stay until the user decides otherwise.

## When the original changes

People still use it, and it goes on changing in [its own repository](https://github.com/generaltranslation/gt.page). Ours is a fork of that, so what is new there comes with a merge. We only read there, and never push.

```sh
git remote add upstream https://github.com/generaltranslation/gt.page.git   # once
git fetch upstream && git log --oneline origin/main..upstream/main          # what is new
git diff origin/main...upstream/main -- packages                            # what that changes, here in its grader
git switch -c from-the-original origin/main && git merge upstream/main
```

1. **The merge** gets a commit of its own. Where both sides have changed something, the original is right in its three apps, and we are in `check.yml`: what is new in its own check belongs in `original.yml`. Changesets, changelogs and versions come as they are.
2. **gt-grader** is next, because the original's editor is built with ours. Git brings its tests, guides and evaluator into `npm`, but may leave new files in `packages`, so move them. Its code is Blood here: remove what Git calls deleted by us, and port what it does now to `packages/grader`, and its options and names to `packages/npm` and `npm/*/src`. The TypeScript of its checks also arrives in `npm/en/src`, where nothing builds it.
3. **`gt-grader-typescript`** in the manifest of the root is what ours is compared with. It's a version on npm, or a commit as long as npm doesn't have that version: `github:generaltranslation/gt.page#COMMIT&path:/packages/grader`, with a line under `allowBuilds` in `pnpm-workspace.yaml`. So it is now. Once 0.0.2 is on npm, write `npm:gt-grader@0.0.2`, remove that line and run `pnpm install`.
4. **The apps** follow: what they do goes into `packages/page`, `packages/docs`, the packages that these use, and `apps/native`. Guides, styles, fonts and pictures are ours with the merge, because we build with the same files.
5. **What is still missing** differs now. `pnpm check:changed` plays `compare:grader` and all tests that ask the original, and `pnpm compare:app` and `compare:native` show what people see. None of them knows what is entirely new, so read the whole diff too, and begin with a scene for it. At the end, start `original.yml` for the branch.

A pull request can be ready here before it is merged there: merge what `git fetch upstream refs/pull/NUMBER/head` brings, and port it. The original makes one commit of each. Once that is there, merge what the pull request got since, and tell Git with `git merge COMMIT^ && git merge -s ours COMMIT` that we have it.

## Before it can go

What we ship is still made with some of their files, and our tests ask them what is right, so all of this has to move first. `git grep -lE '(apps|[.][.])/(page|desktop|docs)/'` finds most of what is left, and removing the folders on a branch shows the rest.

**What we ship** moves as it is, so that only paths change:

| From the original                                                                                                                                                       | Who takes it                                                                                                                         | Where it can go            |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | -------------------------- |
| The stylesheets in `apps/page/src` and `apps/docs/src`, with `workspace/appearance.js` beside the first ones                                                            | `site.ts` in the folders `page`, `docs` and `signin` of `apps/web`, `apps/native/build/styles.ts`, and the test of `page.editor.mdx` | `apps/web/styles`          |
| Fonts with their licenses, logos and pictures in the two `public` folders                                                                                               | The same, `apps/native/build/folders.ts`, README.md, and the tests that open a window or measure text with its fonts                 | `apps/web/public`          |
| The guides in `apps/docs/content`                                                                                                                                       | `apps/web/docs/guides.ts`, README.md, and "Edit this page" in `docs/article.blood`                                                   | `docs` in the root         |
| `.env.example` in `apps/page`, everybody's own `.env.local` beside it, and `GOOGLE.md` and `GITHUB.md`, which say how to get what is in there                           | `apps/web/signin/names.ts`, `apps/native/build/about.ts` with its README.md, and the link in `page/google/texts.blood`               | `apps/web`                 |
| The version of the website, `gt-grader` and Shiki's grammars, which are installed for `apps/page`                                                                       | `apps/web/page/site.ts` and `apps/web/page/grammars.ts`                                                                              | The manifest of `apps/web` |
| What the installers look like, and their list of files: `apps/desktop/scripts`, `scripts/installerArt.ts` with its photo, and two files in `src/library` of `apps/page` | `apps/native/build` and `apps/web/page/pictures.ts`                                                                                  | `apps/native/build`        |

One guide has to say more then: [page/index.md](../apps/docs/content/page/index.md) tells people how to run GT Page from source, and that takes Blood as well, as README.md says.

**What others wrote** is only installed there. Tests find esbuild through the manifest of `apps/desktop`. The libraries that we ported, such as ProseMirror, micromark, Shiki, `yaml` and QuickJS, come through `apps/page`, and those of Electron's updater through `apps/desktop`. They go on saying what is right, so they get a manifest of their own that only tests use, such as `tools/originals/package.json`.

**What the original says** is the reason to keep it, so this comes last. Three kinds of tests ask it:

- Tests of a single answer, such as the name of a file or a request to Google, in the `test` folders of `google`, `pangram`, `chatgpt`, `library`, `github`, `page` and a few more. Let the original answer a few hundred of their questions once, and keep these in a file beside the test.
- Random tests that go on for a while. An earlier build of GT Page can stand in for the original there: the same life with the same seed, played by the last release and by the code as it is now, with a line for what people see after each step, as `twins` does for the app and the website. Tried with [page/test/twins.test.mjs](page/test/twins.test.mjs), 24 lives of 400 steps took a few minutes, and they parted only where somebody had changed something on purpose. This finds what has changed and not what was always wrong. Made-up servers have to answer by what is asked and not by the order of the questions, as [page/github/test/world.mjs](page/github/test/world.mjs) does, and a life may only know what a person can see and do, because the names in the state change.
- `tools/compare` and `tools/bench`. `--original URL` already takes any address, such as that of the last release. Only the scenes for the app build the original themselves, in `tools/compare/app`.

At the end, `original.yml`, the `original:` commands in the manifest of the root, "The original decides" in [the guide](AGENTS.md) and this page go too. `library.native.electron` stays for as long as somebody may come from the Electron app.
