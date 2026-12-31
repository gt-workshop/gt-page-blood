// The rewrites that make the output of a fast build short.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { build } from './build.mjs';

test('values that are texts or numbers are compared as they are', async () => {
  const { checked, fast, text } = await build(`
@derive(Eq, Copy) pub enum Kind { Low, High }
@derive(Eq) pub enum Shape { Dot, Circle(u32) }
@derive(Eq) pub struct Point { kind: Kind, at: Option<u32> = .None }
pub fn same_kind(a: Kind, b: Kind) -> bool { a == b }
pub fn same_shape(a: Shape, b: Shape) -> bool { a == b }
pub fn same_point(a: Point, b: Point) -> bool { a == b }`);
  assert.match(text, /return a === b;/);
  assert.match(text, /a\.kind === b\.kind && a\.at == b\.at/);
  for (const program of [checked, fast]) {
    assert.equal(program.sameKind('Low', 'Low'), true);
    assert.equal(program.sameKind('Low', 'High'), false);
    assert.equal(
      program.sameShape({ $: 'Circle', _0: 1 }, { $: 'Circle', _0: 1 }),
      true
    );
    assert.equal(program.sameShape('Dot', { $: 'Circle', _0: 1 }), false);
    assert.equal(
      program.samePoint({ kind: 'Low' }, { kind: 'Low', at: undefined }),
      true
    );
    assert.equal(
      program.samePoint({ kind: 'Low' }, { kind: 'Low', at: 0 }),
      false
    );
  }
});

test('bit operations are worked out, and keep only the steps that matter', async () => {
  const { checked, fast, text } = await build(`
const FLAG: u32 = 1 << 26
const TOP: u32 = 1 << 31
pub fn has(flags: u32) -> bool { flags & FLAG != 0 }
pub fn top(flags: u32) -> u32 { flags & TOP }
pub fn low(flags: u32) -> u32 { (flags | 1) & 255 }
pub fn joined(a: u32, b: u32) -> u32 { a | b }`);
  assert.match(text, /const FLAG = 67108864;/);
  assert.match(text, /const TOP = 2147483648;/);
  assert.match(text, /return \(flags & FLAG\) !== 0;/);
  assert.match(text, /return \(flags \| 1\) & 255;/);
  for (const { has, top, low, joined } of [checked, fast]) {
    assert.deepEqual([has(1 << 26), has(1 << 25)], [true, false]);
    assert.equal(top(0xffffffff), 0x80000000);
    assert.equal(low(0xffffff00), 1);
    assert.equal(joined(0x80000000, 1), 0x80000001);
  }
});

test('a tuple that only holds its parts is not made', async () => {
  const { checked, fast, text } = await build(`
fn half(n: u64) -> u64 { n / 2 }
pub fn swapped(n: u64) -> u64 {
    let (a, b): (u64, u64) = (0, 1)
    for _ in 0..n { let (x, y) = (b, a + b); a = x; b = y }
    a
}
pub fn halves(n: u64) -> u64 { let (a, b) = (half(n), half(n + 1)); a * 10 + b }
pub fn named(n: u64) -> str {
    let (one, many) = if n == 0 { ("none", false) } else { ("some", n > 1) }
    "$one $many"
}`);
  assert.doesNotMatch(text, /\[/);
  for (const { swapped, halves, named } of [checked, fast]) {
    assert.deepEqual([0, 1, 2, 3, 4, 5, 6].map(swapped), [0, 1, 1, 2, 3, 5, 8]);
    assert.equal(halves(5), 23);
    assert.deepEqual([0, 1, 2].map(named), [
      'none false',
      'some false',
      'some true',
    ]);
  }
});

test('a function that a binding calls at once takes the place of the call', async () => {
  const { checked, fast, text } = await build(`
pub struct Tally { n: u64, seen: Vec<u64> }
pub fn tally() -> js.Ref<Tally> { js.Ref.of(Tally { n: 0, seen: [] }) }
pub fn count(tally: js.Ref<Tally>) -> u64 { tally.use { mut t => t.n } }
pub fn add(tally: js.Ref<Tally>, by: u64) -> bool {
    let fits = tally.use { mut t =>
        if by > 9 { return false }
        t.n += by
        t.seen.push(by)
        true
    }
    fits && count(tally) > 3
}`);
  assert.doesNotMatch(text, /=>/);
  for (const { tally, add, count } of [checked, fast]) {
    const own = tally();
    assert.deepEqual(
      [add(own, 3), add(own, 10), add(own, 2)],
      [false, false, true]
    );
    assert.equal(count(own), 5);
  }
});

test('a loop at the end of a branch is a plain loop', async () => {
  const { checked, fast, text } = await build(`
pub fn sum(xs: [u64], twice: bool) -> u64 {
    let sum: u64 = 0
    if twice { for x in xs { sum += x * 2 } } else { for i in 0..xs.len() { if xs[i] > 5 { break }; sum += xs[i] } }
    sum
}
pub fn first(xs: [u64], over: u64) -> u64 { let i: u64 = 0; while i < xs.len() { if xs[i] > over { break }; i += 1 }; i }`);
  assert.doesNotMatch(text, /at\d+:|while \(true\)/);
  assert.match(text, /while \(i < xs\.length && !\(xs\[i\] > over\)\)/);
  for (const { sum, first } of [checked, fast]) {
    assert.deepEqual(
      [sum([1, 2, 9, 3], true), sum([1, 2, 9, 3], false)],
      [30, 3]
    );
    assert.deepEqual([first([1, 2, 9], 5), first([1], 5)], [2, 1]);
  }
});

test('many words are one set, which functions of a module share', async () => {
  const words = 'zero one two three four five six seven'.split(' ');
  const any = words.map((word) => JSON.stringify(word)).join(' | ');
  const { checked, fast, text } = await build(`
pub fn is_number(word: str) -> bool { match word { ${any} => true, _ => false } }
pub fn is_other(word: str) -> bool { ${words.map((word) => `word != "${word}"`).join(' && ')} && word.len() > 0 }
pub fn is_few(word: str) -> bool { word == "one" || word == "two" }
pub fn spaced(word: str) -> bool { match word { "a b" | ${any} => true, _ => false } }`);
  assert.equal(
    text.match(/wordSet\("zero one two three four five six seven"\)/g).length,
    1
  );
  assert.match(text, /=== "one" \|\| word === "two"/);
  for (const { isNumber, isOther, isFew, spaced } of [checked, fast]) {
    assert.deepEqual(['zero', 'seven', 'eight', ''].map(isNumber), [
      true,
      true,
      false,
      false,
    ]);
    assert.deepEqual(['zero', 'seven', 'eight', ''].map(isOther), [
      false,
      false,
      true,
      false,
    ]);
    assert.deepEqual(['one', 'three'].map(isFew), [true, false]);
    assert.deepEqual(['a b', 'a', 'six'].map(spaced), [true, false, true]);
  }
});

test('all of a text is not cut out of it', async () => {
  const { checked, fast, text } = await build(`
pub struct Note { text: str }
pub fn whole(note: Note) -> u64 { let all: view str = note.text[0..note.text.len()]; all.len() }
pub fn tail(s: str, i: u64) -> str { s[i..s.len()].clone() }`);
  assert.match(text, /return s\.slice\(i\);/);
  assert.doesNotMatch(text, /slice\(0/);
  for (const { whole, tail } of [checked, fast]) {
    assert.equal(whole({ text: 'abc' }), 3);
    assert.equal(tail('abc', 1), 'bc');
  }
});
