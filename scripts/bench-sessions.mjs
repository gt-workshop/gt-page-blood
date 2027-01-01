// Build gt-grader first. Run each case in a separate Node process to isolate
// the heap and peak RSS. Elapsed times are in ms, including async completion.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { Grader } from '../npm/grader/dist/index.js';
import { passages } from '../npm/grader/dist/plugins.js';

const opens = 5;
const edits = 25;
const options = { historyBytes: 0, concurrency: 8 };

// Each paragraph contains ten distinct ten-word sentences. Every edit changes
// the same six-digit identifier to a new value, preserving document length.
function fixture(words) {
  return Array.from({ length: words / 100 }, (_, block) =>
    Array.from({ length: 10 }, (_, i) => {
      const id = 100000 + block * 10 + i;
      return `The team recorded sample ${id} before the next morning meeting.`;
    }).join(' ')
  ).join('\n');
}

function mockPlugin(calls, index, asyncMode, scope) {
  const name = 'sample-' + index;
  function check({ text }) {
    calls[index]++;
    const match = text.indexOf('sample 9');
    // Keep the number of returned findings constant as plugins are added.
    if (match === -1 || index !== 0) return [];
    const start = match + 'sample '.length;
    return [{ type: 'edited', range: { start, end: start + 6 } }];
  }
  if (!asyncMode) return { name, scope, mode: 'sync', run: check };
  return {
    name,
    scope,
    mode: 'async',
    async run(context) {
      // Exercise scheduling and completion without network or timer noise.
      await Promise.resolve();
      context.signal.throwIfAborted();
      return check(context);
    },
  };
}

function timings(values) {
  values.sort((a, b) => a - b);
  const percentile = (p) =>
    Number(values[Math.ceil(values.length * p) - 1].toFixed(4));
  return { median: percentile(0.5), p95: percentile(0.95) };
}

function retainedBytes() {
  global.gc();
  const { heapUsed, arrayBuffers } = process.memoryUsage();
  return heapUsed + arrayBuffers;
}

async function measure(words, count, kind) {
  const text = fixture(words);
  const from = text.indexOf(String(100000 + words / 20));
  assert.ok(from > 0);
  const baseline = new Grader({ plugins: [] }).grade(text);
  assert.equal(baseline.counts.words, words);
  assert.equal(baseline.counts.sentences, words / 10);
  const calls = Array(count).fill(0);
  const passageMode = kind === 'passage';
  const asyncMode = kind === 'async' || passageMode;
  // Share the scope across all plugins. Each 100-word paragraph forms one passage.
  const scope = passageMode
    ? passages({ minWords: 50, targetWords: 150 })
    : 'sentence';
  const initialCalls = words / (passageMode ? 100 : 10);
  const plugins = calls.map((_, i) => mockPlugin(calls, i, asyncMode, scope));
  const grader = kind === 'default' ? new Grader() : new Grader({ plugins });
  const open = [];
  const retained = [];
  const samples = { apply: [], update: [] };

  function verify({ result, pending, errors }, changes) {
    assert.deepEqual(errors, []);
    assert.deepEqual(pending, []);
    assert.deepEqual(result.counts, baseline.counts);
    assert.equal(result.score, baseline.score);
    assert.deepEqual(
      result.issues,
      count && changes
        ? [{ type: 'sample-0.edited', range: { start: from, end: from + 6 } }]
        : []
    );
    for (const total of calls)
      assert.equal(total, initialCalls + changes, 'unexpected plugin calls');
  }

  // Warm up once, then start each measured trial with an empty session.
  for (let trial = 0; trial <= opens; trial++) {
    calls.fill(0);
    const before = retainedBytes();
    const start = performance.now();
    const session = grader.createSession(options);
    let state = session.update(text);
    if (asyncMode) state = await session.flush();
    const elapsed = performance.now() - start;
    const bytes = retainedBytes() - before;
    verify(state, 0);
    if (trial) {
      open.push(elapsed);
      retained.push(bytes);
    }

    // Reuse the last session. Exclude fixture preparation and assertions.
    if (trial === opens) {
      let changes = 0;
      for (let i = -5; i < edits; i++) {
        for (const method of ['apply', 'update']) {
          const insert = String(900000 + ++changes);
          const edit = { from, to: from + 6, insert };
          const next = text.slice(0, from) + insert + text.slice(edit.to);
          const begin = performance.now();
          state =
            method === 'apply' ? session.apply(edit) : session.update(next);
          if (asyncMode) state = await session.flush();
          const ms = performance.now() - begin;
          verify(state, changes);
          if (i >= 0) samples[method].push(ms);
        }
      }
    }
    session.dispose();
  }
  return {
    words,
    kind,
    plugins: count,
    callsPerEdit: count,
    openMs: timings(open),
    applyMs: timings(samples.apply),
    updateMs: timings(samples.update),
    retainedKiB: Math.round(timings(retained).median / 1024),
    peakProcessMiB: Math.ceil(process.resourceUsage().maxRSS / 1024),
  };
}

if (process.argv[2] === '--measure') {
  const [, , , words, count, kind] = process.argv;
  console.log(
    JSON.stringify(await measure(Number(words), Number(count), kind))
  );
} else {
  const results = [];
  for (const words of [1000, 10000, 100000]) {
    for (const [kind, counts] of Object.entries({
      default: [0],
      sync: [0, 1, 10, 100],
      async: [1, 10, 100],
      passage: [1, 10, 100],
    })) {
      for (const count of counts) {
        const row = execFileSync(process.execPath, [
          '--expose-gc',
          import.meta.filename,
          '--measure',
          String(words),
          String(count),
          kind,
        ]);
        results.push(JSON.parse(row));
      }
    }
  }
  console.log(
    JSON.stringify(
      {
        node: process.version,
        opens,
        editsPerMethod: edits,
        options,
        workload:
          'Unique 10-word sentences, 100-word paragraphs, one changed sentence. The default row uses built-in checks. Explicit plugin lists replace defaults. Async and passage mocks await one microtask. Passage mocks share a scope with a 50-word minimum and 150-word target.',
        memory:
          'Median post-GC heap and ArrayBuffer delta over the input and grader. Peak RSS includes the entire process.',
        results,
      },
      null,
      2
    )
  );
}
