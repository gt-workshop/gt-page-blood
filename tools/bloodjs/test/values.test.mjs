// Enums that are values of JavaScript's own, enums that are numbers, and the `switch` a match on numbers is.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { build } from './build.mjs';

const value = `
/// js: untagged
@derive(Copy)
pub enum Value {
    /// Nothing was said.
    /// js: undefined
    Undefined
    /// js: null
    Null
    Bool(bool)
    Number(f64)
    Text(Words)
    Object(Handle)
    Symbol(Sign)
}
@derive(Copy)
pub struct Handle { id: u32 }
@derive(Copy)
pub struct Sign { symbol: u32, name: Option<u32> = .None }
/// ts: string
@derive(Copy)
pub struct Words { place: u32 }
pub fn kind(v: Value) -> str {
    match v {
        .Undefined => "undefined"
        .Null => "null"
        .Object(h) => "object \${h.id}"
        .Number(n) => "number"
        .Bool(b) => if b { "yes" } else { "no" }
        .Symbol(s) => "symbol \${s.symbol}"
        .Text => "text"
    }
}
pub fn all() -> Vec<Value> { [.Undefined, .Null, .Bool(true), .Number(1.5), .Object(Handle { id: 3 }), .Symbol(Sign { symbol: 4 })] }
pub fn at(xs: Vec<Value>, i: u64) -> Option<Value> { xs.get_cloned(i) }
pub fn kind_at(xs: Vec<Value>, i: u64) -> str { if at(xs, i) is .Some(v) { kind(v) } else { "nothing" } }`;

test('an untagged enum can have variants that are undefined, null and several structs', async () => {
  const { checked, fast, text, types } = await build(value);
  const list = [undefined, null, true, 1.5, { id: 3 }, { symbol: 4 }];
  for (const program of [checked, fast]) {
    assert.deepEqual(
      program.all().map((v) => program.kind(v)),
      ['undefined', 'null', 'yes', 'number', 'object 3', 'symbol 4']
    );
    for (let i = 0; i < 6; i++)
      assert.equal(program.kindAt(program.all(), i), program.kind(list[i]));
    assert.equal(program.kindAt(program.all(), 6), 'nothing');
    assert.equal(program.kind('a'), 'text');
  }
  assert.deepEqual(fast.all(), list);
  assert.match(text, /v === undefined/);
  assert.match(text, /v !== null && v\.id !== undefined/);
  assert.match(types, /export type Value = undefined \| null \| boolean/);
});

test('an untagged enum can hold one that is numbers', async () => {
  const { checked, fast } = await build(`
/// js: numbers
@derive(Copy)
pub enum Way { Up, Down }
/// js: untagged
pub enum Place { Named(str), Moved(Way) }
pub fn told(p: Place) -> str { match p { .Named(name) => name.clone(), .Moved(.Up) => "up", .Moved(.Down) => "down" } }
pub fn all() -> Vec<Place> { [.Moved(.Up), .Named("a"), .Moved(.Down)] }`);
  for (const program of [checked, fast]) {
    assert.deepEqual(program.all(), [0, 'a', 1]);
    assert.deepEqual(program.all().map(program.told), ['up', 'a', 'down']);
  }
});

test('a value that is compared with a variant written out is only asked for its parts', async () => {
  const { checked, fast, text } = await build(`
@derive(Copy, Eq)
pub struct Place { x: u32, y: u32 }
@derive(Eq)
pub enum Progress { Waiting, Running { job: u64, hot: bool = false }, At(Place), Named(str), Weighs(f64), Done }
/// Somebody wrote what is equal here.
pub enum Loud { Quiet, Level(u32) }
impl std.Eq for Loud { fn eq(a: Self, b: Self) -> bool { (a is .Quiet | .Level(0)) == (b is .Quiet | .Level(0)) } }
pub fn all() -> Vec<Progress> { [.Waiting, .Running { job: 3 }, .Running { job: 3, hot: true }, .At(Place { x: 2, y: 1 }), .Named("a"), .Weighs(0.5), .Done] }
pub fn waits(p: Progress) -> bool { p == .Waiting }
pub fn goes_on(p: Progress) -> bool { Progress.Waiting != p }
pub fn runs(p: Progress, job: u64) -> bool { p == .Running { job } }
pub fn is_at(p: Progress, x: u32) -> bool { p == .At(Place { x, y: 1 }) }
pub fn is_named(p: Progress, name: str) -> bool { Progress.Named(name.clone()) == p }
pub fn weighs(p: Progress, much: f64) -> bool { p == .Weighs(much) }
pub fn first_waits(all: Vec<Progress>) -> bool { all[0] == .Waiting }
pub fn is_gone(p: Option<Progress>) -> bool { p == .None }
pub fn is_three(x: Option<u32>) -> bool { x == .Some(3) }
pub fn levels() -> Vec<Loud> { [.Quiet, .Level(0), .Level(4)] }
pub fn is_quiet(l: Loud) -> bool { l == .Quiet }
pub fn is_heard(l: Loud) -> bool { l == .Level(2) }`);
  for (const [kind, program] of Object.entries({ checked, fast })) {
    const all = program.all();
    const which = (is) => all.flatMap((p, i) => (is(p) ? [i] : []));
    assert.deepEqual(which(program.waits), [0], kind);
    assert.deepEqual(which(program.goesOn), [1, 2, 3, 4, 5, 6], kind);
    assert.deepEqual(
      which((p) => program.runs(p, 3)),
      [1],
      kind
    );
    assert.deepEqual(
      which((p) => program.runs(p, 4)),
      [],
      kind
    );
    assert.deepEqual(
      [1, 2].map((x) => which((p) => program.isAt(p, x))),
      [[], [3]],
      kind
    );
    assert.deepEqual(
      ['a', 'Done'].map((name) => which((p) => program.isNamed(p, name))),
      [[4], []],
      kind
    );
    assert.deepEqual(
      [0.5, 0, NaN].map((much) => which((p) => program.weighs(p, much))),
      [[5], [], []],
      kind
    );
    assert.equal(program.firstWaits(all), true, kind);
    assert.deepEqual([undefined, all[0]].map(program.isGone), [true, false]);
    assert.deepEqual([undefined, 3, 4].map(program.isThree), [
      false,
      true,
      false,
    ]);
    const levels = program.levels();
    assert.deepEqual(levels.map(program.isQuiet), [true, true, false], kind);
    assert.deepEqual(levels.map(program.isHeard), [false, false, true], kind);
  }
  assert.match(text, /function waits\(p\) \{\s*return p === "Waiting";/);
  assert.match(
    text,
    /p\.\$ === "Running" && p\.job === job && p\.hot === false/
  );
  assert.match(text, /p\.\$ === "Weighs" && p\._0 === much/);
});

test('an enum can be numbers, and a match on many of them is a switch', async () => {
  const { checked, fast, text, types } = await build(`
/// js: numbers
@derive(Copy, Eq, Show)
pub enum Op { Add, Sub, Mul, Div, Neg, Halt }
/// js: numbers
pub enum Shape { Dot, Line(f64), Box { w: f64, h: f64 }, Round(f64), Text(str) }
pub fn ops() -> Vec<Op> { [.Add, .Sub, .Mul, .Div, .Neg, .Halt, .Add] }
pub fn run(ops: Vec<Op>, move a: f64, b: f64) -> f64 {
    for op in ops {
        match op {
            .Add => a += b
            .Sub => a -= b
            .Mul => { if b == 1.0 { continue }; a *= b }
            .Div | .Neg => a = 0.0 - a / b
            .Halt => break
        }
    }
    a
}
pub fn area(s: Shape) -> f64 {
    match s {
        .Dot => 0.0
        .Line => 0.0
        .Box { w, h } => w * h
        .Round(r) => r * r * 3.0
        .Text(t) => t.len().to_f64()
    }
}
pub fn areas() -> Vec<f64> { [area(.Dot), area(.Line(2.0)), area(.Box { w: 2.0, h: 3.0 }), area(.Round(2.0)), area(.Text("four"))] }
pub fn names() -> str { "\${Op.Add} \${Op.Halt}" }
pub fn same(a: Op, b: Op) -> bool { a == b }`);
  for (const program of [checked, fast]) {
    assert.equal(program.run(program.ops(), 10, 2), 5);
    assert.equal(program.run(program.ops(), 10, 1), 10);
    assert.deepEqual(program.areas(), [0, 0, 6, 12, 4]);
    assert.match(program.names(), /Add .*Halt/);
    assert.deepEqual(program.ops(), [0, 1, 2, 3, 4, 5, 0]);
    assert.ok(program.same(3, 3) && !program.same(3, 4));
  }
  assert.match(text, /switch \(ops\w*\[i\]\) \{/);
  assert.match(text, /case 3: case 4: \{/);
  assert.match(text, /switch \(s\.\$\) \{/);
  assert.match(types, /export type Op = 0 \| 1 \| 2 \| 3 \| 4 \| 5;/);
});

test('a switch keeps what loops, returns and later steps do', async () => {
  const { checked, fast, text } = await build(`
pub fn f(xs: Vec<u32>) -> Vec<u32> {
    let out: Vec<u32> = []
    for i in 0..xs.len() {
        let x = xs[i]
        match x {
            0 => continue
            1 => { for y in 0..3 { if y == 2 { break }; out.push(y.to_u32()) } }
            2 => break
            3 | 7 => return [99]
            4 => if out.len() > 2 { out.push(44) }
            5 => { let k: u32 = 0; while true { k += 1; if k > 3 { break } }; out.push(k) }
            _ => out.push(x)
        }
        out.push(100)
    }
    out.push(200)
    out
}
pub fn kind(c: u32) -> u32 {
    if c == 'a' { return 1 }
    if c == 'b' || c == 'c' { return 2 }
    if c == 'd' { return 3 }
    if c > 200 { return 9 }
    if c == 'e' { return 4 }
    0
}`);
  assert.match(text, /switch \(x\) \{/);
  for (const program of [checked, fast]) {
    const f = program.f;
    assert.deepEqual(f([0, 1, 9]), [0, 1, 100, 9, 100, 200]);
    assert.deepEqual(f([9, 2, 9]), [9, 100, 200]);
    assert.deepEqual(f([9, 7]), [99]);
    assert.deepEqual(f([4, 9, 4]), [100, 9, 100, 44, 100, 200]);
    assert.deepEqual(f([5]), [4, 100, 200]);
    assert.deepEqual(
      [97, 98, 99, 100, 101, 102, 201].map(program.kind),
      [1, 2, 2, 3, 4, 0, 9]
    );
  }
});

test('each arm of a match is a case of one switch when some of them return', async () => {
  const { checked, fast, text } = await build(`
pub fn run(steps: Vec<u32>, move seen: Vec<u32>) -> Vec<u32> {
    let pc: u64 = 0
    loop {
        match steps[pc] {
            0 => seen.push(10)
            1 | 2 => {
                if seen.len() > 3 { return seen }
                seen.push(11)
            }
            3 | 4 => {
                if seen.len() > 2 { return seen }
                seen.push(12)
            }
            5 => seen.push(13)
            6 => {
                seen.push(14)
                return seen
            }
            _ => return []
        }
        pc += 1
    }
    seen
}`);
  assert.equal(
    text.match(/case \d+:|default:/g).join(' '),
    'case 0: case 1: case 2: case 3: case 4: case 5: case 6: default:'
  );
  for (const { run } of [checked, fast]) {
    assert.deepEqual(run([0, 1, 3, 5, 6], []), [10, 11, 12, 13, 14]);
    assert.deepEqual(run([2, 4, 5, 4, 6], []), [11, 12, 13]);
    assert.deepEqual(run([5, 5, 5, 5, 1, 6], []), [13, 13, 13, 13]);
    assert.deepEqual(run([0, 7, 6], []), []);
  }
});

test('an arm whose condition says no leaves the value to the last one, also in a switch', async () => {
  const { checked, fast, text } = await build(`
pub fn told(x: u32, is_on: bool) -> str {
    let out: str = ""
    match x {
        0 => return "zero"
        1 => out.push("one")
        2 | 3 => out.push("few")
        4 => out.push("four")
        5 if is_on => out.push("five")
        6 => {
            for c in 0..3 { out.push("$c") }
            return out
        }
        _ => out.push("other")
    }
    "$out."
}`);
  assert.match(text, /switch \(x\) \{/);
  for (const { told } of [checked, fast]) {
    const all = (isOn) => [0, 1, 3, 4, 5, 6, 7].map((x) => told(x, isOn));
    assert.deepEqual(
      all(true).join(' '),
      'zero one. few. four. five. 012 other.'
    );
    assert.deepEqual(
      all(false).join(' '),
      'zero one. few. four. other. 012 other.'
    );
  }
});
