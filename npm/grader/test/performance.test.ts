import assert from 'node:assert/strict';
import { statSync } from 'node:fs';
import test from 'node:test';
import { loadDev } from '../benchmark/corpus.ts';
import {
  benchmark,
  performanceDelta,
  timings,
} from '../benchmark/performance.ts';

test('timings use nearest ranks and keep submillisecond precision', () => {
  const samples = Array.from({ length: 21 }, (_, i) => (21 - i) / 10);
  assert.deepEqual(timings(samples), { median: 1.1, p95: 2 });
  assert.deepEqual(timings([0.123456]), { median: 0.1235, p95: 0.1235 });
  assert.throws(() => timings([]));
});

test('public benchmarks time the built package and preserve it during packing', () => {
  const entries = [
    ['gt-grader', 'dist/index.js'],
    ['@gt-grader/core', '../core/dist/index.js'],
    ['@gt-grader/en', '../en/dist/index.js'],
    ['@gt-grader/en-us', '../en_us/dist/index.js'],
  ] as const;
  const before = entries.map(([, path]) => statSync(path));
  const { rows } = loadDev();
  const metrics = benchmark(rows, 1);
  const { warm, coldStart, packages: sizes } = metrics;
  assert.ok(warm.callsPerBatch >= 1000);
  assert.equal(warm.callsPerBatch % rows.length, 0);
  assert.ok(
    Number.isFinite(metrics.callsPerSecond) && metrics.callsPerSecond > 0
  );
  assert.equal(coldStart.samples, 1);
  assert.ok(coldStart.importMs.median > 0);
  assert.ok(coldStart.firstGradeMs.median > 0);
  assert.ok(coldStart.processToResultMs.median >= coldStart.totalMs.median);
  // With one observation the phases must sum to the total, up to rounding.
  assert.ok(
    Math.abs(
      coldStart.importMs.median +
        coldStart.firstGradeMs.median -
        coldStart.totalMs.median
    ) < 0.0002
  );
  assert.equal(metrics.jsBytes, before[0].size);
  assert.equal(metrics.plugins.jsBytes, statSync('dist/plugins.js').size);
  for (const [i, [name, path]] of entries.entries()) {
    const { packedBytes, unpackedBytes } = sizes[name];
    assert.ok(packedBytes > 0 && packedBytes < unpackedBytes, name);
    assert.ok(unpackedBytes > before[i].size, name);
    assert.equal(statSync(path).mtimeMs, before[i].mtimeMs, name);
  }

  const changed = structuredClone(metrics);
  changed.callsPerSecond += 100;
  changed.coldStart.totalMs.median -= 0.2;
  changed.packages['gt-grader'].packedBytes += 23;
  const delta = performanceDelta(metrics, changed);
  assert.equal(delta.callsPerSecond, 100);
  assert.deepEqual(delta.coldStart.totalMs, { median: -0.2, p95: 0 });
  assert.deepEqual(delta.packages['gt-grader'], {
    packedBytes: 23,
    unpackedBytes: 0,
  });
  assert.equal(delta.gzipBytes, 0);
});
