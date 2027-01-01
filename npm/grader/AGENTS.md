# Working on en-US readability

Read [the function contract](README.md) and [evaluation protocol](evals/README.md). Work within the role assigned for this round. Keep algorithm, corpus and evaluator changes in separate commits. The public evaluation locale is `en-US`. The package defaults to `en-US`, accepts `en` for the same configuration and needs a caller's sentence formula for any other tag.

## Start a round

1. The coordinator pins a benchmark revision and public corpus. Use the Node and pnpm versions in the repo and run `pnpm install --frozen-lockfile`. Use separate checkouts for parallel candidates because builds replace `dist/` and reports.
2. Run `pnpm eval` on the incumbent. Keep a copy of `reports/dev.json` outside the checkout. Give implementation agents the public cases, their results and one goal per agent, such as better sentence boundaries or fewer false positives in usage checks.
3. Give challenge authors the public contract and an area to probe. Have them establish expectations independently of predictions. They may work in parallel, but additions start a new comparison round. Rerun both candidates on precisely the same inputs.

## Implementation agents

- Change the Blood code in `packages/grader` and focused implementation tests only. `packages/npm` gives it the shape of the npm packages, and `src/` adds the few types that Blood can't express. Read [the guide to our packages](../../packages/AGENTS.md) first. Coordinate ownership of the core engine, English segmenter and writing rules. Preserve the synchronous `Grader` and `grade` exports, result shape, original UTF-16 offsets and the independent package builds.
- Keep the implementation deterministic, offline and dependency-free. No hidden state between calls, network access, model weights, runtime file access, evaluation imports or answers keyed to examples. Use general linguistic rules. Keep the evaluator, public labels and package settings fixed.
- Run `pnpm eval --compare /path/to/incumbent.json`. Inspect both gains and regressions, including examples outside the target group. Report the revision, corpus hash, per-group results, minified bytes, throughput on the same machine and unresolved limitations.

## Challenge authors

- Write new, independently labeled UTF-8 JSONL under `evals/dev/` and update the [data register](evals/README.md#data-register). Leave the scorer, harness and contract tests alone. Use original or appropriately licensed material.
- Pair a trap with nearby ordinary prose. Include positive and negative examples, repeated occurrences, Unicode variants and rewrites that preserve meaning. Label only what a general US reader can reasonably judge. Record ambiguous assumptions.
- Keep failures visible. Correct a mistaken label with a documented reason and independent review. Once labels are fixed, measure the incumbent again and report the new failure modes.

## Independent evaluator

Review the harness separately. Freeze a disjoint external corpus and its SHA-256 before running a candidate. Follow [the blind procedure](evals/README.md#blind-evaluation). Withhold raw cases, IDs and per-example results from implementation agents. Report aggregate results and whether the material has received human review. A passing public suite alone cannot establish reading-grade accuracy.

## Handoff

Run `pnpm check:changed` from the workspace root. It includes lint, types, the tests in Blood and in JavaScript, size, `pnpm eval` and the packages as npm gets them. The coordinator checks the diff for role separation, verifies parity between the bundled grader and the core with the same language configuration, and records which candidate was tested. Keep private corpora, credentials, generated bundles, reports and downloaded reference code out of Git.
