// Measures how long GT Page takes to open, to answer a key, to grade 1,000 words and to open again, beside the original.
//
//   pnpm bench:app                             builds both, and measures each five times
//   pnpm bench:app --runs 9 --check            fails if ours is over a limit
//   pnpm bench:desktop                         builds our app for this computer, and measures that
//   node tools/bench/run.mjs --only ours       what is built already, and only ours
//   node tools/bench/run.mjs --json            all numbers
//
// See README.md for what each number means.
import assert from 'node:assert/strict';
import { appendFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { parseArgs } from 'node:util';
import { inMarkdown, inWords, summarize } from './report.mjs';
import { VERSIONS } from './versions.mjs';

const { values } = parseArgs({
  options: {
    runs: { type: 'string', default: '5' },
    only: { type: 'string', multiple: true },
    check: { type: 'boolean' },
    json: { type: 'boolean' },
  },
});
const runs = Number(values.runs);
assert.ok(Number.isSafeInteger(runs) && runs > 0, 'Say how often: --runs 5');
const names = values.only ?? ['ours', 'original'];
for (const name of names)
  assert.ok(VERSIONS[name], `Use --only ${Object.keys(VERSIONS).join(' or ')}`);

const trials = Object.fromEntries(names.map((name) => [name, []]));
const started = [];
try {
  for (const name of names) {
    const version = { name, ...(await VERSIONS[name].start()) };
    started.push(version);
    // The first run doesn't count: a server here packs each file when somebody asks for it for the first time.
    await version.measure();
  }
  for (let run = 0; run < runs; run++) {
    // Each goes first every other time, so that they share how busy the machine is.
    const order = run % 2 ? started.toReversed() : started;
    for (const { name, measure } of order) trials[name].push(await measure());
  }
} finally {
  for (const { stop } of started) await stop();
}

const results = Object.fromEntries(
  names.map((name) => [name, summarize(trials[name])])
);
const machine = `${cpus()[0]?.model}, ${process.platform} ${process.arch}`;
if (values.json)
  console.log(JSON.stringify({ machine, runs, results }, null, 2));
else {
  console.log(`\n${machine}, ${runs} runs, in ms\n`);
  console.log(inWords(results));
}
if (process.env.GITHUB_STEP_SUMMARY)
  appendFileSync(
    process.env.GITHUB_STEP_SUMMARY,
    `### How fast GT Page is\n\n${machine}, ${runs} runs, in ms.\n\n${inMarkdown(results)}\n`
  );

// The original is there to compare with. Only ours has to stay within the limits.
const slow = names
  .filter((name) => VERSIONS[name].isOurs)
  .flatMap((name) =>
    results[name]
      .filter(({ isOver }) => isOver)
      .map((row) => ({ name, ...row }))
  );
for (const { name, metric, statistic, limit, ...row } of slow)
  console.error(
    `${name} takes ${row[statistic]} ms for ${metric}, and ${limit} is the limit.`
  );
if (values.check && slow.length) process.exitCode = 1;
