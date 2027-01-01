// Compares our trees with those of micromark and mdast, in every way that the original reads: on the examples of
// CommonMark and GFM, on the Markdown that is installed, and on random texts and random changes to all of those.
// SEED=.. repeats a run, and MORE=10 makes it ten times longer.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { globSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { outline, shown, shrink } from './compare.mjs';
import * as original from './original.mjs';
import * as ours from './ours.mjs';
import { Chance, seed, Texts } from './random.mjs';

console.log(`SEED=${seed}`);
const more = Number(process.env.MORE ?? 1);
const root = fileURLToPath(new URL('../../..', import.meta.url));

const run = promisify(execFile);
async function build(...flags) {
  const dir = mkdtempSync(join(tmpdir(), 'markdown-'));
  after(() => rmSync(dir, { recursive: true }));
  await run(
    join(root, 'tools/bloodjs/bloodjs'),
    ['build', 'markdown', '--emit', 'js', ...flags, '-o', dir],
    { cwd: root }
  );
  return import(pathToFileURL(join(dir, 'markdown.js')).href);
}
/** The checked build does what native code does. */
const [fast, checked] = await Promise.all([build('--fast'), build()]);

/** Both trees, or only the mistake when one of them fails. */
function both(text, way, markdown = fast) {
  return [ours.read(markdown, text, way), original.read(text, way)];
}
function differs(text, way, markdown) {
  // micromark repeats a run of `*` that the character 0 follows.
  if (/[*_]\0/.test(text)) return false;
  const [mine, theirs] = both(text, way, markdown).map(shown);
  return mine !== theirs;
}
function check(text, way, markdown) {
  if (!differs(text, way, markdown)) return;
  const small = shrink(text, (text) => differs(text, way, markdown));
  const [mine, theirs] = both(small, way, markdown).map(outline);
  assert.equal(mine, theirs, `${way} ${JSON.stringify(small)}`);
}

const markdownIn = (...patterns) =>
  globSync(patterns, { cwd: root }).map((file) =>
    readFileSync(join(root, file), 'utf8')
  );
const here = markdownIn(
  '*.md',
  '{apps,packages,tools,npm}/*.md',
  '{apps,packages,tools,npm}/*/{!(node_modules),}/**/*.{md,mdx}'
);
/** What the packages that the original uses say about themselves. With MORE it is all of their Markdown, which is 10 MB. */
const installed = markdownIn(
  `node_modules/.pnpm/*/node_modules/{@*/*,*}/${more > 1 ? '**/' : ''}*.md`
);
const { commonmark, gfm } = JSON.parse(
  readFileSync(new URL('examples.json', import.meta.url), 'utf8')
);
const examples = [...commonmark, ...gfm];

test('The examples of CommonMark and GFM', () => {
  assert.equal(commonmark.length, 652);
  for (const way of original.ways)
    for (const text of examples)
      for (const markdown of [fast, checked]) check(text, way, markdown);
});

test('Labels with every letter that has capitals', () => {
  const letters = Array.from({ length: 0x110000 }, (_, code) => code)
    .filter((code) => code < 0xd800 || code > 0xdfff)
    .map((code) => String.fromCodePoint(code))
    .filter((c) => c !== c.toLowerCase() || c !== c.toUpperCase());
  assert.ok(letters.length > 2500);
  // A sigma is another one after a letter.
  for (const before of ['', 'a'])
    for (const markdown of [fast, checked]) {
      const text = letters.map((c) => `[${before}${c}]: a`).join('\n');
      check(text, 'plain', markdown);
    }
});

test('The Markdown in this repository, and some that is installed', () => {
  assert.ok(here.length > 10 && installed.length > 500);
  const chance = new Chance(seed);
  const some =
    more > 1 ? installed : chance.some(160, () => chance.pick(installed));
  for (const text of [...here, ...some])
    for (const way of original.ways) check(text, way, fast);
});

for (const [index, way] of original.ways.entries()) {
  test(`Random texts: ${way}`, () => {
    const texts = new Texts(new Chance(seed + index), way);
    for (let i = 0; i < 2000 * more; i++) {
      const text = texts.any();
      check(text, way, fast);
      if (i % 10 === 0) check(text.toWellFormed(), way, checked);
    }
  });

  test(`Changed texts: ${way}`, () => {
    const chance = new Chance(seed + 100 + index);
    const texts = new Texts(chance, way);
    const short = [...here, ...installed].filter(({ length }) => length < 4000);
    for (let i = 0; i < 1000 * more; i++) {
      const text = chance.pick(chance.is(0.7) ? examples : short);
      check(texts.changed(text, examples), way, fast);
    }
  });
}
