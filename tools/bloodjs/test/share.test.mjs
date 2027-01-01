// A copy shares the lists and structs in it until one of its holders changes them. The change never shows in the other,
// however much later and wherever the two came to share: in a generic function, in `std`, or behind a twin. What nobody
// copies has no marks, because each of them costs time at every change.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { build } from './build.mjs';
import { native } from './native.mjs';
import { seedOr } from './seeds.mts';

const SEED = seedOr(1);
const types = `
struct Row { cells: Vec<u64>, name: str = "" }
struct Sheet { rows: Vec<Row>, last: Option<Row> = .None, sums: Vec<u64> = [] }
fn cells(all: [u64]) -> str { let out = "("; for x in all { out.push(" $x") }; "$out)" }
fn told(s: Sheet) -> str {
    let out = cells(s.sums)
    for r in s.rows { out.push("\${r.name}\${cells(r.cells)}") }
    if s.last is .Some(r) { out.push(" last \${r.name}\${cells(r.cells)}") }
    out
}
`;

test('what two places hold changes in one of them only', async () => {
  const names = 'repeated edits generic maps stored'.split(' ');
  const source = `${types}
fn roll(mut seed: u64, n: u64) -> u64 { seed = (seed * 48271) % 2147483647; (seed / 7) % n }
fn seed_of(question: str) -> u64 { std.text.parse_u64(question[(std.text.find(question, " ") ?? 0) + 1..question.len()]) ?? 1 }
// All places of a list made by repeating hold one item, and the list itself is new.
fn repeated(mut seed: u64) -> str {
    let grid: Vec<Vec<u64>> = Vec.filled(3, [roll(mut seed, 5), 7])
    let rows = Vec.filled(3, Row { cells: [1, 2] })
    let flat = Vec.filled(4, 0u64)
    let pairs = [[0u64, 1]; 3]
    for _ in 0..8 {
        let (at, x) = (roll(mut seed, 3), 10 + roll(mut seed, 80))
        match roll(mut seed, 8) {
            0 => grid[at][1] = x
            1 => grid[at].push(x)
            2 => rows[at].cells[0] = x
            3 => { rows[at].cells.push(x); rows[at].name = "r$x" }
            4 => flat[at] = x
            5 => pairs[at][1] = x
            6 => { let other = rows[roll(mut seed, 3)].clone(); rows[at] = other }
            _ => { let other = grid[roll(mut seed, 3)].clone(); grid[at] = other }
        }
    }
    let out = cells(flat)
    for g in grid { out.push(cells(g)) }
    for p in pairs { out.push("\${p[0]} \${p[1]},") }
    "$out\${told(Sheet { rows })}"
}
fn edits(mut seed: u64) -> str {
    let all: Vec<Sheet> = [Sheet { rows: [Row { cells: [1, 2] }, Row { cells: [3], name: "b" }] }]
    for i in 0..14 {
        let (at, n) = (roll(mut seed, all.len()), all.len())
        match roll(mut seed, 9) {
            0 | 1 => if n < 5 { let s = all[at].clone(); all.push(s) }
            2 => all[at].rows[0].cells.push(i)
            3 => all[at].rows[0].cells[0] = i
            4 => { let r = all[at].rows[0].clone(); r.name = "r$i"; all[at].rows.push(r) }
            5 => { let r = all[at].rows[0].clone(); all[at].last = .Some(r) }
            6 => if all[at].last is .Some(r) { let own = r.clone(); own.cells.push(i); all[n - 1].last = .Some(own) }
            7 => { let own = all[at].sums.clone(); own.push(i); all[n - 1].sums = own }
            _ => for r in mut all[at].rows { r.cells.push(i); r.name.push("+") }
        }
    }
    let out = ""
    for s in all { out.push("\${told(s)}; ") }
    out
}
// These know nothing of what they copy.
fn twice<T: Clone>(x: T) -> (T, T) { (x.clone(), x.clone()) }
fn repeat_last<T: Clone>(mut all: Vec<T>) -> T { let x = all[all.len() - 1].clone(); all.push(x.clone()); x }
struct Held<T> { now: T, was: Vec<T> = [] }
fn Held.keep<T: Clone>(mut h: Held<T>) { h.was.push(h.now.clone()) }
fn generic(mut seed: u64) -> str {
    let (a, b) = twice(Sheet { rows: [Row { cells: [1, 2] }, Row { cells: [3] }], sums: [4] })
    a.rows[0].cells[0] = roll(mut seed, 9)
    a.sums.push(roll(mut seed, 9))
    let r = repeat_last(mut b.rows)
    r.cells.push(5)
    b.rows[roll(mut seed, 2)].cells.push(6)
    b.rows[2].cells[0] = 8
    let first: Vec<u64> = [roll(mut seed, 9)]
    let h = Held { now: first }
    for i in 0..3 { h.keep(); if roll(mut seed, 2) == 0 { h.now[0] = 50 + i } else { h.now.push(i) } }
    let out = "\${told(a)} \${told(b)} \${cells(r.cells)} "
    for w in h.was { out.push(cells(w)) }
    "$out\${cells(h.now)}"
}
fn maps(mut seed: u64) -> str {
    let m: Map<u64, Row> = Map.new()
    let row = Row { cells: [1] }
    for i in 0..4 { m.insert(i, row.clone()) }
    for i in 0..10 {
        let at = roll(mut seed, 4)
        match roll(mut seed, 6) {
            0 => row.cells.push(i)
            1 => { let r = m.get(at) ?? Row { cells: [] }; r.cells.push(i); r.name = "got" }
            2 => if m.lookup(at) is .Some(r) { let own = r.clone(); own.cells[0] = i; m.insert(roll(mut seed, 4), own) }
            3 => { let _ = m.modify(at) { mut r => r.cells.push(i) } }
            4 => { m.insert(at, row.clone()); row.name = "n$i" }
            _ => m.update_or_insert(at, { => row.clone() }, { mut r => r.name.push("!") })
        }
    }
    let all = m.clone()
    let entries = m.entries()
    for e in mut entries { e.1.cells.push(99) }
    let _ = m.modify(0) { mut r => r.cells.push(77) }
    let out = "\${row.name}\${cells(row.cells)}"
    for i in 0..4 { if all.get_view(i) is .Some(r) { out.push(" \${r.name}\${cells(r.cells)}") }; if m.get_view(i) is .Some(r) { out.push("\${r.cells.len()}") } }
    out
}
// Made in one place, kept in another, and copied in a third, long after.
struct Desk { open: Row, shelf: Vec<Row> = [], log: Vec<(str, Row)> = [] }
fn Desk.put_away(mut d: Desk) { d.shelf.push(d.open.clone()) }
fn Desk.take(mut d: Desk, at: u64) { if at < d.shelf.len() { let was = std.mem.replace(mut d.open, d.shelf[at].clone()); d.log.push(("took", was)) } }
fn stored(mut seed: u64) -> str {
    let d = Desk { open: Row { cells: [0] } }
    for i in 0..12 {
        match roll(mut seed, 5) {
            0 => d.put_away()
            1 => d.take(roll(mut seed, 3))
            2 => if d.shelf.len() > 0 { d.shelf[0].cells.push(i) }
            3 => { let (_, was) = d.log.try_pop() ?? ("", Row { cells: [] }); was.cells.push(i); d.log.push(("again", was)) }
            _ => { d.open.cells.push(i); d.open.name = "o$i" }
        }
    }
    let out = "\${d.open.name}\${cells(d.open.cells)}"
    for (how, r) in d.log { out.push(" $how \${r.name}\${cells(r.cells)}") }
    "$out \${told(Sheet { rows: d.shelf })}"
}
pub fn answer(question: str) -> str {
    let seed = seed_of(question)
    ${names.map((name) => `if question.starts_with("${name} ") { return ${name}(mut seed) }`).join('\n    ')}
    "?"
}`;
  const { checked, fast } = await build(source);
  const questions = names.flatMap((name) =>
    Array.from({ length: 80 }, (_, i) => `${name} ${SEED + i * 7919 + 1}`)
  );
  const answers = native(source)(questions);
  questions.forEach((question, i) => {
    assert.equal(checked.answer(question), answers[i], `checked: ${question}`);
    assert.equal(fast.answer(question), answers[i], `fast: ${question}`);
  });
});

test('a function with a twin copies after all when what it gets waits', async () => {
  // Nothing else here copies a row, so only the body of `with_rows` says that two can hold one.
  const { checked, fast, text } = await build(`${types}
/// js: #1(#0.map((r) => ({ name: r.name, cells: [...r.cells] })))
fn with_rows(rows: Vec<Row>, f: |mut Vec<Row>| -> u64) -> u64 { let own = rows.clone(); f(mut own) }
fn later(x: u64) -> js.Promise<u64> { js.expr("Promise.resolve(#0)", pure: true) }
pub fn now() -> str {
    let s = Sheet { rows: [Row { cells: [1, 2] }] }
    let n = with_rows(s.rows) { mut own => own[0].cells.push(3); own[0].cells.len() }
    "$n\${told(s)}"
}
pub fn waits() -> str needs { std.tasks.Tasks } {
    let s = Sheet { rows: [Row { cells: [1, 2] }] }
    let n = with_rows(s.rows) { mut own => own[0].cells.push(later(3).wait()); own[0].cells.len() }
    "$n\${told(s)}"
}`);
  for (const program of [checked, fast]) {
    assert.equal(program.now(), '3()( 1 2)');
    assert.equal(await program.waits(), '3()( 1 2)');
  }
  assert.match(text, /cells: \[\.\.\.r\.cells\]/);
});

const marks = /\$\.(own|mine|share|clone|out|held)\(/;

test('a copy that no printed code makes marks nothing', async () => {
  // The body of a function with a twin is not in a fast build, and neither is what only that calls.
  const source = (wait) => `
priv fn halves(all: [u32]) -> (Vec<u32>, Vec<u32>) { let low = all[0..all.len() / 2].to_vec(); (low, all.to_vec()) }
priv fn again<T: Clone>(all: Vec<T>) -> Vec<T> { all.clone() }
/// js: #0.reduce((a, b) => a + b, 0)
priv fn total(all: Vec<u32>) -> u32 {
    let (low, whole) = halves(all)
    let sum: u32 = 0
    for x in again(whole) { sum += x }
    if low.len() > whole.len() { 0 } else { sum }
}
/// js: #1(#0.slice())
priv fn with_copy(all: Vec<u32>, f: |Vec<u32>| -> u32) -> u32 { f(all.clone()) }
pub struct Machine { registers: Vec<u32>, stack: Vec<u32> }
pub fn Machine.run(mut m: Machine, n: u32) -> u32 {
    for i in 0..n { m.registers[i % 4] = i; m.stack.push(m.registers[i % 3]) }
    total(m.stack) + with_copy(m.registers) { all => all[0] }
}
pub fn run(n: u32) -> u32 { let m = Machine { registers: [0, 0, 0, 0], stack: [] }; m.run(n) }
${wait}`;
  const { text, checked, fast } = await build(source(''));
  assert.doesNotMatch(text, marks);
  assert.deepEqual([checked.run(9), fast.run(9)], [29, 29]);
  // Here one of them is printed after all, and with it the copy that it makes.
  const waiting = await build(
    source(`fn later(x: u32) -> js.Promise<u32> { js.expr("Promise.resolve(#0)", pure: true) }
pub fn waits(n: u32) -> u32 needs { std.tasks.Tasks } {
    let m = Machine { registers: [n, 2], stack: [] }
    let first = with_copy(m.registers) { all => later(all[0]).wait() }
    m.registers[0] = 7
    first
}`)
  );
  assert.match(waiting.text, marks);
  for (const program of [waiting.checked, waiting.fast])
    assert.equal(await program.waits(5), 5);
});

test('what nobody copies has no marks', async () => {
  const { text, checked, fast } = await build(`
/// A text of JavaScript in a fast build, where nobody sees the list.
/// ts: string
pub struct Word { units: Vec<u16> }
/// js: String.fromCharCode(#0)
pub fn word(c: u16) -> Word { Word { units: [c] } }
/// js: #0
pub fn Word.again(w: Word) -> Word { Word { units: w.units.clone() } }
/// js: #0.length
pub fn Word.size(w: Word) -> u64 { w.units.len() }
/// js: #0.slice()
pub fn bytes(all: Vec<u16>) -> Vec<u16> { all.clone() }
pub struct Line { numbers: Vec<u16>, word: Word, flags: Vec<bool> }
pub fn f(c: u16) -> u64 {
    let r = Line { numbers: Vec.filled<u16>(3, c), word: word(c), flags: Vec.filled(4, false) }
    let kept = r.word.clone()
    r.numbers[0] = 7
    r.flags[1] = true
    let copy = bytes(r.numbers)
    copy[1] = 1
    r.numbers[0].to_u64() + r.numbers[1].to_u64() + kept.size() + r.word.again().size() + copy[1].to_u64() + (if r.flags[1] { 100u64 } else { 0 })
}`);
  assert.doesNotMatch(text, marks);
  assert.deepEqual([checked.f(65), fast.f(65)], [175, 175]);
});
