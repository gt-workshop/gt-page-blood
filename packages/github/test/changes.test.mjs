// What changed in a file, compared with the original for random texts. It uses the package `diff`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { githubDiff } from '../../../apps/page/src/library/githubChanges.ts';
import { build } from '../../../tools/bloodjs/test/build.mjs';
import { random, seed } from './random.mjs';

const { fast } = await build(
  `
pub fn lines(before: str, after: str) -> Vec<github.DiffLine> { provide { At } { github.changed_lines(before, after) } }

/// The time of the test.
priv fn time() -> f64 { js.expr("Date.now()") }
priv layer At: std.sys.Clock {
    fn now() -> u64 { time().to_u64() * 1000000 }
    fn wall() -> std.time.Timestamp { std.time.Timestamp { ns: time().to_i64() * 1000000 } }
    fn zone_offset(_t: std.time.Timestamp) -> i64 fails { std.sys.IoError } { 0 }
    fn sleep(_d: std.time.Duration) {}
}`,
  ['github', 'js'],
  { onlyFast: true }
);
console.log(`seed ${seed}`);

const words = [
  '',
  '',
  'a',
  'b',
  'b',
  '# Title',
  '  deep',
  'é😀',
  'two words',
  'end\r',
];
const ends = ['\n', '\n', '\n', '\r\n', '\r'];
const line = (r, end) => r.pick(words) + (end ?? r.pick(ends));
const many = (r, length, end) => Array.from({ length }, () => line(r, end));

/** Two versions of a text. Most have a few changes, and some hardly anything in common. */
function versions(r) {
  const end = r.pick(['\n', '\n', '\r\n', undefined]);
  const old = many(r, r.below(r.pick([4, 30, 300])), end);
  const next = r.chance(0.1) ? many(r, r.below(900)) : [...old];
  for (let n = r.below(r.pick([2, 6, 200])); n > 0; n--)
    next.splice(
      r.below(next.length + 1),
      r.below(3),
      ...many(r, r.below(4), end)
    );
  const texts = [old, next].map(
    (lines) => lines.join('') + r.pick(['', '', 'last', '\n'])
  );
  if (r.chance(0.1))
    texts[1] = texts[0].replace(
      r.pick([/\r\n/g, /\n/]),
      r.pick(['\n', '\r\n', ''])
    );
  return texts;
}
/** The same with more changes than a dialog shows: every few lines one, or nothing in common. */
function longVersions(r) {
  const every = r.pick([1, 4, 5, 6]);
  const old = Array.from(
    { length: 700 + r.below(200) },
    (_, i) => `line ${i}\n`
  );
  const next = old.map((text, i) => (i % every ? text : `new ${i}\n`));
  return [old.join(''), next.join('')];
}
const shown = (lines) =>
  lines.map(({ kind, mark = kind, text }) => `${mark} ${text}`);

/** Compares both while each look at the clock takes \`ms\`. */
function compare(t, before, after, ms) {
  let now = 0;
  t.mock.method(Date, 'now', () => (now += ms));
  const wanted = shown(githubDiff(before, after));
  now = 0;
  const found = shown(fast.lines(before, after));
  t.mock.restoreAll();
  assert.deepEqual(found, wanted, JSON.stringify({ seed, ms, before, after }));
  return wanted;
}

test('random texts differ where the original says', (t) => {
  const r = random(seed);
  for (let i = 0; i < 800; i++) compare(t, ...versions(r), 0);
  // Only so many lines are shown, and a line says that there are more.
  for (let i = 0; i < 20; i++)
    assert.equal(compare(t, ...longVersions(r), 0).length, 501);
});
test('a search ends when the original gives up', (t) => {
  const r = random(seed + 1);
  for (let i = 0; i < 300; i++)
    compare(t, ...versions(r), r.pick([1, 5, 30, 101]));
});
