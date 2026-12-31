// Builds small programs with `--fast` and reads and runs what comes out. The checked build of the
// same program says what the answers should be.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const compiler = execFileSync(
  fileURLToPath(new URL('../bloodjs', import.meta.url)),
  ['--path'],
  { encoding: 'utf8' }
).trim();
const env = { ...process.env, BLOOD_STD_STORE: join(dirname(compiler), 'std') };
const dir = mkdtempSync(join(tmpdir(), 'bloodjs-'));
after(() => rmSync(dir, { recursive: true }));

const bindings = fileURLToPath(
  new URL('../../../packages/js', import.meta.url)
);

let count = 0;
async function build(source) {
  const cwd = join(dir, `p${count++}`);
  mkdirSync(join(cwd, 'demo'), { recursive: true });
  cpSync(bindings, join(cwd, 'js'), { recursive: true });
  writeFileSync(
    join(cwd, 'workspace.blood'),
    'Workspace { members: ["demo", "js"] }\n'
  );
  writeFileSync(
    join(cwd, 'demo/package.blood'),
    'Package { name: "demo", caps: [], deps: [Dep { name: "js" }] }\n'
  );
  writeFileSync(join(cwd, 'demo/demo.blood'), `namespace demo\n${source}`);
  const run = async (out, ...flags) => {
    execFileSync(
      compiler,
      ['build', 'demo', '--emit', 'js', ...flags, '-o', out],
      { cwd, env, stdio: ['ignore', 'ignore', 'inherit'] }
    );
    return import(pathToFileURL(join(cwd, out, 'demo.js')).href);
  };
  const [checked, fast] = [await run('checked'), await run('fast', '--fast')];
  return {
    checked,
    fast,
    text: readFileSync(join(cwd, 'fast/demo.js'), 'utf8'),
  };
}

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
  ];
  for (const name of Object.keys(calls))
    for (const text of texts)
      assert.equal(
        fast[name](text),
        checked[name](text),
        `${name}(${JSON.stringify(text)})`
      );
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
