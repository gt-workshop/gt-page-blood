// What a fast build prints, and that it runs like the checked one.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { build } from './build.mjs';

test('looking up a plain value gives it as it is', async () => {
  const { checked, fast, text } = await build(`
pub fn count(words: Map<str, u32>, word: str) -> u32 { words.lookup(word) ?? 0 }
pub fn table() -> Map<str, u32> {
    let m: Map<str, u32> = Map.new()
    m.insert("a", 3)
    m
}`);
  assert.match(text, /return words\.get\(word\) \?\? 0;/);
  for (const { count, table } of [checked, fast])
    assert.deepEqual([count(table(), 'a'), count(table(), 'b')], [3, 0]);
});

test("numbers, indexes and text use JavaScript's operators", async () => {
  const { checked, fast, text } = await build(`
pub fn f(a: u64, xs: [u64], s: str) -> u64 { a * 2 + xs[a] + s.len() + s[1..2].len() }`);
  assert.match(
    text,
    /return a \* 2 \+ xs\[a\] \+ s\.length \+ s\.slice\(1, 2\)\.length;/
  );
  assert.equal(fast.f(1, [5, 6], 'abc'), 12);
  assert.equal(checked.f(1, [5, 6], 'abc'), 12);
});

test('64-bit numbers take one step of JavaScript where that sees all that counts', async () => {
  const { checked, fast, text } = await build(`
pub fn slot(hash: u64, size: u64) -> u64 { hash & (size - 1) }
pub fn low(x: u64) -> u64 { x & 0xff }
pub fn low_signed(x: i64) -> i64 { x & 0xff }
pub fn raised(x: i32) -> i64 { x.to_i64() << 21 }
pub fn far(x: i32) -> i64 { (x.to_i64() << 22) + 1 - 1 }`);
  assert.match(text, /return \$\.and\(hash, size - 1\);/);
  assert.match(text, /return \$\.low\(x\) & 255;/);
  assert.match(text, /return x \* 2097152;/);
  const some = [0, 1, 255, 256, 2 ** 31 - 1];
  for (const x of [...some, 2 ** 31, 2 ** 32 + 5, 2 ** 53 - 1]) {
    for (const size of [1, 8, 2 ** 31, 2 ** 40])
      assert.equal(fast.slot(x, size), checked.slot(x, size), `${x}, ${size}`);
    assert.equal(fast.low(x), x % 256);
  }
  for (const x of [
    ...some,
    -1,
    -300,
    -(2 ** 40) - 3,
    2n ** 60n + 9n,
    -(2n ** 60n) + 7n,
  ])
    assert.equal(fast.lowSigned(x), checked.lowSigned(x), `${x}`);
  for (const x of [...some, -1, -300, -(2 ** 31)]) {
    assert.equal(fast.raised(x), x * 2 ** 21);
    // Past 2^53 it is a BigInt.
    assert.equal(fast.far(x), checked.far(x), `${x}`);
  }
});

test('a part of a list is copied once, by JavaScript', async () => {
  const { checked, fast, text } = await build(`
pub struct Item { n: u32, all: Vec<u32> }
pub fn some(xs: Vec<u32>, from: u64) -> Vec<u32> { xs.slice(from, 3) }
pub fn rest(xs: Vec<str>, from: u64) -> Vec<str> { xs[from..xs.len()].to_vec() }
pub fn all(xs: Vec<u32>) -> Vec<u32> { xs.slice(0, xs.len()) }
pub fn more(xs: Vec<u32>) -> (Vec<u32>, u64) { let own = all(xs); own.push(9); (own, xs.len()) }
// Bytes may come as a \`Uint8Array\`, which can't grow.
pub fn bytes(xs: Vec<u8>) -> Vec<u8> { let own = xs.slice(0, 2); own.push(33); own[1..own.len()].to_vec() }
pub fn changed(mut xs: Vec<Item>) -> Vec<Item> {
    let own = xs.slice(0, 2)
    own[0].n = 7
    own[0].all.push(7)
    xs[1].n = 8
    xs[1].all.push(8)
    own
}`);
  assert.match(text, /return xs\.slice\(from, 3\);/);
  assert.match(text, /return xs\.slice\(from\);/);
  assert.match(text, /return xs\.slice\(0\);/);
  for (const program of [checked, fast]) {
    const list = [1, 2, 3, 4];
    assert.deepEqual(program.some(list, 1), [2, 3]);
    assert.deepEqual(program.rest(['a', 'b', 'c'], 1), ['b', 'c']);
    assert.deepEqual(program.more(list), [[1, 2, 3, 4, 9], 4]);
    assert.deepEqual(program.bytes(Uint8Array.of(7, 8, 9)), [8, 33]);
    const items = [1, 2, 3].map((n) => ({ n, all: [n] }));
    assert.deepEqual(program.changed(items), [
      { n: 7, all: [1, 7] },
      { n: 2, all: [2] },
    ]);
    assert.deepEqual(items.slice(0, 2), [
      { n: 1, all: [1] },
      { n: 8, all: [2, 8] },
    ]);
  }
});

test('a failure is an error, which takes no time for its stack', async () => {
  const { checked, fast } = await build(`
pub struct Odd { n: u32 }
pub fn half(n: u32) -> u32 fails { Odd } { if n % 2 == 1 { fail Odd { n } }; n / 2 }`);
  for (const program of [checked, fast]) {
    assert.equal(program.half(8), 4);
    assert.throws(
      () => program.half(3),
      (error) =>
        error instanceof Error &&
        error.type === 'demo.Odd' &&
        error.value.n === 3 &&
        String(error) === 'BloodError: demo.Odd'
    );
  }
  assert.throws(
    () => fast.half(3),
    (error) => error.stack === undefined
  );
});

test('a range is a counted loop, and what is read after a loop stays in scope', async () => {
  const { checked, fast, text } = await build(`
pub fn inside(n: u64) -> u64 { let sum: u64 = 0; for i in 0..n { sum += i }; sum }
pub fn after(n: u64) -> u64 { let i: u64 = 0; while i < n { i += 3 }; i }
// Counters in std have no names here, and this one is read after its loop.
pub fn wide(s: str) -> Vec<std.text.Char> { [c for c in s.chars()] }`);
  assert.match(text, /for \(let i = 0; i < n; i\+\+\)/);
  for (const program of [checked, fast]) {
    assert.equal(program.inside(4), 6);
    assert.equal(program.after(4), 6);
    assert.deepEqual(program.wide('aé漢😀'), [97, 0xe9, 0x6f22, 0x1f600]);
  }
});

test('a function with a twin is its twin, for callers and for importers', async () => {
  const { checked, fast, text } = await build(`
/// js: Math.hypot(#0, #1)
pub fn long(a: f64, b: f64) -> f64 { a + b }
pub fn twice(a: f64, b: f64) -> f64 { long(a, b) * 2.0 }`);
  assert.match(text, /return Math\.hypot\(a, b\) \* 2;/);
  assert.equal(fast.long(3, 4), 5);
  assert.equal(fast.twice(3, 4), 10);
  // A checked build runs the Blood body.
  assert.equal(checked.long(3, 4), 7);
});

test('an argument stays one operand wherever the code of a function puts it', async () => {
  // Each of these is a choice, which binds looser than all operators, and stands in place of an argument.
  const loose = [
    'if c { a } else { b }',
    'm ?? b',
    'if c { m ?? a } else { b }',
  ];
  const codes = {
    'a == b': [
      '#0 === #1',
      '#1 == #0',
      '(#0 === #1)',
      '(!(#0 !== #1))',
      '#0 - #1 === 0',
    ],
    'a != b': ['#0 !== #1', '#1 != #0', '[#0].at(0) !== #1'],
    'a >= b': [
      '#0 >= #1',
      '#1 <= #0',
      '(!(#0 < #1))',
      '#1 > #0 ? false : true',
    ],
    'a < b': [
      '#0 < #1',
      '#1 > #0',
      '((x, y) => x < y)(#0, #1)',
      '[#0, 1][0] < #1',
    ],
  };
  const made = Object.entries(codes).flatMap(([body, all]) =>
    all.map((code) => ({ body, code }))
  );
  const calls = made.flatMap((_, i) =>
    loose.flatMap((x) =>
      loose
        .map((y) => `f${i}(${x}, ${y})`)
        .concat(`f${i}(b, ${x})`, `f${i}(${x}, a)`)
    )
  );
  const { checked, fast, text } = await build(`
${made.map(({ body, code }, i) => `/// js: ${code}\npriv fn f${i}(a: u32, b: u32) -> bool { ${body} }`).join('\n')}
/// js: (#0.last = #1)
priv fn keep(mut all: Vec<bool>, x: bool) { all[0] = x }
pub fn answers(a: u32, b: u32, c: bool, m: Option<u32>) -> Vec<bool> {
    let all = [false]
    keep(mut all, a > b || c && b > 1)
    ${calls.map((call) => `all.push(${call})`).join('\n    ')}
    all
}`);
  assert.match(text, /\.last = a > b \|\| /);
  for (let i = 0; i < 54; i++) {
    const given = [
      i % 3,
      Math.floor(i / 3) % 3,
      i % 2 === 0,
      [undefined, 0, 2][Math.floor(i / 9) % 3],
    ];
    assert.deepEqual(
      fast.answers(...given).slice(1),
      checked.answers(...given).slice(1),
      `${given}`
    );
  }
});

test('an argument that the code of a function names twice runs once', async () => {
  const { checked, fast, text } = await build(`
pub struct Count { n: u32 }
fn next(mut c: Count) -> u32 { c.n += 1; c.n }
/// js: (#0 + #0)
fn doubled(n: u32) -> u32 { n + n }
/// js: (#1 === "#0" ? 0 : #0 > #1.length ? #0 : #1.length)
fn longest(n: u32, w: str) -> u32 { if n > w.len().to_u32() { n } else { w.len().to_u32() } }
pub fn once() -> u32 { let c = Count { n: 0 }; let d = doubled(next(mut c)); d * 100 + c.n }
pub fn inside(w: str) -> u32 { let c = Count { n: 3 }; let d = doubled(longest(next(mut c), w)); d * 100 + c.n }
pub fn known() -> u32 { doubled(21) }`);
  // A name or a constant can stand there as often as it is named.
  assert.match(text, /return 21 \+ 21;/);
  for (const program of [checked, fast]) {
    assert.equal(program.once(), 201);
    assert.equal(program.inside('abcdefg'), 1404);
    assert.equal(program.inside(''), 804);
  }
});

test('a field left at its default of `.None` is left out', async () => {
  const { fast } = await build(`
pub struct Word { form: str, opaque: Option<bool> = .None }
pub fn plain(s: str) -> Word { Word { form: s.clone() } }
pub fn hidden(s: str) -> Word { Word { form: s.clone(), opaque: .Some(true) } }`);
  assert.deepEqual(Object.keys(fast.plain('a')), ['form']);
  assert.deepEqual(fast.hidden('a'), { form: 'a', opaque: true });
});

test('only a type the program clones is marked as shared', async () => {
  const items =
    'pub struct Item { id: u32 }\npub struct Bag { items: Vec<Item> }\n';
  const owned = await build(`${items}
pub fn f(mut b: Bag) -> u64 { b.items[0].id = 1; b.items.push(Item { id: 2 }); b.items.len() }`);
  assert.doesNotMatch(owned.text, /\$\.(own|share)\(/);
  const cloned = await build(`${items}
pub fn f(mut b: Bag) -> Vec<Item> { let kept = b.items.clone(); b.items.push(Item { id: 2 }); b.items[0].id = 7; kept }`);
  for (const program of [cloned.checked, cloned.fast]) {
    const bag = { items: [{ id: 1 }] };
    assert.deepEqual(program.f(bag), [{ id: 1 }]);
    assert.deepEqual(bag.items, [{ id: 7 }, { id: 2 }]);
  }
});

test('text functions of std give what a checked build gives', async () => {
  const calls = {
    trim: 's.trim().clone()',
    trimStart: 'std.text.trim_start(s)',
    trimEnd: 'std.text.trim_end(s)',
    lower: 's.lower()',
    upper: 's.upper()',
    replace: 's.replace("a", "éé")',
    split: 'std.text.join(std.text.split(s, " "), "|")',
    lines: 'std.text.join([line.clone() for line in s.lines()], "|")',
    repeat: 'std.text.repeat(s, 2)',
    find: 's[0..std.text.find(s, "b") ?? 0].clone()',
    rfind: 's[std.text.rfind(s, "b") ?? 0..s.len()].clone()',
    findFrom:
      's[std.text.find_from(s, "a", std.text.find(s, "b") ?? 0) ?? 0..s.len()].clone()',
    contains:
      '"${s.contains("é")} ${s.starts_with(" ")} ${s.ends_with("漢")} ${s.is_empty()}"',
    number: '{ let n = std.text.parse_i64(s) ?? { return "none" }; "$n" }',
    built:
      '{ let out = ""; for c in s.chars() { out.push_char(c); out.push("-") }; out }',
    counted: '"${std.text.count(s, "a")} ${s < "b"} ${s == "a"}"',
    stripPrefix:
      's.strip_prefix("é") ?? s.strip_prefix(" ") ?? s.strip_prefix("a") ?? "none"',
    stripSuffix:
      's.strip_suffix("漢") ?? s.strip_suffix("b") ?? s.strip_suffix("\\n") ?? "none"',
    splitOnce:
      '{ let p = s.split_once("b") ?? { return "none" }; "${p.before}|${p.after}" }',
    splitLast:
      '{ let p = s.rsplit_once("a") ?? { return "none" }; "${p.before}|${p.after}" }',
    splitFirst:
      'std.text.join([std.text.join(s.splitn("a", n), "|") for n in 0..4], "/")',
    trimBytes: 's.trim_bytes({ b => b == 97 || b == 32 })',
    trimMatches: 's.trim_matches("a")',
    quoted:
      '{ let out = std.text.fmt_quoted(s); std.text.push_quoted(mut out, s); out }',
  };
  const { checked, fast } = await build(
    Object.entries(calls)
      .map(([name, code]) => `pub fn ${name}(s: str) -> str { ${code} }`)
      .join('\n')
  );
  const texts = [
    '',
    'a',
    ' b a ',
    'abcab',
    '\ta\r\nb\nc\n',
    '\u00a0é漢😀b\u2003a漢',
    '-42',
    '99999999999999999999',
    'ÀÉ Ñ a b',
    '😀a😀b😀',
    'é😀"\\\0\u007f\u001b',
    'a long text with an é, a "quote" and 😀 in it\r\n',
  ];
  for (const name of Object.keys(calls))
    for (const text of texts)
      assert.equal(
        fast[name](text),
        checked[name](text),
        `${name}(${JSON.stringify(text)})`
      );
});

test('half a character at the end of a part of a text stays half', async () => {
  const { fast, folder } = await build(`
pub fn last(s: str) -> std.text.Char { let found = std.text.Char(0); for c in s.chars() { found = c }; found }
pub fn at(s: str, i: u64) -> u32 { std.text.decode_char(s, i).c }`);
  const text = 'somebody writes \u{1f600} and more';
  const half = text.indexOf('\u{1f600}') + 1;
  let wrong = 0;
  for (let i = 0; i < 100_000; i++) {
    const [part, whole] = [text.slice(0, half), text.slice(0, half + 1)];
    if (fast.last(part) !== 0xd83d || fast.at(part, half - 1) !== 0xd83d)
      wrong++;
    if (fast.last(whole) !== 0x1f600 || fast.at(whole, half - 1) !== 0x1f600)
      wrong++;
  }
  assert.equal(wrong, 0);
  // V8 gets this one wrong now and then, and no test finds that for sure.
  const runtime = readFileSync(join(folder, 'blood-runtime.js'), 'utf8');
  assert.doesNotMatch(runtime, /codePointAt\(/);
});

test('a function that waits can lend what it was given to JavaScript', async () => {
  const { checked, fast } = await build(`
struct Tally { n: u64 }
pub fn tally() -> js.Ref<Tally> { js.Ref.of(Tally { n: 1 }) }
pub fn add_later(tally: js.Ref<Tally>, by: js.Value) -> u64 needs { std.tasks.Tasks } {
    js.yield_now()
    tally.use { mut t => t.n += by.to<u64>() }
    tally.use { mut t => t.n }
}`);
  for (const { tally, addLater } of [checked, fast])
    assert.equal(await addLater(tally(), 4), 5);
});

test('an enum says its name however JavaScript spells it', async () => {
  const { checked, fast } = await build(`
/// js: kebab
@derive(Copy, Eq, Show)
pub enum Side { Left, FarRight }
@derive(Copy, Eq, Show)
pub enum Turn { Once }
pub fn names() -> str { "\${Side.FarRight} \${Turn.Once}" }
pub fn is_left(s: Side) -> bool { s == .Left }`);
  for (const { names, is_left: isLeft } of [checked, fast].map((m) => ({
    is_left: m.isLeft,
    ...m,
  }))) {
    assert.equal(names(), 'Side.FarRight Turn.Once');
    assert.deepEqual([isLeft('left'), isLeft('far-right')], [true, false]);
  }
});

test('names can be in capitals, such as those of HTTP methods', async () => {
  const { checked, fast, types } = await build(`
/// js: upper
@derive(Copy, Eq, Show)
pub enum Method { Get, PatchAll }
pub fn is_get(m: Method) -> bool { m == .Get }
pub fn given() -> Vec<Method> { [.Get, .PatchAll] }
pub fn name(m: Method) -> str { match m { .Get => "get", .PatchAll => "patch" } }`);
  for (const { isGet, given, name } of [checked, fast]) {
    assert.deepEqual([isGet('GET'), isGet('PATCH_ALL')], [true, false]);
    assert.deepEqual(given().map(name), ['get', 'patch']);
  }
  assert.deepEqual(fast.given(), ['GET', 'PATCH_ALL']);
  assert.match(types, /type Method = "GET" \| "PATCH_ALL"/);
});

test('a function in a generic struct changes what it is lent', async () => {
  const { checked, fast } = await build(`
pub struct State { pub n: u32, pub log: Vec<str> = [] }
pub struct Rules<S> { pub step: fn(mut S) -> () }
fn run<S>(mut s: S, rules: Rules<S>) { (rules.step)(mut s) }
fn bump(mut s: State) { s.n += 1; s.log.push("bump") }
fn add(mut n: u32) { n += 2 }
pub fn after_one() -> (u32, u64, u32) {
    let s = State { n: 4 }
    run(mut s, Rules<State> { step: bump })
    let n: u32 = 1
    run(mut n, Rules<u32> { step: add })
    (s.n, s.log.len(), n)
}`);
  for (const { afterOne } of [checked, fast])
    assert.deepEqual(afterOne().map(Number), [5, 1, 3]);
});

test('a check for something missing reads forwards', async () => {
  const { text } = await build(`
pub fn has_name(name: str, tags: Vec<u32>) -> bool { !name.is_empty() && !tags.is_empty() }`);
  assert.match(text, /\(name !== ""\) && \(tags\.length > 0\)/);
});

test('a value from branches inside branches is never lost', async () => {
  const { checked, fast } = await build(`
fn add(mut out: Vec<u64>) -> u64 { out.push(1); out.len() }
pub fn f(size: u64, depth: u64) -> Vec<u64> {
    let out: Vec<u64> = []
    let pos: u64 = size
    loop {
        let next: u64 = if pos > 5 && depth < 80 {
            let r: u64 = add(mut out)
            if r != 4 { out.push(2) }
            r
        } else {
            if pos > 4 { out.push(5); pos + 2 } else { add(mut out) }
        }
        out.push(next)
        pos = next
        if pos >= size { break }
    }
    out
}`);
  for (const { f } of [checked, fast])
    assert.deepEqual(f(8, 1), [1, 2, 1, 1, 4, 1, 6, 1, 2, 8]);
});
