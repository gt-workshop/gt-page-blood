import assert from 'node:assert/strict';
import test from 'node:test';
import { compareBuilds, comparisonSummary, failedChecks } from './compare.mjs';

function trial(typing, times) {
  return {
    coldStart: 500,
    initialGrade: 110,
    regrade: 90,
    reopen: 400,
    typing: Array(36).fill(typing),
    keyToInput: Array(36).fill(2),
    inputToFrame: Array(36).fill(typing - 3),
    frameToTask: Array(36).fill(1),
    ...times,
  };
}

// Each build runs once before timing starts. Make that run slow enough to
// fail every check if it were ever counted.
const warmUp = trial(5000, { coldStart: 9000, reopen: 9000 });

function compareTrials(pairs) {
  const queue = {
    base: [warmUp, ...pairs.map(([base]) => base)],
    head: [warmUp, ...pairs.map(([, head]) => head)],
  };
  return compareBuilds((side) => queue[side].shift(), 3);
}

const compareTyping = (pairs) =>
  compareTrials(pairs.map((pair) => pair.map((ms) => trial(ms))));
const compareStarts = (pairs) =>
  compareTrials(
    pairs.map((pair) => pair.map((coldStart) => trial(20, { coldStart })))
  );

test('a slow machine over budget on both builds passes, but fails without a baseline', async () => {
  const comparison = await compareStarts([
    [2450, 2400],
    [2300, 2500],
    [2600, 2419],
  ]);
  const { results } = comparison.rounds[0].head;
  assert.equal(comparison.rounds.length, 1);
  assert.deepEqual(comparison.regressed, []);
  assert.deepEqual(failedChecks(results, comparison), []);
  assert.deepEqual(
    failedChecks(results).map((row) => row.metric),
    ['coldStart']
  );
});

test('a repeated startup slowdown fails even within budget', async () => {
  const comparison = await compareStarts(Array(8).fill([500, 900]));
  const { results } = comparison.rounds[0].head;
  assert.deepEqual(comparison.regressed, ['coldStart']);
  const [failed, ...others] = failedChecks(results, comparison);
  assert.equal(failed.metric, 'coldStart');
  assert.equal(failed.exceeded, false);
  assert.deepEqual(others, []);
  assert.match(
    comparisonSummary(comparison, 'Mac'),
    /Regression confirmed: coldStart/
  );
});

test('crossing a budget that the base meets fails below the 25% margin', async () => {
  const comparison = await compareStarts(Array(8).fill([1900, 2100]));
  assert.deepEqual(comparison.regressed, ['coldStart']);
});

test('a few stalls cannot outweigh the median', async () => {
  // Two of three pairs look slower, but the typical trial is the same.
  const comparison = await compareTyping([
    [100, 130],
    [20, 100],
    [100, 20],
  ]);
  assert.equal(comparison.rounds.length, 1);
  assert.deepEqual(comparison.regressed, []);
});

test('a slowdown must clear both thresholds and recur in fresh pairs', async () => {
  const first = [
    [20, 35],
    [100, 130],
    [50, 90],
  ];
  const second = [
    [20, 30],
    [100, 125],
    [100, 120],
    [20, 34],
    [20, 38],
  ];
  const result = await compareTyping([...first, ...second]);
  assert.deepEqual(
    result.rounds.map(({ metrics }) => metrics[0].pairs.length),
    [3, 5]
  );
  assert.deepEqual(result.regressed, []);
});

test('the same metric must be slower in both rounds', async () => {
  const typing = [trial(20), trial(60)];
  const startup = [trial(20), trial(20, { coldStart: 1000 })];
  const result = await compareTrials([
    ...Array(3).fill(typing),
    ...Array(5).fill(startup),
  ]);
  assert.equal(result.rounds.length, 2);
  assert.deepEqual(result.regressed, []);
});

test('warms up once, settles before each round and alternates order', async () => {
  const order = [];
  const result = await compareBuilds(
    (side) => {
      order.push(side);
      return trial(side === 'base' ? 20 : 35);
    },
    3,
    async () => {
      order.push('settle');
      return order.length < 5
        ? { seconds: 5, settled: true }
        : { seconds: 90, settled: false, load: 0.5, busiest: ['mds 80%'] };
    }
  );
  const pairs = Array(4).fill(['base', 'head', 'head', 'base']).flat();
  assert.deepEqual(order, [
    'base',
    'head',
    'settle',
    ...pairs.slice(0, 6),
    'settle',
    ...pairs.slice(6),
  ]);
  assert.deepEqual(result.regressed, ['typing']);
  const summary = comparisonSummary(result, 'Mac');
  assert.match(summary, /quiet after 5 s/);
  assert.match(summary, /50% busy after 90 s. Busiest: mds 80%/);
});

test('rejects insufficient runs, incomplete diagnostics and broken probes', async () => {
  await assert.rejects(
    compareBuilds(() => trial(30), 2),
    /three pairs/
  );
  await assert.rejects(
    compareBuilds(() => ({ ...trial(20), frameToTask: [] }), 3),
    /frameToTask/
  );
  await assert.rejects(
    compareBuilds(() => trial(NaN), 3),
    /typing|invalid timing/i
  );
  await assert.rejects(
    compareBuilds(() => {
      throw new Error('missing worker');
    }, 3),
    /missing worker/
  );
});
