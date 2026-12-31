// One process per size so a previous run cannot set the RSS high-water mark.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Grader } from '../npm/grader/dist/index.js';

const sample = 'The report was quickly reviewed. We sent it home today.\n';
const rounds = 5;

function measure(words) {
  const grader = new Grader();
  const text = sample.repeat(words / 10);
  grader.grade(sample.repeat(500));
  const times = [];
  for (let round = 0; round < rounds; round++) {
    global.gc();
    const start = performance.now();
    const result = grader.grade(text);
    times.push(performance.now() - start);
    assert.equal(result.counts.words, words);
    assert.equal(result.counts.sentences, words / 5);
    assert.equal(result.issues.length, words / 5);
  }
  const medianMs = times.sort((a, b) => a - b)[Math.floor(rounds / 2)];
  return {
    words,
    characters: text.length,
    medianMs: Number(medianMs.toFixed(3)),
    wordsPerSecond: Math.round((1000 * words) / medianMs),
    peakProcessMiB: Math.ceil(process.resourceUsage().maxRSS / 1024),
  };
}

if (process.argv[2] === '--measure') {
  console.log(JSON.stringify(measure(Number(process.argv[3]))));
} else {
  // Keep the measurement workers free of the benchmark harness and corpus.
  process.chdir(fileURLToPath(new URL('../npm/grader/', import.meta.url)));
  const { loadDev } = await import('../npm/grader/benchmark/corpus.ts');
  const { benchmark } =
    await import('../npm/grader/benchmark/performance.ts');
  const { rows, hash } = loadDev();
  const metrics = benchmark(rows);
  const results = [10_000, 100_000, 500_000].map((words) =>
    JSON.parse(
      execFileSync(
        process.execPath,
        ['--expose-gc', import.meta.filename, '--measure', String(words)],
        {
          encoding: 'utf8',
        }
      )
    )
  );
  console.log(
    JSON.stringify(
      {
        node: process.version,
        corpusHash: hash,
        ...metrics,
        sample,
        rounds,
        results,
      },
      null,
      2
    )
  );
}
