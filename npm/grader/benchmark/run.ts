import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { relative, isAbsolute, sep } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { grade, Grader } from '../dist/index.js';
import { adverb, defaultPlugins } from '../dist/plugins.js';
import { segment } from '../src/segment.ts';
import {
  digest,
  loadDev,
  parseCorpus,
  requireDisjoint,
  type Example,
} from './corpus.ts';
import { aggregate, evaluate, type Outcome } from './score.ts';
import { measure } from './size.ts';
import { performanceDelta, benchmark } from './performance.ts';

function split(text: string) {
  return segment(text).map(({ start, end }) => text.slice(start, end));
}

// The adverb check is off by default, so only rows that label it run it.
const every = new Grader({ plugins: [...defaultPlugins, adverb()] });

function run(rows: Example[]) {
  const samples = rows.flatMap((row) =>
    [row.text, row.harder, row.equivalent].filter(
      (s): s is string => s !== undefined
    )
  );
  const forward = samples.map((text) => grade(text));
  for (let i = samples.length - 1; i >= 0; i--) {
    if (!isDeepStrictEqual(forward[i], grade(samples[i]))) {
      throw new Error('Output changed on replay');
    }
  }
  return rows.map((row) =>
    evaluate(
      row,
      row.check?.includes('adverb') ? (text) => every.grade(text) : grade,
      split
    )
  );
}

function revision() {
  const git = (...args: string[]) =>
    execFileSync('git', args, {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  try {
    return (
      git('rev-parse', 'HEAD') + (git('status', '--porcelain') ? '-dirty' : '')
    );
  } catch {
    return null;
  }
}

const dev = loadDev();
const metadata = {
  revision: revision(),
  node: process.version,
  runnerHash: digest(
    [
      'run.ts',
      'score.ts',
      'corpus.ts',
      'size.ts',
      'pack.ts',
      'performance.ts',
      'cold.mjs',
    ]
      .map((name) => readFileSync('benchmark/' + name, 'utf8'))
      .join('\n')
  ),
  bundleHash: digest(readFileSync('dist/index.js')),
};

function save(name: string, data: object) {
  mkdirSync('reports', { recursive: true });
  writeFileSync(
    'reports/' + name + '.json',
    JSON.stringify(data, null, 2) + '\n'
  );
}

function compare(
  path: string,
  results: Outcome[],
  metrics: ReturnType<typeof benchmark>
) {
  const baseline = JSON.parse(readFileSync(path, 'utf8'));
  if (
    baseline.corpusHash !== dev.hash ||
    baseline.runnerHash !== metadata.runnerHash
  ) {
    throw new Error('Use the same evaluation code and corpus for both runs');
  }
  const passed = new Map<string, boolean>(
    baseline.results.map((o: Outcome) => [o.id, o.failures.length === 0])
  );
  const gained: string[] = [];
  const lost: string[] = [];
  for (const { id, failures } of results) {
    if (!passed.has(id)) throw new Error('Incomplete baseline');
    if (passed.get(id) && failures.length) lost.push(id);
    if (!passed.get(id) && !failures.length) gained.push(id);
  }
  return {
    baseline: baseline.bundleHash,
    gained,
    lost,
    performanceDelta: performanceDelta(baseline, metrics),
  };
}

function qualify(path: string, pin: string) {
  // Blind inputs must stay outside the entire checkout, including the editor.
  const workspace = realpathSync(new URL('../../../', import.meta.url));
  const external = relative(workspace, realpathSync(path));
  if (!external.startsWith('..' + sep) && !isAbsolute(external)) {
    throw new Error('Expected an external corpus');
  }
  const data = readFileSync(path);
  if (digest(data) !== pin) throw new Error('Bad digest');
  const rows = parseCorpus(
    new TextDecoder('utf8', { fatal: true }).decode(data)
  );
  requireDisjoint(dev.rows, rows);
  const { passed, total } = aggregate(run(rows));
  const report = { ...metadata, ...measure(), corpusHash: pin, passed, total };
  save('qualification', report);
  process.stdout.write(JSON.stringify(report, null, 2) + '\n');
}

const args = process.argv.slice(2);
if (args.length === 3 && args[0] === '--qualify') {
  try {
    qualify(args[1], args[2]);
  } catch {
    // Errors from the parser and candidate may contain confidential examples.
    process.stderr.write(
      'Qualification failed. Check external path, SHA-256, schema, overlap and reproducibility.\n'
    );
    process.exitCode = 1;
  }
} else if (!args.length || (args[0] === '--compare' && args.length === 2)) {
  const results = run(dev.rows);
  const metrics = benchmark(dev.rows);
  const comparison = args.length
    ? compare(args[1], results, metrics)
    : undefined;
  const summary = {
    ...metadata,
    ...metrics,
    corpusHash: dev.hash,
    ...aggregate(results),
    comparison,
  };
  save('dev', {
    ...summary,
    results: results.map(({ id, group, failures }) => ({
      id,
      group,
      failures,
    })),
  });
  const misses = results
    .filter((row) => row.failures.length)
    .map((row) => row.id);
  process.stdout.write(JSON.stringify({ ...summary, misses }, null, 2) + '\n');
  // Keep diagnostics available even if a gain hides a regression in the total.
  if (comparison?.lost.length) process.exitCode = 1;
} else {
  throw new Error(
    'Use pnpm eval [--compare report.json] or pnpm qualify <external.jsonl> <sha256>'
  );
}
