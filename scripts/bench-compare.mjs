// Compare the built grader with a baseline on the same machine and fail on a
// large regression. The baseline is a Git ref or a published version:
//   node scripts/bench-compare.mjs --base origin/main
//   node scripts/bench-compare.mjs --base npm:latest [--report-only]
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  appendFileSync,
  globSync,
  mkdtempSync,
  readFileSync,
  rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

export const limit = 1.25;
const rounds = 5;
const confirmationRounds = 9;
const root = resolve(import.meta.dirname, '..');

const median = (values) => {
  const sorted = values.toSorted((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
};

/** Pairs ran back to back, so slow periods on the machine affect both sides. */
export function ratioOf(pairs) {
  return median(pairs.map(({ base, head }) => head / base));
}

/** A regression must exceed the limit again in a fresh, longer set of runs. */
export function compare(name, runPairs) {
  const first = runPairs(name, rounds);
  if (!first) return { name, status: 'new' };
  let pairs = first;
  let regressed = ratioOf(first) > limit;
  if (regressed) {
    pairs = runPairs(name, confirmationRounds);
    regressed = ratioOf(pairs) > limit;
  }
  return {
    name,
    status: regressed ? 'regression' : 'ok',
    base: median(pairs.map(({ base }) => base)),
    head: median(pairs.map(({ head }) => head)),
    ratio: ratioOf(pairs),
  };
}

// Number each paragraph so repeated prose cannot be served from a cache.
function prose(words) {
  const passages = globSync('npm/grader/evals/dev/*.jsonl', { cwd: root })
    .sort()
    .flatMap((path) =>
      readFileSync(join(root, path), 'utf8').trim().split('\n')
    )
    .map((line) => JSON.parse(line).text.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  assert.ok(passages.length > 0, 'The evaluation corpus is empty');
  const paragraphs = [];
  for (let count = 0, i = 0; count < words; i++) {
    const text = `Sample ${100000 + i} arrived. ${passages[i % passages.length]}`;
    paragraphs.push(text);
    count += text.split(' ').length;
  }
  return paragraphs.join('\n');
}

const sessionOptions = { historyBytes: 0, concurrency: 8 };

async function timed(run) {
  const until = async (ms) => {
    const samples = [];
    const end = performance.now() + ms;
    do {
      const start = performance.now();
      await run();
      samples.push(performance.now() - start);
    } while (performance.now() < end || samples.length < 3);
    return samples;
  };
  await until(150);
  return median(await until(250));
}

function editor(grader, method) {
  const text = prose(100_000);
  const from = text.indexOf('Sample ', text.length / 2) + 'Sample '.length;
  const session = grader.createSession(sessionOptions);
  session.update(text);
  let id = 500000;
  return timed(() => {
    const insert = String(++id);
    if (method === 'apply') session.apply({ from, to: from + 6, insert });
    else session.update(text.slice(0, from) + insert + text.slice(from + 6));
  });
}

// Times are in ms. The memory scenario returns bytes.
const scenarios = {
  'grade a paragraph': ({ Grader }) => {
    const grader = new Grader();
    const text = prose(100);
    // One call is too short to time by itself.
    return timed(() => {
      for (let i = 0; i < 20; i++) grader.grade(text);
    }).then((ms) => ms / 20);
  },
  'grade 10,000 words': ({ Grader }) => {
    const grader = new Grader();
    const text = prose(10_000);
    return timed(() => grader.grade(text));
  },
  'grade 100,000 words': ({ Grader }) => {
    const grader = new Grader();
    const text = prose(100_000);
    return timed(() => grader.grade(text));
  },
  'open a 10,000-word session': ({ Grader }) => {
    const grader = new Grader();
    const text = prose(10_000);
    return timed(() => {
      const session = grader.createSession(sessionOptions);
      session.update(text);
      session.dispose();
    });
  },
  'apply an edit in 100,000 words': ({ Grader }) =>
    editor(new Grader(), 'apply'),
  'replace the text of 100,000 words': ({ Grader }) =>
    editor(new Grader(), 'update'),
  'run 10 async plugins on 10,000 words': ({ Grader }) => {
    const plugins = Array.from({ length: 10 }, (_, i) => ({
      name: 'sample-' + i,
      scope: 'sentence',
      mode: 'async',
      run: async () => [],
    }));
    const grader = new Grader({ plugins });
    const text = prose(10_000);
    return timed(async () => {
      const session = grader.createSession(sessionOptions);
      session.update(text);
      await session.flush();
      session.dispose();
    });
  },
  'memory held by a 100,000-word session': ({ Grader }) => {
    const grader = new Grader();
    const text = prose(100_000);
    const used = () => {
      global.gc();
      const { heapUsed, arrayBuffers } = process.memoryUsage();
      return heapUsed + arrayBuffers;
    };
    grader.grade(text);
    const before = used();
    const session = grader.createSession(sessionOptions);
    session.update(text);
    const bytes = used() - before;
    session.dispose();
    return bytes;
  },
};

// A fresh process per sample isolates the heap and the JIT.
function sample(name, dist) {
  return Number(
    execFileSync(
      process.execPath,
      ['--expose-gc', import.meta.filename, '--measure', name, '--dist', dist],
      { encoding: 'utf8' }
    )
  );
}

function pairRunner(baseDist, headDist) {
  return (name, count) => {
    const pairs = [];
    for (let i = 0; i < count; i++) {
      const pair = {};
      for (const side of i % 2 ? ['head', 'base'] : ['base', 'head']) {
        try {
          pair[side] = sample(name, side === 'base' ? baseDist : headDist);
        } catch (error) {
          if (side === 'head') throw error;
          // The baseline can predate an API that this scenario uses. Still
          // run the scenario on the head, which must not fail.
          sample(name, headDist);
          return;
        }
      }
      pairs.push(pair);
    }
    return pairs;
  };
}

function prepareBaseline(base, directory) {
  const run = (command, args, cwd = root) =>
    execFileSync(command, args, { cwd, stdio: ['ignore', 2, 2] });
  if (base.startsWith('npm:')) {
    const name = 'gt-grader@' + base.slice('npm:'.length);
    run('npm', ['pack', name, '--pack-destination', directory]);
    const [archive] = globSync('*.tgz', { cwd: directory });
    run('tar', ['-xzf', archive], directory);
    return join(directory, 'package/dist');
  }
  const checkout = join(directory, 'checkout');
  run('git', ['worktree', 'add', '--detach', checkout, base]);
  run('pnpm', ['install', '--frozen-lockfile'], checkout);
  run('pnpm', ['--filter', 'gt-grader', 'build'], checkout);
  // It was in packages/ before the packages were rewritten in Blood.
  const [dist] = globSync(['npm/grader/dist', 'packages/grader/dist'], {
    cwd: checkout,
  });
  return join(checkout, dist);
}

function report(base, results) {
  const format = (name, value) =>
    name.startsWith('memory')
      ? (value / 1024 / 1024).toFixed(1) + ' MiB'
      : value.toFixed(3) + ' ms';
  const rows = results.map(({ name, status, ratio, ...result }) => {
    if (status === 'new')
      return `| ${name} | n/a | n/a | n/a | not in baseline |`;
    const change = (ratio - 1) * 100;
    return `| ${name} | ${format(name, result.base)} | ${format(name, result.head)} | ${change > 0 ? '+' : ''}${change.toFixed(1)}% | ${status === 'regression' ? '**regression**' : 'ok'} |`;
  });
  return [
    '### gt-grader performance',
    '',
    `Compared with \`${base}\` on Node.js ${process.version}. The limit is +${Math.round((limit - 1) * 100)}%.`,
    '',
    '| Scenario | Baseline | This build | Change | Result |',
    '| --- | --- | --- | --- | --- |',
    ...rows,
    '',
  ].join('\n');
}

if (import.meta.main) {
  const { values } = parseArgs({
    options: {
      base: { type: 'string' },
      'report-only': { type: 'boolean', default: false },
      measure: { type: 'string' },
      dist: { type: 'string' },
    },
  });
  if (values.measure) {
    const entry = pathToFileURL(join(values.dist, 'index.js')).href;
    console.log(await scenarios[values.measure](await import(entry)));
  } else {
    assert.ok(values.base, 'Pass --base with a Git ref or npm:<version>');
    const directory = mkdtempSync(join(tmpdir(), 'gt-grader-bench-'));
    try {
      const baseDist = prepareBaseline(values.base, directory);
      const runPairs = pairRunner(baseDist, join(root, 'npm/grader/dist'));
      const results = Object.keys(scenarios).map((name) =>
        compare(name, runPairs)
      );
      const summary = report(values.base, results);
      console.log(summary);
      if (process.env.GITHUB_STEP_SUMMARY)
        appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
      if (results.some(({ status }) => status === 'regression')) {
        console.error('gt-grader is much slower or uses much more memory.');
        if (!values['report-only']) process.exitCode = 1;
      }
    } finally {
      rmSync(directory, { recursive: true, force: true });
      if (!values.base.startsWith('npm:'))
        execFileSync('git', ['worktree', 'prune'], { cwd: root });
    }
  }
}
