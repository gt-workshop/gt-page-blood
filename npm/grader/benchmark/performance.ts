import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { grade } from '../dist/index.js';
import type { Example } from './corpus.ts';
import { distributionSizes } from './size.ts';

const text = 'The report was quickly reviewed. We sent it home today.';

export function timings(values: number[]) {
  assert.ok(values.length, 'At least one timing sample is required');
  const sorted = values.toSorted((a, b) => a - b);
  const percentile = (p: number) =>
    Number(sorted[Math.ceil(sorted.length * p) - 1].toFixed(4));
  return { median: percentile(0.5), p95: percentile(0.95) };
}

interface ColdSample {
  importMs: number;
  firstGradeMs: number;
  totalMs: number;
  processToResultMs: number;
  result: ReturnType<typeof grade>;
}

function coldStart(trials: number) {
  const expected = grade(text);
  const runs = Array.from({ length: trials }, () => {
    const output = execFileSync(
      process.execPath,
      ['benchmark/cold.mjs', text],
      {
        encoding: 'utf8',
        env: {
          ...process.env,
          NODE_OPTIONS: '',
          NODE_DISABLE_COMPILE_CACHE: '1',
        },
      }
    );
    const run: ColdSample = JSON.parse(output);
    assert.deepEqual(run.result, expected);
    return run;
  });
  return {
    samples: runs.length,
    text,
    importMs: timings(runs.map((r) => r.importMs)),
    firstGradeMs: timings(runs.map((r) => r.firstGradeMs)),
    // Summarize paired totals. Adding two percentiles would lose the pairing.
    totalMs: timings(runs.map((r) => r.totalMs)),
    processToResultMs: timings(runs.map((r) => r.processToResultMs)),
  };
}

export function benchmark(rows: Example[], trials = 21) {
  assert.ok(rows.length, 'Benchmark needs at least one input');
  const reps = Math.ceil(1000 / rows.length);
  const callsPerBatch = reps * rows.length;
  function batch() {
    const start = performance.now();
    for (let i = 0; i < reps; i++) {
      for (const row of rows) grade(row.text);
    }
    return performance.now() - start;
  }
  // Make the standalone benchmark warm even without an evaluation replay.
  batch();
  batch();
  const batchMs = timings(Array.from({ length: trials }, batch));
  return {
    platform: process.platform,
    arch: process.arch,
    callsPerSecond: Math.round((1000 * callsPerBatch) / batchMs.median),
    warm: { batches: trials, callsPerBatch, batchMs },
    coldStart: coldStart(trials),
    ...distributionSizes(),
  };
}

type PerformanceMetrics = ReturnType<typeof benchmark>;

export function performanceDelta(
  before: PerformanceMetrics,
  after: PerformanceMetrics
) {
  const timing = (
    previous: ReturnType<typeof timings>,
    current: ReturnType<typeof timings>
  ) => ({
    median: Number((current.median - previous.median).toFixed(4)),
    p95: Number((current.p95 - previous.p95).toFixed(4)),
  });
  const a = before.coldStart;
  const b = after.coldStart;
  const sizes = (name: keyof PerformanceMetrics['packages']) => ({
    packedBytes:
      after.packages[name].packedBytes - before.packages[name].packedBytes,
    unpackedBytes:
      after.packages[name].unpackedBytes - before.packages[name].unpackedBytes,
  });
  return {
    callsPerSecond: after.callsPerSecond - before.callsPerSecond,
    warm: { batchMs: timing(before.warm.batchMs, after.warm.batchMs) },
    coldStart: {
      importMs: timing(a.importMs, b.importMs),
      firstGradeMs: timing(a.firstGradeMs, b.firstGradeMs),
      totalMs: timing(a.totalMs, b.totalMs),
      processToResultMs: timing(a.processToResultMs, b.processToResultMs),
    },
    jsBytes: after.jsBytes - before.jsBytes,
    gzipBytes: after.gzipBytes - before.gzipBytes,
    plugins: {
      jsBytes: after.plugins.jsBytes - before.plugins.jsBytes,
      gzipBytes: after.plugins.gzipBytes - before.plugins.gzipBytes,
    },
    packages: {
      'gt-grader': sizes('gt-grader'),
      '@gt-grader/core': sizes('@gt-grader/core'),
      '@gt-grader/en': sizes('@gt-grader/en'),
      '@gt-grader/en-us': sizes('@gt-grader/en-us'),
    },
  };
}
