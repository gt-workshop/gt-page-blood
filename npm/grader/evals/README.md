# Evaluating readability

Run the commands below from `npm/grader`.

`pnpm eval` rebuilds the minified ESM entry point, runs the public cases and writes `reports/dev.json`. The runner checks full output reproducibility by replaying inputs in reverse order. It uses the public function for all counts, grades and findings. It calls the [English workspace package](../../en) from the same checkout for exact sentence spans, since the public API returns only the count.

One row earns one point when **all** its expectations pass. The report gives totals by group, per-row failures with expected and actual values, Git revision, Node version, SHA-256 hashes of the bundle, evaluation code and public corpus, and [performance measurements](#performance-benchmarks).

```sh
pnpm eval
cp reports/dev.json /tmp/readability-incumbent.json
# After changing only the candidate
pnpm eval --compare /tmp/readability-incumbent.json
```

Comparison reports list IDs gained and lost. A comparison exits with status 1 after saving the report if any previously passing row fails, even when gains offset the loss. Review each loss before accepting a new baseline. A run without `--compare` leaves individual misses visible as diagnostics. The runner rejects a different corpus or benchmark hash. Rerun both builds against the same fixtures and evaluator after either changes. The public hash uses filename order, strips trailing whitespace at each file end and joins files with one newline. Preserve the original JSON string content, including decomposed characters. Invalid data, a build failure or nondeterministic output fails the run.

The public report also breaks down two kinds of checks.

- `rules` counts checked rows and exact spans by qualified type. Only rows that name the rule in `check` contribute. Each matching type and UTF-16 range earns credit once. Extra predictions count as false positives and missed labels count as false negatives. `partial` counts extra predictions overlapping a missed label of the same type. These earn no credit. Precision divides exact matches by predictions and recall divides them by labels. A zero denominator gives `null`.
- `pairs` counts correct, tied and reversed `harder` comparisons by group. Only a strictly higher score for the harder passage passes.

## Performance benchmarks

Run `pnpm bench:grader` at the workspace root for the full benchmark. `pnpm eval` records the same short-text, startup and size measurements in `reports/dev.json`. With `--compare`, `comparison.performanceDelta` shows the candidate minus the baseline in calls per second, milliseconds and bytes. Positive throughput means faster grading. Positive times and sizes mean more time or bytes. Performance differences are diagnostic and do not affect case scores or the exit status.

| Measurement    | Method                                                                                                                                                                                                                                                                                                                          |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Warm grading   | After two warmup batches, run 21 timed batches. Each batch grades all primary public texts in order, repeating complete passes until it includes at least 1,000 calls. `callsPerSecond` uses the median batch duration. `warm.batchMs` reports median and p95 for a whole batch.                                                |
| Cold start     | In each of 21 fresh Node processes, dynamically import `gt-grader` and call `grade` once on the same ten-word sample. `coldStart` reports median and p95 for import, first grade and their combined time. `processToResultMs` also includes Node startup through the first result. Each total is timed within a single process. |
| JavaScript     | `jsBytes` and `gzipBytes` measure the built main entry and its level-9 gzip size. `plugins` measures the separate plugin entry.                                                                                                                                                                                                 |
| Distribution   | `packages` gives each of the four libraries’ compressed tarball bytes and the sum of its unpacked file lengths, including types and documentation. `pnpm pack --ignore-scripts` uses the existing build and system `tar` streams the contents. The bundled grader installs independently.                                       |
| Long documents | `pnpm bench:grader` also grades 10,000, 100,000 and 500,000 words in separate processes. Each reports median time over five warmed calls, words per second and peak process memory including input and results.                                                                                                                 |

The cold processes disable Node's compile cache and clear `NODE_OPTIONS`. Each first result must match the parent grader. Timings exclude installation, download and process shutdown. The operating system may cache files. Percentiles use nearest rank. Compare repeated runs on the same machine with the same Node and pnpm versions under similar load. Use `pnpm size` to skip timings or `pnpm bench:sessions` at the workspace root to measure edits. Blind qualification skips the public benchmarks.

## Writing cases

Add one UTF-8 JSON object per line to a `.jsonl` file directly in [dev/](dev). Assign a unique kebab-case `id`, a kebab-case `group`, `locale: "en-US"` and a `text` string. Use at least one expectation. An optional `note` explains judgment calls. IDs and primary texts must be unique across the corpus after NFC normalization. NUL and unpaired surrogates belong in the contract tests.

```jsonl
{"id":"dialogue-check","locale":"en-US","group":"boundaries","text":"“Ready?” she asked. We left.","sentences":2,"segments":["“Ready?” she asked.","We left."]}
{"id":"second-use","locale":"en-US","group":"usage","text":"A monthly check runs monthly.","check":["adverb"],"issues":[{"type":"adverb","match":"monthly","occurrence":2}]}
{"id":"active-control","locale":"en-US","group":"usage","text":"We wrote the letter.","check":["passive"],"issues":[]}
{"id":"longer-rewrite","locale":"en-US","group":"rewrites","text":"Please start now.","harder":"Please commence the procedure immediately."}
```

- `letters`, `words` and `sentences` check nonnegative integer totals. `segments` checks exact strings in order, including trailing punctuation and closing quotes.
- Supply `check` and `issues` together. Expect every occurrence for the listed types, including overlapping issues. Omit unrelated types. Use an empty array for a negative control. `match` is an exact substring in the original text. `occurrence` counts nonoverlapping literal matches from one and defaults to the first. The evaluator converts these to half-open UTF-16 ranges. It expects the `difficulty.` prefix for `hard` and `veryHard` and the `english.` prefix for the other checks.
- `equivalent` requires identical word, letter and sentence counts and an identical score. Offsets may legitimately change.
- `harder` requires a strictly higher integer score than `text`. A tie fails. A rewrite should keep the meaning close enough for a reader to compare the two.

## Data register

Of the original 255 cases, seven came from a reviewer and agents wrote the rest without inspecting scorer predictions. The later segmentation cases include known regressions and new source-informed challenges. The labels are provisional and have no independent human validation. These are public development fixtures for contributors with repository access.

| File                                                         | Origin and coverage                                                                                                                                      |
| ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [editorial-en-us.jsonl](dev/editorial-en-us.jsonl)           | 100 original cases covering counts, Unicode equivalence, boundaries, scoped style checks and paired rewrites.                                            |
| [contrast-en-us.jsonl](dev/contrast-en-us.jsonl)             | 34 cases in 17 contrasts from a second authoring round. Changes in context distinguish titles, addresses, attribution, negatives and modifiers.          |
| [rewrites-en-us.jsonl](dev/rewrites-en-us.jsonl)             | 24 pairs from a separate challenge author. They probe embedded clauses, sentence length, vocabulary and short technical expressions for non-specialists. |
| [round-two-en-us.jsonl](dev/round-two-en-us.jsonl)           | 70 cases from an independent agent. The 34 rewrite pairs probe specialist terms, word senses, matched lengths, embedding and formal prose.               |
| [reviewer-en-us.jsonl](dev/reviewer-en-us.jsonl)             | Seven examples supplied by the user and 20 independently written controls probe passive voice and adverbs.                                               |
| [review-split-en-us.jsonl](dev/review-split-en-us.jsonl)     | 20 examples from the segmentation review, including 15 reported failures, a country abbreviation and four controls.                                      |
| [prose-probe-en-us.jsonl](dev/prose-probe-en-us.jsonl)       | 26 original examples in 13 pairs by a challenge agent covering speech, asides, references, initials, time and pauses.                                    |
| [word-probe-en-us.jsonl](dev/word-probe-en-us.jsonl)         | 24 original examples in 12 pairs by another agent covering numerical typography, optional hyphens, web punctuation, names and contractions.              |
| [prose-review-en-us.jsonl](dev/prose-review-en-us.jsonl)     | 14 original cases by the word challenge author on dates, titles, responses and name boundaries.                                                          |
| [word-review-en-us.jsonl](dev/word-review-en-us.jsonl)       | 14 original cases by the prose challenge author on degrees, format characters, scientific notation, fractions, versions and web addresses.               |
| [boundary-audit-en-us.jsonl](dev/boundary-audit-en-us.jsonl) | 14 original cases in seven contrasts about names, quoted commands, place modifiers and sentence starts.                                                  |
| [token-audit-en-us.jsonl](dev/token-audit-en-us.jsonl)       | 14 original cases in seven contrasts about exponents, URLs, email, numeric ranges, stylized names and possessive speakers.                               |
| [difficulty-en-us.jsonl](dev/difficulty-en-us.jsonl)         | 10 original cases covering the 12-word minimum, both difficulty thresholds, repeated sentences and UTF-16 offsets.                                       |
| [term-senses-en-us.jsonl](dev/term-senses-en-us.jsonl)       | Six original sentences contrasting software instructions with legal, publishing and clinical uses.                                                       |

The author of the 34 rewrite pairs also wrote the remaining 36 cases in `round-two-en-us.jsonl` as punctuation contrasts, Unicode variants and scoped usage checks. All 70 cases are original and available for reuse with the repository. They assume a general US audience and await human review. Notes give the intended readings where context matters.

In `reviewer-en-us.jsonl`, the `reviewer-voice` and `reviewer-adverbs` groups preserve the user’s seven reported examples and judgments for use as development fixtures. An agent wrote the `control-voice` and `control-adverbs` groups for reuse with the repository. The controls vary grammatical roles, verb forms and Unicode composition.

Record authorship, reuse terms, transformations, reviewer status and reasons for any corrected labels when adding data. Keep real private documents outside this directory.

The segmentation review preserves examples whose predictions were already known. Challenge authors inspected the source, then fixed their own paired labels before scoring. These examples are available for reuse with the repository, pending human review. Notes identify intended readings of ambiguous names, quotations and punctuation.

The same two agents wrote the audit sets after reading the first candidate. The token cases draw on earlier exploratory probes. The authors pinned the new labels before running the comparison. Both files are available for reuse with the repository and await human review.

An independent challenge agent wrote the difficulty cases for reuse with the repository. The agent derived the labels from the documented formula and warning policy before running the grader. Pairs vary length from 11 to 12 words and bracket the rounded score thresholds with 9, 10, 13 and 14. The mixed passage uses both composed and decomposed accents. These checks test the warning policy. They await human review for reading difficulty.

The same agent wrote the term contrasts for reuse with the repository after reading the reported classification errors. The labels assume the specialist cost applies to court writs, a typed manuscript and intensive care. All six examples are long enough for a warning and use simple surrounding prose so that this cost can change the outcome. The agent set the expected spans before grading. The examples await human review.

## Blind evaluation

An independent evaluator prepares a separate JSONL file outside the checkout using the same schema, checks the judgments without seeing predictions and records the SHA-256 of the exact bytes before scoring. Use a trusted, reviewed build in an isolated offline environment with no credentials. The harness is a measurement tool and provides no security sandbox.

```sh
pnpm qualify /absolute/path/to/unseen.jsonl "$APPROVED_SHA256"
```

The runner rejects paths resolving inside the checkout, a mismatched digest, invalid labels, repeated public IDs and overlap with any public primary text or alternate under NFC. It replays all inputs, then emits only totals and build metadata to stdout and `reports/qualification.json`. Private examples, per-row failures and group names stay out of the report. Use the same pinned file for comparisons, then retire it if examples are disclosed. Report the review status and sample size alongside results. Human comprehension studies would be needed to validate the absolute grade scale.

## Second en-US evaluation

The comparison used the same runner and 255 public rows for both revisions. The scoring rules for the incumbent and candidate are preserved in `d805806` and `3e11148`, respectively. Bundle sizes and timings below are from the original runs. The public corpus SHA-256 was `45400e4e45abedf10d59ed8cf0326eb3e54b88c3d617beb1a84570263eaa89ec`.

| Evaluation                     | Incumbent | Candidate |
| ------------------------------ | --------: | --------: |
| Original development set       |   153/158 |   158/158 |
| New adversarial set            |     50/70 |     65/70 |
| Reviewer examples and controls |     12/27 |     27/27 |
| New blind rewrite pairs        |     36/40 |     37/40 |
| New blind language checks      |     34/36 |     35/36 |
| Previous blind set             |     60/60 |     60/60 |

The candidate gained 35 public cases and lost none. The original misses involving statistics, navigation, chess, printing and railways now pass. The five new misses involve lunar phases, variable stars, pasta texture, leaf pores and singing in rounds. These short expressions still scored below their explanations. Keep the labels intact for future rounds.

Independent agents supplied the new blind sets and a separate sample of 90 everyday sentences. The score stayed unchanged on all 90. These small agent-authored comparisons provide a check on overfitting. They cannot establish a population accuracy rate.

For an external research check, we compared both builds on all 4,724 labeled passages in the [CLEAR corpus by Crossley and colleagues](https://github.com/scrosseye/CLEAR-Corpus/tree/dbf1cf0df30bf6be8b0691d2c078b75043ca6199). Spearman rank correlation between the integer score and negative `BT_easiness`, with average ranks for ties, rose from 0.4995 to 0.5136. No passage matched a public input under NFC. The [teacher ratings](https://link.springer.com/article/10.3758/s13428-022-01802-x) measure relative difficulty. The coefficients remain hand-set. No CLEAR data was used for fitting or distributed with the package.

The minified bundle grew from 18,895 to 39,062 bytes (8,507 to 17,496 bytes gzipped). Local throughput on the public inputs fell from about 173,000 to 149,000 calls per second in Node 26.15.1. These are medians of seven alternating warmed runs of 40 passes over the primary texts. Timing depends on the machine and the mix of inputs.
