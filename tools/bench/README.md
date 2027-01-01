# How fast GT Page is

Measures how long GT Page takes to open, to show a letter, to grade a text and to open again: our website, [the original](../../README.md#the-original)'s, and [our app for computers](#the-app).

```sh
pnpm bench:app                            # builds both websites, and measures each five times
pnpm bench:desktop                        # builds the app for this computer, and measures that
pnpm bench:app --runs 9 --check           # fails if ours is over a limit
node tools/bench/run.mjs --only ours      # what `pnpm build:web` has built before, without the original
node tools/bench/run.mjs --json           # all numbers, for another program
```

Leave the computer alone meanwhile: other programs make all of these numbers worse. Windows stay hidden. The websites open in a browser that `pnpm browsers` installs.

| Name           | What it measures                                                                                               |  Limit in ms |
| -------------- | -------------------------------------------------------------------------------------------------------------- | -----------: |
| `coldStart`    | From the start of the browser, in a new profile, to a blank page that can be edited                            | median 2,000 |
| `typing`       | From a key to the end of the next frame, which is about when its letter can be seen                            |       p95 50 |
| `initialGrade` | From inserting 1,000 words to the first frame with the right grade, word count, number of findings and marks   |   median 500 |
| `regrade`      | The same from the last of 36 letters, which completes another finding                                          |   median 350 |
| `reopen`       | From the start of a new browser to the saved draft, which can be edited                                        | median 2,000 |
| `opening`      | The part of `coldStart` after the browser has started: from the address to the page that can be edited         |              |
| `keyToInput`   | The part of `typing` until the letter is in the text                                                           |              |
| `inputToFrame` | The part until the next frame begins, for which a screen with 60 pictures in a second takes up to 17 ms itself |              |
| `frameToTask`  | The part until that frame is done                                                                              |              |

The work, the way of measuring and the limits are those of [the original's benchmark](../../apps/desktop/bench/README.md), so its numbers of earlier versions can be compared with these. Every run has a profile of its own. It checks the saved text, the grade against `gt-grader`, and that the page has graded in its worker and asked no other site for anything. Each version goes first every other time. One more run before the others doesn't count.

In a new profile, our page can be edited [before its program is there](../../apps/web/README.md#the-editor), and the original's only after that. So `coldStart` and `opening` don't say how long our program takes, and `reopen` does.

[`pnpm measure:app`](../compare/measuring.md) says what is behind such a number: the work, the bytes and the memory, also in much longer documents.

The limits are for ours alone. They leave room for the computers that run [our checks](../../.github/workflows/check.yml), and a good result is far below them.

## The app

[The app's run](window.mjs) has the same steps and the same limits as [that of a page](page.mjs), in a window that nobody sees. It tells the app [at its door](../../apps/native/test/smoke/door.ts) what to do, and the next answer comes once the window has handed a new picture to the system. So `coldStart` and `reopen` begin with the start of the program, and each letter of `typing` includes the two ways to the door and back, which take about a millisecond. `APP=PATH` measures an app that was built somewhere else.

[The workflow for the app](../../.github/workflows/app.yml) measures it on a Mac, on Windows and on Linux, and all three have to keep the limits. The last two have no graphics card there and draw with the processor, so a letter may take longer on Windows: 150 ms. The Mac there mostly takes 20 ms, but in 2 of 38 runs it was slow in everything, the start of the app too, and took 48 ms for a letter. So it may take 75 ms there.

## Another version

[versions.mjs](versions.mjs) lists what can be measured. An entry says how to start it, and gives a function for one run, which returns the numbers above.

## gt-grader

Its own benchmarks are in [scripts](../../scripts). `pnpm bench:grader` takes whole texts of up to 500,000 words, `pnpm bench:sessions` edits in a document, and `pnpm bench:compare --base npm:latest` says whether any of this became slower since another version.

What grading costs in the editor, for the page and for its worker, has [a benchmark beside its tests](../../packages/grading/test/bench.mjs). That one also measures the native program.
