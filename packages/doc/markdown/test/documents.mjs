// Compares reading and writing documents with the original.
import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { shown, shrink } from '../../../markdown/test/compare.mjs';
import { Chance, seed, Texts } from '../../../markdown/test/random.mjs';
import * as original from './original.mjs';
import { checked, fast } from './ours.mjs';
import { randomPage } from './pages.mjs';
import { more, runs, same } from './runs.mjs';

const WAYS = ['md', 'mdx', 'paste', 'source'];
const FORMS = ['md', 'mdx', 'source'];

/** What is read both ways. A mistake has places, which the checked build counts in bytes. */
function both(text, way, build) {
  const mine = JSON.parse(build.read(text, way));
  const theirs = original.read(text, way);
  const isMistake = mine?.line && theirs?.line;
  if (isMistake && build === checked) return [0, 0];
  const both = [mine, theirs].map(shown);
  return text.startsWith('\ufeff\ufeff')
    ? both.map((one) => one.replaceAll('\ufeff', original.SECOND_MARK))
    : both;
}
function differs(text, way, build) {
  // micromark repeats a run of `*` that the character 0 follows.
  if (/[*_]\0/.test(text)) return false;
  const [mine, theirs] = both(text, way, build);
  return mine !== theirs;
}
/** Reads a text in one way, and writes what the original read in every form. */
function check(text, way, build) {
  if (differs(text, way, build)) {
    const small = shrink(text, (text) => differs(text, way, build));
    const [mine, theirs] = both(small, way, build);
    assert.equal(mine, theirs, `${way} ${JSON.stringify(small)}`);
  }
  if (way === 'md' || way === 'mdx') same(build, 'places', text, way);
  const doc = original.read(text, way);
  if (doc?.type) for (const form of FORMS) same(build, 'write', doc, form, '');
}

const root = fileURLToPath(new URL('../../../..', import.meta.url));
const markdownIn = (...patterns) =>
  globSync(patterns, { cwd: root }).map((file) =>
    readFileSync(join(root, file), 'utf8')
  );
const here = markdownIn(
  '*.md',
  '{apps,packages,tools,npm}/*.md',
  '{apps,packages,tools,npm}/*/{!(node_modules),}/**/*.{md,mdx}'
);
const installed = markdownIn('node_modules/.pnpm/*/node_modules/{@*/*,*}/*.md');
const { commonmark, gfm } = JSON.parse(
  readFileSync(join(root, 'packages/markdown/test/examples.json'), 'utf8')
);
const examples = [...commonmark, ...gfm];

for (const way of WAYS) {
  test(`Examples and files: ${way}`, () => {
    for (const text of examples)
      for (const build of [fast, checked]) check(text, way, build);
    const chance = new Chance(seed);
    const some =
      more > 1 ? installed : chance.some(80, () => chance.pick(installed));
    for (const text of [...here, ...some]) check(text, way, fast);
  });
  runs(`Random texts: ${way}`, 1000, (c, build) => {
    const text = new Texts(c, way === 'md' ? 'md' : 'mdx').any().toWellFormed();
    check(text, way, build);
  });
  runs(`Changed texts: ${way}`, 500, (c, build) => {
    const texts = new Texts(c, way === 'md' ? 'md' : 'mdx');
    const text = texts.changed(c.pick(examples), examples).toWellFormed();
    check(text, way, build);
  });
}

runs('Places of blocks', 500, (c, build) => {
  const way = c.pick(['md', 'mdx']);
  const text = new Texts(c, way).any().toWellFormed();
  const mark = c.pick(['', '\ufeff']);
  const end = () => c.pick(['\n', '\r\n', '\r\n', '\r']);
  same(build, 'places', mark + text.replace(/\n/g, end), way);
});
runs('Random documents', 2000, (c, build) => {
  const doc = randomPage(c);
  const landscape = c.pick([
    '',
    'https://a.b/c d.svg',
    'data:image/png;base64,a',
  ]);
  for (const form of FORMS) same(build, 'write', doc, form, landscape);
  same(build, 'upgrade', doc);
});
