// Differences between random texts, against the original.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { textChanges } from '../../../apps/page/src/editor/textChanges.ts';
import { build } from '../../../tools/bloodjs/test/build.mjs';

const { fast, checked } = await build(
  String.raw`
/// The changes in units of UTF-16, which is what the original counts.
pub fn edits(old: str, new: str) -> Vec<Vec<f64>> {
    [[units(old, e.from), units(old, e.to), units(new, e.at), units(new, e.end)] for e in diff.edits(old, new)]
}
fn units(text: str, i: u64) -> f64 { chars.units(text[0..i].clone()).to_f64() }`,
  ['chars', 'diff']
);

const seed =
  Number(process.env.SEED ?? Math.floor(Math.random() * 2 ** 32)) >>> 0;
console.log(`SEED=${seed}`);
let state = seed;
const below = (n) => {
  state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
  return Math.floor((state / 2 ** 32) * n);
};
const LETTERS = Array.from('abaaa 🐦🌲\n字é©e\u0301');
const sample = (size, from = LETTERS) =>
  Array.from({ length: size }, () => from[below(from.length)]);

/** Two versions of a text, most of them long with a few changes. */
function versions(i) {
  const source = sample(
    i % 2 ? 600 + below(1400) : below(60),
    i % 3 ? LETTERS : ['a', 'b']
  );
  if (i % 7 === 0) return [source.join(''), sample(below(1200)).join('')];
  const target = source.slice();
  for (let n = below(i % 5 ? 15 : 120); n > 0; n--)
    target.splice(below(target.length + 1), below(5), ...sample(below(5)));
  return [source.join(''), target.join('')];
}
const expected = (old, next) =>
  textChanges(old, next).map(({ from, to, at, end }) => [from, to, at, end]);

test('random texts differ where the original says', () => {
  for (let i = 0; i < 1500; i++) {
    const [old, next] = versions(i);
    assert.deepEqual(
      fast.edits(old, next),
      expected(old, next),
      `${i}: ${JSON.stringify([old, next])}`
    );
    if (i < 60)
      assert.deepEqual(
        checked.edits(old, next),
        expected(old, next),
        `${i}: ${JSON.stringify([old, next])}`
      );
  }
});
test('half a character, which only JavaScript has, is a character of its own', () => {
  for (const [old, next] of [
    ['\ud83da', '\ud83d\ude00'],
    ['a\ude00', '\ud83d\ude00'],
    ['\ud83d', '\ud83e'],
  ])
    assert.deepEqual(fast.edits(old, next), expected(old, next));
});
