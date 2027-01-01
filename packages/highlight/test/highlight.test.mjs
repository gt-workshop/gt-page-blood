// Compares the package with the original, which uses Shiki. `SEED=1` repeats a run, and `TIMES=10` makes a longer one.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { Worker } from 'node:worker_threads';
import {
  maxCodeTokens,
  validCodeBlocks,
} from '../../../apps/page/src/editor/codeBlocks.ts';
import { files as grammars } from '../scripts/grammars.mjs';
import { bundledLanguages } from '../scripts/shiki.mjs';
import { ours } from './both.mjs';
import { Chance, seed } from './chance.mjs';
import { files, samples } from './texts.mjs';

const times = Number(process.env.TIMES ?? 1);

const folder = mkdtempSync(join(tmpdir(), 'highlight-'));
after(() => rmSync(folder, { recursive: true }));

async function build(name, ...flags) {
  const root = fileURLToPath(new URL('../../..', import.meta.url));
  const args = ['build', 'highlight', '--emit', 'js', ...flags];
  await promisify(execFile)(
    join(root, 'tools/bloodjs/bloodjs'),
    [...args, '-o', join(folder, name)],
    { cwd: root }
  );
}
await Promise.all([build('fast', '--fast'), build('checked')]);
mkdirSync(join(folder, 'grammars'));
for (const [name, text] of grammars())
  writeFileSync(join(folder, 'grammars', `${name}.json`), text);

const highlighter = await ours(folder, 'fast');
const { fits } = await import(
  pathToFileURL(join(folder, 'fast/highlight.js')).href
);

/** All names of each language, by the one that Shiki calls it. */
const names = new Map(Array.from(samples.keys(), (lang) => [lang, []]));
for (const [name, load] of Object.entries(bundledLanguages))
  for (const [lang, all] of names)
    if (bundledLanguages[lang] === load) all.push(name);

test('code has both colors of the docs, at UTF-16 offsets', () => {
  const highlight = highlighter();
  for (const lang of [
    'unknown-language',
    'constructor',
    '__proto__',
    '../js',
  ]) {
    assert.deepEqual(highlight([{ lang, text: 'const x = 1' }]), [[]]);
  }

  const text = '// 🌲\n\nconst x = "<button>";';
  const [js, ts, unknown] = highlight([
    { lang: 'js', text },
    { lang: 'typescript', text },
    { lang: 'unknown', text },
  ]);
  assert.deepEqual(unknown, []);
  for (const ranges of [js, ts]) {
    const colors = new Map(
      ranges.map(({ from, to, color }) => [text.slice(from, to), color])
    );
    assert.equal(colors.get('const'), 'light-dark(#D73A49,#F97583)');
    assert.equal(colors.get('"<button>"'), 'light-dark(#032F62,#9ECBFF)');
  }
  const [alias, shell, http] = highlight([
    { lang: 'ts', text },
    { lang: 'sh', text: 'pnpm add gt-react' },
    { lang: 'http', text: 'GET /api HTTP/1.1' },
  ]);
  assert.deepEqual(alias, ts);
  assert.ok(shell.length);
  assert.equal(http[0].to, 3);
  assert.notEqual(http[0].color, http[1].color);
  const dense = Array(20).fill({
    lang: 'json',
    text: '[\n' + '42,\n'.repeat(256) + ']',
  });
  const batch = highlight(dense);
  assert.ok(batch.length < dense.length);
  assert.equal(batch.flat().length, maxCodeTokens);
});

test('only a limited amount of code gets colors', () => {
  const block = (units, name = 2) => ({
    lang: 'é'.repeat(name),
    text: '漢'.repeat(units),
  });
  for (const blocks of [
    [],
    [{ lang: 'tsx', text: '<Button/>' }],
    [block(32_768)],
    [block(32_769)],
    [block(40_000)],
    [block(1, 64)],
    [block(1, 65)],
    Array(100).fill(block(1000)),
    Array(100).fill(block(1000)).concat(block(1)),
    Array(128).fill(block(1)),
    Array(129).fill(block(1)),
  ])
    assert.equal(fits(blocks), validCodeBlocks(blocks));
});

/** Compares both in workers, a few at a time, and says how much that was. */
async function compare(t, rounds) {
  const left = rounds.map((round, number) => ({ ...round, number }));
  const results = [];
  async function work() {
    while (left.length) {
      const data = { folder, names, calls: 2 * times };
      data.rounds = left.splice(0, 5);
      const file = new URL('rounds.mjs', import.meta.url);
      // Otherwise each worker would say that it has a seed of its own.
      const env = { ...process.env, SEED: String(seed) };
      const worker = new Worker(file, { workerData: data, env });
      const [result] = await once(worker, 'message');
      results.push(result);
    }
  }
  const count = Math.max(2, Math.min(6, availableParallelism() - 2));
  await Promise.all(Array.from({ length: count }, work));
  const sum = (key) => results.reduce((all, result) => all + result[key], 0);
  const wrong = results.flatMap((result) => result.wrong);
  t.diagnostic(
    `${sum('blocks')} blocks, ${sum('ranges')} ranges, ${sum('full')} times too many of them`
  );
  for (const { lang, text } of wrong.filter(({ gaveUp }) => gaveUp))
    t.diagnostic(`Oniguruma gave up: ${lang} ${JSON.stringify(text)}`);
  assert.deepEqual(
    wrong.filter(({ gaveUp }) => !gaveUp),
    []
  );
  return results;
}

test('every language has the colors of the original, in any company', async (t) => {
  const c = new Chance(seed);
  const langs = c.shuffled([...samples.keys()]);
  const rounds = [];
  while (langs.length)
    rounds.push({ langs: langs.splice(0, 1 + c.below(8)), files: [] });
  const results = await compare(t, rounds);
  // The grammar for Mermaid only knows code in Markdown that it is injected into, which Shiki doesn't do.
  assert.deepEqual(
    results.flatMap(({ silent }) => silent),
    ['mermaid']
  );
});

test('files of all kinds have the colors of the original', async (t) => {
  const c = new Chance(seed, 1);
  const some = Array.from(files()).flatMap(([lang, all]) =>
    all.length ? c.some(4 * times, () => [lang, c.pick(all)]) : []
  );
  const rounds = [];
  while (some.length) rounds.push({ langs: [], files: some.splice(0, 6) });
  await compare(t, rounds);
});
