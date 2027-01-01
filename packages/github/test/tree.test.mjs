// The files of a repository as a tree and the search in it, compared with the original for random lists.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  ancestors,
  indexGitHubPaths,
  treeWindow,
} from '../../../apps/page/src/library/githubPaths.ts';
import { build } from '../../../tools/bloodjs/test/build.mjs';
import { random, seed } from './random.mjs';

const { fast } = await build(
  `
/// The rows of each look at the same list.
pub fn look(move list: Vec<str>, looks: Vec<(Vec<str>, str)>) -> Vec<Vec<github.Row>> {
    let p = github.Paths.of(move list)
    let out: Vec<Vec<github.Row>> = []
    for (folders, query) in looks {
        let open: Set<str> = Set.new()
        for path in folders { let _ = open.insert(path.clone()) }
        let rows = p.rows(open, query)
        out.push([p.row(rows, i) for i in 0..rows.len()])
    }
    out
}
pub fn around(files: Vec<str>) -> Vec<str> { github.folders_around(files).items() }
pub fn in_sight(count: u64, height: f64, top: f64, row_height: f64, focus: u64) -> Vec<u64> { github.rows_in_sight(count, height, top, row_height, focus) }`,
  ['github'],
  { onlyFast: true }
);
console.log(`seed ${seed}`);

/** A row as a short text, so that a difference is easy to see. */
const shown = ({ path, folder, isFolder = folder, level, position, size }) =>
  `${level} ${path}${isFolder ? '/' : ''} ${position}/${size}`;

test('a repository has the rows of the original', () => {
  const r = random(seed);
  const names = [
    'docs',
    'Docs',
    'ja',
    'v2',
    'v10',
    'a b',
    'é',
    'ß',
    'ss',
    'ΟΔΟΣ',
    'İ',
    '1',
    '01',
    '.x',
    'start',
    'Quick Start',
    '(app)',
    '😀',
  ];
  const queries = [
    '',
    ' ',
    'start',
    'QUICK  start',
    'ja/',
    '/ja/',
    'a/quick',
    's/v',
    'docs/ja/s',
    '.md',
    'v1',
    'é',
    'οδος',
    'ς.m',
    'σ',
    'i̇',
    'x y',
    '/',
    '\u00a0b',
  ];
  let rows = 0;
  for (let round = 0; round < 2000; round++) {
    const folders = Array.from({ length: 1 + r.below(8) }, () =>
      Array.from({ length: r.below(4) }, () => r.pick(names) + '/').join('')
    );
    // A file can't have the name of a folder, as none has an ending.
    const list = Array.from(
      { length: r.below(30) },
      () => r.pick(folders) + r.pick(names) + r.pick(['.md', '.mdx', '2.md'])
    );
    // GitHub's own order, where no file is there twice.
    const files = r.chance(0.5) ? [...new Set(list)].sort() : list;
    const all = [...ancestors(files)];
    const looks = Array.from({ length: 5 }, () => [
      r.chance(0.2) ? all : r.some(all, 6),
      r.chance(0.5) ? '' : r.pick(queries),
    ]);
    const index = indexGitHubPaths(files);
    const expected = looks.map(([open, query]) =>
      index(new Set(open), query).map(shown)
    );
    rows += expected.flat().length;
    assert.deepEqual(
      fast.look(files, looks).map((rows) => rows.map(shown)),
      expected,
      `${JSON.stringify({ files, looks })}, seed ${seed}`
    );
    assert.deepEqual(fast.around(files), all);
  }
  assert.ok(rows > 25_000);
});

test('the rows in sight are those of the original', () => {
  const r = random(seed);
  for (let i = 0; i < 20_000; i++) {
    const count = r.below(200);
    const args = [
      r.below(900) + r.below(4) / 4,
      r.below(6000) - 100,
      r.pick([32, 44]),
      r.below(210),
    ];
    assert.deepEqual(
      fast.inSight(count, ...args),
      treeWindow(count, ...args),
      JSON.stringify([count, ...args])
    );
  }
});
