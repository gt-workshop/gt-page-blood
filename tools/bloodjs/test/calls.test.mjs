// Calls stay. What one does, it does also when nobody uses its answer, and in the order of the source.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { build } from './build.mjs';

const WAITS = 'needs { std.tasks.Tasks }';
/** Code that tells JavaScript what ran, and waits for real. */
const TELLS = `
pub fn tell(what: str) { js.expr("globalThis.told.push(#0)") }
priv fn told(what: str, x: u32) -> u32 { tell(what); x }
priv fn pause(ms: u32) -> js.Promise<u32> { js.expr("new Promise((done) => setTimeout(() => done(#0), #0))") }
/// Waits, says so, and gives the time it took.
priv fn step(what: str, ms: u32) -> u32 ${WAITS} { let took = pause(ms).wait(); tell(what); took }
pub struct Empty {}
priv fn refuse(what: str) -> u32 ${WAITS} fails { Empty } { let took = step(what, 1); if took > 0 { fail Empty {} }; took }
/// The same for promises of JavaScript: one that comes, and one that fails.
priv fn come(what: str, ms: u32) -> js.Value { js.expr("new Promise((done) => setTimeout(() => { globalThis.told.push(#0); done(#1); }, #1))") }
priv fn break_off(what: str, ms: u32) -> js.Value { js.expr("new Promise((_, no) => setTimeout(() => { globalThis.told.push(#0); no(new Error(#0)); }, #1))") }
/// The code of a worker, which skips two messages.
priv fn serve(page: js.Port<u32, u32>) ${WAITS} {
    let _ = page.next()
    let _ = page.try_next()
    let n = page.next()
    tell("w$n")
    page.post(n)
    page.post(n + 1)
}
priv fn ask_worker() -> u32 ${WAITS} fails { js.Error } {
    let w = js.Worker.here(serve)
    w.post(1)
    w.post(2)
    // An open worker would keep Node running.
    defer w.end()
    let _ = w.ask(3)?
    let n = w.next()?
    tell("a$n")
    n
}
`;

/** Each way to wait, and what its tasks tell. */
const WAYS = {
  race: ['race { step("a", 1), step("b", 300) }', 'a'],
  race_ok: ['race_ok { refuse("a")?, step("b", 5) }', 'a b'],
  race_lost: [
    'try { race_ok { refuse("a")?, refuse("b")? } } catch { Empty {} => 0 }',
    'a b',
  ],
  all: ['all { step("a", 1), step("b", 2) }', 'a b'],
  all_or_none: [
    'try { all { refuse("a")?, step("b", 300) } } catch { Empty {} => (0u32, 0u32) }',
    'a',
  ],
  with_timeout: [
    'try { with_timeout(std.time.millis(500)) { step("a", 1) } } catch { std.tasks.Timeout { .. } => 0 }',
    'a',
  ],
  scope: [
    'scope { let t = fork { step("a", 1) }; let u = fork { step("b", 2) }; let _ = t.join(); u.join_ok() }',
    'a b',
  ],
  fork: ['scope { let t = fork { step("a", 1) }; t.join_ok() }', 'a'],
  par_map: [
    'std.tasks.par_map([1u32, 2], |ms: u32| -> u32 { step("p$ms", ms) })',
    'p1 p2',
  ],
  sleep: [
    'try { std.tasks.sleep(std.time.millis(30))? } catch { std.tasks.Cancelled {} => () }',
    '',
  ],
  promise: ['pause(30).wait()', ''],
  step: ['step("a", 1)', 'a'],
  later: ['js.later { => demo.parts.run("l") }', 'l'],
  attempt: [
    'match js.attempt({ => js.throw_error<u32>("no") }) { .Ok(_) => tell("k"), .Err(_) => tell("e") }',
    'e',
  ],
  attempt_later: [
    'match js.attempt_later({ => come("a", 1) }) { .Ok(_) => tell("k"), .Err(_) => tell("e") }',
    'a k',
  ],
  attempt_lost: [
    'match js.attempt_later({ => break_off("a", 1) }) { .Ok(_) => tell("k"), .Err(_) => tell("e") }',
    'a e',
  ],
  worker: ['try { ask_worker()? } catch { js.Error { .. } => 0 }', 'a4 w3'],
};

/** Calls that are made for their failure, and a text each that it takes and refuses. */
const CHECKS = {
  parse_u32: ['std.num.parse_u32(s)?', '12', 'x'],
  parse_i64: ['std.num.parse_i64(s)?', '-12', '-'],
  parse_f64: ['std.num.parse_f64(s)?', '1.5', 'x'],
  find: ['s.find("x")?', 'axb', 'abc'],
  find_from: ['s.find_from("x", 1)?', 'axb', 'xbc'],
  rfind: ['s.rfind("x")?', 'axb', 'abc'],
  split_once: ['std.text.split_once(s, "x")?', 'axb', 'abc'],
  rsplit_once: ['std.text.rsplit_once(s, "x")?', 'axb', 'abc'],
  strip_prefix: ['std.text.strip_prefix(s, "x")?', 'xb', 'abc'],
  strip_suffix: ['std.text.strip_suffix(s, "x")?', 'ax', 'abc'],
  from_utf8: ['std.text.from_utf8(bytes_of(s))?', 'ab', 'broken'],
  validate_utf8: ['std.bytes.validate_utf8(bytes_of(s))?', 'ab', 'broken'],
  get: ['counts.get(s)?', 'a', 'b'],
  index_of: ['counts.index_of(s)?', 'a', 'b'],
  from_json: ['js.from_json<u32>(s)?', '12', '{'],
};

const camel = (text) => text.replace(/_(.)/g, (_, c) => c.toUpperCase());
const { checked, fast } = await build(
  [
    TELLS,
    ...Object.entries(WAYS).map(
      ([way, [code]]) => `
/// Nobody waits for it.
pub fn start_${way}() ${WAITS} { let _ = js.start { => let _ = ${code} } }
/// Nobody waits for it, or takes what it gives.
pub fn give_${way}() ${WAITS} { let _ = js.start { => ${code} } }
/// Between other steps of a function that waits.
pub fn in_${way}() ${WAITS} { tell("0"); let _ = ${code}; tell("1") }
/// In a task that can be stopped.
pub fn inner_${way}() ${WAITS} {
    try { with_timeout(std.time.millis(9000)) { let _ = ${code}; tell("0") } } catch { std.tasks.Timeout { .. } => () }
    tell("1")
}`
    ),
    `
priv fn bytes_of(s: str) -> Vec<u8> { if s == "broken" { [255u8] } else { std.bytes.of_str(s) } }`,
    ...Object.entries(CHECKS).map(
      ([check, [code]]) => `
pub fn takes_${check}(s: str) -> bool {
    let counts = Map.new<str, u32>()
    counts.insert("a", 1)
    try { let _ = ${code}; let _ = counts.len(); true } catch { _ => false }
}`
    ),
    `
/// Time is up while it waits for what it attempts.
pub fn stopped() ${WAITS} {
    try {
        with_timeout(std.time.millis(20)) {
            match js.attempt_later({ => come("late", 200) }) { .Ok(_) => tell("k"), .Err(_) => tell("e") }
            tell("on")
        }
    } catch { std.tasks.Timeout { .. } => tell("stopped") }
}
pub fn checked_first(s: str) -> str fails { std.Malformed, std.Overflow } { let _ = std.num.parse_u32(s)?; "fine" }
pub struct Pair { a: u32, b: u32 }
/// The fields are written in another order than declared.
pub fn in_fields(s: str, t: str) -> Pair fails { std.Malformed, std.Overflow, std.NotFound } { Pair { b: std.num.parse_u32(s)?, a: t.find("x")?.to_u32() } }

pub fn changed() -> Vec<str> {
    let out: Vec<str> = []
    let xs: Vec<u32> = [1, 2, 3, 4, 5, 6]
    let _ = xs.try_pop()
    let _ = xs.pop() ?? 0
    let _ = xs.remove(0) ?? 0
    let _ = xs.swap_remove(0) ?? 0
    out.push(std.text.join(["$x" for x in xs], " "))
    let m = Map.new<str, u32>()
    m.insert("a", 1)
    m.insert("b", 1)
    let _ = m.replace("a", 2)
    let _ = m.remove("b")
    let _ = m.get_or_insert_with("c", { => 3 })
    let _ = m.update_or_insert("a", { => 0 }, { mut v => v += 5 })
    out.push(std.text.join(["$k\${m.get_cloned(k) ?? 0}" for k in ["a", "b", "c"]], " "))
    let s: Set<str> = Set.new()
    let _ = s.insert("x")
    let _ = s.insert("y")
    let _ = s.remove("x")
    out.push("\${s.len()}")
    let c = std.cell.Cell.new<u32>(1)
    let _ = c.replace(5)
    out.push("\${c.get()}")
    let a = std.sync.Atomic.new<u64>(1)
    let _ = a.fetch_add(2, .SeqCst)
    let _ = a.compare_exchange(3, 9, .SeqCst, .SeqCst)
    out.push("\${a.load(.SeqCst)}")
    let _ = a.swap(4, .SeqCst)
    out.push("\${a.load(.SeqCst)}")
    let t = "old"
    let u = "other"
    let _ = std.mem.replace(mut t, "new")
    let _ = std.mem.take(mut u)
    out.push("$t$u")
    out
}

priv fn is_wanted(x: u32) -> bool { tell("w$x"); x > 1 }
priv fn make(x: u32) -> u32 { told("m$x", x * 2) }
/// Asks about the first item and makes the first new one before it asks about the second.
pub fn list(xs: Vec<u32>) -> Vec<u32> { [make(x) for x in xs if is_wanted(x)] }
/// Takes each one once, which it only knows after it took it.
pub fn once(xs: Vec<u32>) -> Vec<u32> {
    let seen = std.cell.Cell.new<u32>(0)
    [take(seen, x) for x in xs if seen.get() < x]
}
priv fn take(seen: std.cell.Cell<u32>, x: u32) -> u32 { seen.set(x + 1); x }
pub fn replaced() -> Pair { let p = Pair { a: told("old", 1), b: told("b", 2) }; p.a = told("new", 3); p }

/// js: (#0 === #1 ? 0 : #0 < #1 ? -1 : 1)
priv fn order_of(a: u32, b: u32) -> i32 { if a == b { 0 } else if a < b { -1 } else { 1 } }
pub fn named_twice() -> i32 { order_of(told("a", 1), told("b", 2)) }
/// js: (#1 - #0)
priv fn distance(from: u32, to: u32) -> u32 { to - from }
pub fn named_late() -> u32 { distance(told("a", 1), told("b", 3)) }
/// js: 5
priv fn five(_x: u32) -> u32 { 5 }
pub fn not_named() -> u32 { five(told("a", 1)) }
pub struct Count { n: u32 }
priv fn next(mut c: Count) -> u32 { c.n += 1; c.n }
/// js: (#0 + #1 + #0)
priv fn around(a: u32, b: u32) -> u32 { a + b + a }
pub fn read_before() -> u32 { let c = Count { n: 1 }; around(c.n, next(mut c)) }`,
  ].join('\n'),
  [],
  {
    more: {
      'demo.parts': `pub fn run(what: str) -> u32 { demo.tell(what); 1 }`,
    },
  }
);
const builds = Object.entries({ checked, fast });

/** What the program told until it had told `count` things, what `run` gave, and how long that took. */
async function hear(run, count = 0) {
  globalThis.told = [];
  const from = performance.now();
  const gave = await run();
  const took = performance.now() - from;
  while (globalThis.told.length < count && performance.now() - from < 5000)
    await sleep(5);
  // Anything more than that would be a mistake too.
  await sleep(10);
  return { told: globalThis.told.join(' '), gave, took };
}
const words = (text) => text.split(' ').filter((word) => word !== '');

for (const [way, [, tells]] of Object.entries(WAYS))
  test(`${way} runs when nobody uses what it gives`, async () => {
    const alone = words(tells);
    const among = ['0', '1', ...alone];
    for (const [kind, m] of builds)
      for (const [how, wanted] of Object.entries({
        start: alone,
        give: alone,
        in: among,
        inner: among,
      })) {
        const got = await hear(m[camel(`${how}_${way}`)], wanted.length);
        assert.deepEqual(words(got.told).toSorted(), wanted, `${kind}: ${how}`);
        // Without this one, nothing would show that it waited.
        if (how === 'in' && tells === '') assert.ok(got.took > 25, kind);
      }
  });

test('what stops a task is nothing that its code can catch', async () => {
  for (const [kind, m] of builds)
    assert.equal((await hear(m.stopped, 2)).told, 'stopped late', kind);
});

// That each function of the runtime has a line there is a test of the compiler's own, in `js/acts_tests.blood`.
test('the table of what the runtime does names nothing else', () => {
  const read = (name) =>
    readFileSync(new URL(`../js/${name}.blood`, import.meta.url), 'utf8');
  const made = new Set(
    Array.from(
      (read('runtime') + read('fast')).matchAll(/^export const (\w+)/gm),
      ([, name]) => name
    )
  );
  const table = read('acts')
    .split('fn deed_of(')[1]
    .split('_ => return .None')[0];
  const named = Array.from(table.matchAll(/"(\w+)"/g), ([, name]) => name);
  assert.ok(named.length > 200);
  assert.deepEqual(
    named.filter((name) => !made.has(name)),
    []
  );
});

test('a call that may fail does so when nobody uses what it gives', () => {
  for (const [kind, m] of builds) {
    for (const [check, [, good, bad]] of Object.entries(CHECKS))
      assert.deepEqual(
        [good, bad].map(m[camel(`takes_${check}`)]),
        [true, false],
        `${kind}: ${check}`
      );
    assert.equal(m.checkedFirst('1'), 'fine');
    assert.throws(() => m.checkedFirst('x'), { type: 'std.Malformed' });
  }
});

test('a change happens when nobody uses what it gives', () => {
  for (const [kind, m] of builds)
    assert.deepEqual(
      m.changed(),
      ['4 3', 'a7 b0 c3', '1', '5', '9', '4', 'new'],
      kind
    );
});

test('calls run in the order of the source', async () => {
  for (const [kind, m] of builds) {
    const list = await hear(() => m.list([1, 2, 3]));
    assert.deepEqual(list.gave, [4, 6]);
    assert.equal(list.told, 'w1 w2 m2 w3 m3', kind);
    assert.deepEqual(m.once([1, 2, 3, 4, 5]), [1, 3, 5], kind);
    const replaced = await hear(m.replaced);
    assert.deepEqual(replaced.gave, { a: 3, b: 2 });
    assert.equal(replaced.told, 'old b new', kind);
    // The first of two failures is the one that counts.
    assert.throws(
      () => m.inFields('x', 'abc'),
      { type: 'std.Malformed' },
      kind
    );
    assert.throws(() => m.inFields('1', 'abc'), { type: 'std.NotFound' }, kind);
  }
});

test('an argument runs once and in its turn, however the code of a function names it', async () => {
  for (const [kind, m] of builds)
    for (const [name, wanted] of Object.entries({
      namedTwice: [-1, 'a b'],
      namedLate: [2, 'a b'],
      notNamed: [5, 'a'],
      readBefore: [4, ''],
    })) {
      const { gave, told } = await hear(m[name]);
      assert.deepEqual([gave, told], wanted, `${kind}: ${name}`);
    }
});
