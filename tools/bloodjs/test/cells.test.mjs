// A number, a text or a small struct that is lent as `mut` changes where it is, and JavaScript copies such values. So a
// variable that is lent lives in an object of its own, and a field is lent by its object and its name.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { build } from './build.mjs';
import { native } from './native.mjs';

const source = `
struct Low { n: u32 }
@derive(Copy, Eq) struct Point { x: u32 = 0, y: u32 = 0 }
struct Row { name: str = "", n: u32 = 0, at: Point = Point {}, all: Vec<u32> = [], next: Option<u32> = .None }
struct Sheet { rows: Vec<Row> = [], first: Row = Row {} }
fn add(mut n: u32, by: u32) -> u32 { n += by; n }
// It hands on what it was lent.
fn twice(mut n: u32) -> u32 { add(mut n, 1) + add(mut n, 1) }
fn place(mut p: Point, x: u32) { p.x = x; let _ = twice(mut p.y) }
fn put<T>(mut into: T, move x: T) { into = x }
fn say(mut out: str, word: str) { out.push(word); out.push(" ") }
fn climb(mut n: u32, top: u32) -> u32 fails { Low } { n += 1; if n > top { fail Low { n } }; n += 10; n }
fn each(n: u32, f: |u32| -> ()) { for i in 0..n { f(i) } }

fn variables(k: u32) -> str {
    let out = ""
    let n = k
    say(mut out, "\${add(mut n, 2)}")
    // Written by a function inside, and lent there and after it.
    each(3) { i => n += i; let _ = add(mut n, i); say(mut out, "\${n}") }
    say(mut out, "\${twice(mut n)} $n")
    // One of its own for each turn.
    for i: u32 in 0..3 {
        let own = i
        if i == k { own = 40 }
        let _ = add(mut own, k)
        say(mut out, "\${own}")
    }
    let p = Point { x: k }
    place(mut p, 7)
    p.x += 1
    place(mut p, p.x + n)
    say(mut out, "\${p.x}:\${p.y} \${twice(mut p.x)} \${p.x}")
    out
}
fn branches(k: u32) -> str {
    let n = if k % 2 == 0 { 10 } else { k }
    let word: str = match k { 0 => "none", 1 => { let w = "o"; say(mut w, "ne"); w }, _ => "many" }
    while n < 30 { if n % 7 == 3 { n += 5; continue }; if add(mut n, 4) > 25 { break } }
    say(mut word, "$n")
    word
}
fn owned(move n: u32, move word: str) -> str { let _ = twice(mut n); say(mut word, "$n"); word }
fn shadowed(k: u32) -> str {
    let n = k
    let _ = add(mut n, 1)
    let more = n
    let n = more * 2
    let _ = add(mut n, more)
    "$more $n"
}
fn fields(k: u32) -> str {
    let s = Sheet { rows: [Row { name: "a" }, Row { name: "b", next: .Some(k) }], first: Row { n: k } }
    let at = k.to_u64() % 2
    let _ = twice(mut s.first.n)
    let _ = add(mut s.rows[at].n, s.first.n)
    s.rows[1].all = [k, 2, 3]
    let _ = add(mut s.rows[1].all[at], 5)
    place(mut s.rows[at].at, 9)
    let _ = twice(mut s.rows[at].at.x)
    say(mut s.rows[0].name, "c")
    for x in mut s.rows[1].all { let _ = add(mut x, 1) }
    let out = "\${s.first.n}"
    for r in s.rows { out.push(" \${r.name}|\${r.n}|\${r.at.x}:\${r.at.y}|\${r.next ?? 0}"); for x in r.all { out.push(" $x") } }
    out
}
fn generic(k: u32) -> str {
    let (a, b): (u32, u32) = (k, 5)
    std.mem.swap(mut a, mut b)
    put(mut a, a + 1)
    let all: Vec<u32> = [1, 2]
    let other = all.clone()
    put(mut all, [k])
    all.push(3)
    std.mem.swap(mut all, mut other)
    other.push(4)
    let row = Row { all: [8] }
    put(mut row.all, [k, k])
    row.all.push(9)
    put(mut row.name, "named")
    put(mut row.at, Point { x: 3 })
    let sum: u32 = 0
    for list in [all, other, row.all] { for x in list { sum = sum * 3 + x } }
    "$a $b $sum \${row.name} \${row.at.x}"
}
fn failing(k: u32) -> str {
    let n = k
    let row = Row { n: k }
    let got = try { climb(mut n, 3)? } catch { Low { n: low } => low * 100 }
    let other = climb(mut row.n, 2) ?? 7
    "$got $n $other \${row.n}"
}
fn answer(question: str) -> str {
    let k = std.num.parse_u32(question) ?? 0
    "\${variables(k)}/\${branches(k)}/\${owned(k, "w")}/\${shadowed(k)}/\${fields(k)}/\${generic(k)}/\${failing(k)}"
}`;

test('what is lent changes where it is', async () => {
  const questions = Array.from({ length: 12 }, (_, i) => String(i));
  const shown = `${source}\npub fn show(question: str) -> str { answer(question) }`;
  const { checked, fast } = await build(shown);
  const answers = native(source)(questions);
  for (const [i, question] of questions.entries()) {
    assert.equal(checked.show(question), answers[i], `checked ${question}`);
    assert.equal(fast.show(question), answers[i], `fast ${question}`);
  }
});

test('only places that nothing else can name take a cell of two functions', async () => {
  const waits = 'needs { std.tasks.Tasks }';
  const { text, checked, fast } = await build(`
struct Row { n: u32 = 0, all: Vec<u32> = [] }
fn later(x: u32) -> js.Promise<u32> { js.expr("Promise.resolve(#0)", pure: true) }
pub fn add(mut n: u32, by: u32) { n += by }
pub fn count(k: u32) -> u32 { let n = k; for i in 0..k { add(mut n, i) }; n }
pub fn grow(mut r: Row, at: u64) -> u32 { add(mut r.n, 1); add(mut r.all[at], r.n); r.all[at] }
pub fn slowly(mut n: u32, by: u32) ${waits} { n += later(by).wait(); n += by }
pub fn wait(k: u32) -> u32 ${waits} { let n = k; slowly(mut n, 2); n }
`);
  assert.match(text, /const n = \{ v: k \};/);
  assert.match(text, /add\(n, i\)/);
  assert.match(text, /add\(\$\.slot\(r, "n"\), 1\)/);
  assert.match(text, /add\(\$\.slot\(r\.all, at\), r\.n\)/);
  assert.doesNotMatch(text, /\$\.ref\(/);
  for (const program of [checked, fast]) {
    assert.equal(program.count(5), 15);
    const row = { n: 1, all: [3, 4] };
    assert.equal(program.grow(row, 1), 6);
    assert.deepEqual(row, { n: 2, all: [3, 6] });
    assert.equal(await program.wait(1), 5);
    // Code in JavaScript lends any object with a `v`.
    const own = { v: 2 };
    program.add(own, 5);
    assert.equal(own.v, 7);
  }
});
