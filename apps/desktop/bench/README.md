# GT Page performance

> **This measures the original version of GT Page.** Put `original:` before its commands: `pnpm original:bench:app`. [tools/bench](../../../tools/bench/README.md) measures the product beside it.

Run from the workspace root after `pnpm install --frozen-lockfile`. The first command builds the production bundles and measures Electron. Both targets run in the background. Leave the machine idle for consistent timings.

```sh
pnpm bench:app
pnpm bench:app --target both --runs 5 --check
```

The desktop test needs a display. On headless Linux, run `xvfb-run -a pnpm bench:app --runs 3 --check`. The optional `--target web` or `--target both` uses Playwright's Chromium when installed, or local Google Chrome. Install Chromium if needed with `pnpm --filter gt-page-desktop exec playwright-core install chromium`.

To rerun an existing build and get machine-readable output without build logs, run

```sh
node apps/desktop/bench/run.mjs --target both --runs 5 --json
```

By default the runner opens the built app with the pinned Electron binary. To measure a packaged application after `pnpm package:desktop`, pass `--executable` with the absolute path to its executable. On a Mac, use the binary inside `GT Page.app/Contents/MacOS`.

## What the timings cover

Each target gets five trials by default. Each trial uses a new temporary profile, edits a real draft, closes the process, then starts a second process with the same profile. The runner removes each profile when the trial ends. It checks the saved text and highlights after restart. No accounts or API keys are needed.

| Metric         | Measurement                                                                                                               | Budget in ms |
| -------------- | ------------------------------------------------------------------------------------------------------------------------- | -----------: |
| `coldStart`    | Process launch to a laid-out, editable ProseMirror document in a fresh profile                                            | median 2,000 |
| `typing`       | Keydown to a task after the next animation frame for each input, a proxy for paint latency                                |       p95 50 |
| `initialGrade` | Insertion of 1,000 words to the first frame with the expected grade, word count, issue count and passive voice highlights |   median 500 |
| `regrade`      | Final edit to the frame with the updated result, including a newly highlighted word                                       |   median 350 |
| `reopen`       | New process launch to the editable saved draft                                                                            | median 2,000 |

The runner types 36 characters with a 20 ms delay per key. It checks live results against the public `gt-grader` API. Both grading timers start at `beforeinput` and include the editor's debounce, worker, decoration and UI work. For engine-only performance use `pnpm bench:grader` and `pnpm bench:sessions`.

Startup includes Playwright launch and connection overhead. Each desktop process renders in a hidden window with background throttling disabled. The runner checks that the window stays hidden and unfocused. Startup measures editor readiness and excludes the OS window animation. The web test launches a headless browser against a running production preview on a temporary loopback port. Build time and server setup are excluded. Operating system file caches remain intact. Compare results on the same machine and display with the same browser version.

The report includes median, nearest-rank p95, sample count and a budget for each metric. Typing also reports p95 for three intervals from keydown to input, input to the frame callback and frame callback to the next task. These can come from different keys, so their p95 values don't add up to the overall p95. Missing samples, unexpected connection controls, an inactive worker and incorrect grading or persistence fail every run.

## Comparing desktop builds

CI runs the web benchmark in headless Chrome on Ubuntu. On macOS it builds and installs two DMGs on the same runner. The baseline is the pull request's base commit or, on main, the first parent of the commit under test. Each app uses its own locked dependencies and grader. Both use the same benchmark script.

The Mac runner can vary between jobs and stays busy for a while after packaging an app. To tell a slowdown from a slow machine, CI

- turns off Spotlight indexing before installing anything
- opens each app once without counting it, because macOS checks a new app on its first launch
- waits until the CPU is under 20% busy for five seconds in a row, for up to 90 seconds
- times seven pairs of trials, alternating which app runs first

A metric counts as slower if most pairs and the median trial both exceed the baseline by **25% and a minimum**. The minimum is 100 ms for `coldStart` and `reopen`, 50 ms for `initialGrade` and `regrade`, and 10 ms for the p95 of `typing`. It keeps small changes on fast machines from failing a build. Any metric except typing also counts as slower if it goes over its budget while the baseline stays within it.

If any metric is slower, CI waits for a quiet machine again and runs nine fresh pairs. The job fails only if the same metric is slower in both rounds. A machine that puts both builds over budget doesn't fail the job. The job summary shows the CPU, the wait, every pair and, if the machine stayed busy, the processes responsible. All web budgets are unchanged.

To repeat a comparison, run this from the new build's workspace after packaging both revisions. Set `BASE` to the baseline checkout and both binary variables to the installed executables.

```sh
node apps/desktop/bench/run.mjs --target desktop --runs 7 --check \
  --executable "$HEAD_BINARY" --base-workspace "$BASE" --base-executable "$BASE_BINARY"
```

For absolute performance tracking, run `pnpm bench:app --target desktop --runs 5 --check` on the same idle Mac and display over time. Without a baseline, `--check` enforces all five budgets, including 50 ms for typing. Use `--json` with the built app to record the CPU, versions and timing breakdowns.
