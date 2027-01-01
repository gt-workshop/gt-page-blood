// Code that a page loads when it uses it: `js.later`.
import assert from 'node:assert/strict';
import {
  appendFileSync,
  existsSync,
  readdirSync,
  readFileSync,
  rmSync,
} from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { build } from './build.mjs';
import { bundled } from './bundlers.mjs';

const WAITS = 'needs { std.tasks.Tasks }';
const more = {
  'demo.markdown': `
pub struct Empty {}
pub fn title(text: str) -> str { text.split("\\n")[0].clone() }
pub fn parse(text: str) -> Vec<str> { text.split("\\n") }
pub fn render(lines: Vec<str>) -> str { std.text.join(lines, "|") }
pub fn count(text: str) -> u64 fails { Empty } {
    if text.len() == 0 { fail Empty {} }
    parse(text).len()
}
pub fn slow(text: str) -> str ${WAITS} { pause(30).wait(); "slow $text" }
priv fn pause(ms: u32) -> js.Promise<u32> { js.expr("new Promise((done) => setTimeout(() => done(1), #0))") }`,
  'demo.colors': `
pub fn of(text: str) -> str { "[$text]" }`,
};
/** The modules of the program that a module needs before it runs. */
const needs = (text) =>
  [...text.matchAll(/^import .* from "(.*)";$/gm)]
    .map((one) => one[1])
    .filter((path) => !path.endsWith('blood-runtime.js'));

test('a block loads what it uses of other namespaces', async () => {
  const { checked, fast, text, types } = await build(
    `
pub fn titled(text: str) -> str ${WAITS} { js.later { => demo.markdown.title(text) } }
pub fn both(text: str) -> str ${WAITS} {
    let whole = js.later { =>
        let lines = demo.markdown.parse(text)
        demo.markdown.render(lines)
    }
    "<$whole>"
}
pub fn two(text: str) -> str ${WAITS} { js.later { => demo.colors.of(demo.markdown.title(text)) } }
pub fn each(texts: Vec<str>) -> Vec<str> ${WAITS} {
    let out: Vec<str> = []
    for t in texts { if t.len() > 1 { out.push(js.later { => demo.markdown.title(t) }) } }
    out
}
pub fn slow(text: str) -> str ${WAITS} { js.later { => demo.markdown.slow(text) } }
pub fn nested(text: str) -> str ${WAITS} {
    js.later { =>
        let t = demo.markdown.title(text)
        js.later { => demo.colors.of(demo.markdown.title(t)) }
    }
}
pub fn clicked() -> js.Fn<fn(str) -> js.Promise<str>> ${WAITS} { js.answer_later { text => js.later { => demo.markdown.title(text) } } }`,
    [],
    { more }
  );
  assert.deepEqual(needs(text), []);
  assert.match(
    text,
    /return \(await import\("\.\/demo\/markdown\.js"\)\)\.title\(text\);/
  );
  assert.match(
    text,
    /const \{ parse, render \} = await import\("\.\/demo\/markdown\.js"\);\n {4}return render\(parse\(text\)\);/
  );
  assert.match(
    text,
    /await Promise\.all\(\[import\("\.\/demo\/\w+\.js"\)\.then\(\(\{ \w+ \}\) => \w+\), import/
  );
  assert.match(
    types,
    /export function titled\(text: string\): Promise<string>;/
  );
  for (const m of [checked, fast]) {
    assert.equal(await m.titled('a\nb'), 'a');
    assert.equal(await m.both('a\nb'), '<a|b>');
    assert.equal(await m.two('a\nb'), '[a]');
    assert.deepEqual(await m.each(['a', 'bb\nc', 'dd']), ['bb', 'dd']);
    assert.equal(await m.slow('a'), 'slow a');
    assert.equal(await m.nested('a\nb'), '[a]');
    assert.equal(await m.clicked()('a\nb'), 'a');
  }
});

test('failures, services and changes go through a block as through any other', async () => {
  const { checked, fast, text } = await build(
    `
pub service Net { fn get(url: str) -> str }
pub fn count(text: str) -> u64 ${WAITS} fails { demo.markdown.Empty } { js.later { => demo.markdown.count(text)? } }
pub fn known(text: str) -> u64 ${WAITS} { try { js.later { => demo.markdown.count(text)? } } catch { demo.markdown.Empty { .. } => 0 } }
pub fn open(url: str) -> str needs { std.tasks.Tasks, Net } { js.later { => demo.markdown.title(Net.get(url)) } }
pub fn log(mut seen: Vec<str>, text: str) ${WAITS} {
    let n: u32 = 1
    js.later { => { seen.push(demo.markdown.title(text)); n += 1 } }
    seen.push("$n")
}`,
    [],
    { more }
  );
  assert.deepEqual(needs(text), []);
  for (const m of [checked, fast]) {
    assert.equal(await m.count('a\nb'), 2);
    await assert.rejects(m.count(''), { type: 'demo.markdown.Empty' });
    assert.deepEqual([await m.known(''), await m.known('a')], [0, 1]);
    assert.equal(await m.open('x', { get: (url) => `${url}!\n` }), 'x!');
    const seen = [];
    await m.log(seen, 'a\nb');
    assert.deepEqual(seen, ['a', '2']);
  }
});

test('what a block gives is there when it waits for a service, also in a task that can be stopped', async () => {
  const { checked, fast, text } = await build(
    `
pub service Net { fn get(url: str) -> str }
pub layer Slow: Net ${WAITS} { fn get(url: str) -> str { slow(url) } }
fn slow(text: str) -> str ${WAITS} { pause(5).wait(); "slow $text" }
priv fn pause(ms: u32) -> js.Promise<u32> { js.expr("new Promise((done) => setTimeout(() => done(1), #0))") }

pub enum Msg { Shown(str), Failed }
pub fn run(way: u32) -> Msg ${WAITS} { provide { Slow } { race(way) } }
fn race(way: u32) -> Msg needs { Net, std.tasks.Tasks } { race { work(way), late() } }
fn work(way: u32) -> Msg needs { Net, std.tasks.Tasks } { if way == 1 { in_a_value() } else if way == 2 { set() } else if way == 3 { several() } else { .Shown(tried()) } }
fn late() -> Msg ${WAITS} { pause(2000).wait(); .Failed }

fn in_a_value() -> Msg needs { Net, std.tasks.Tasks } { .Shown(js.later { => demo.parts.get("a") }) }
fn set() -> Msg needs { Net, std.tasks.Tasks } { let x = js.later { => demo.parts.get("a") }; .Shown("$x!") }
fn several() -> Msg needs { Net, std.tasks.Tasks } { .Shown(js.later { => demo.parts.around(demo.parts.get("a"), demo.colors.of("b")) }) }
fn tried() -> str needs { Net, std.tasks.Tasks } { try { js.try_later { => demo.parts.get("a") }? } catch { js.Error { .. } => "offline" } }`,
    [],
    {
      more: {
        ...more,
        'demo.parts': `
pub fn get(url: str) -> str needs { demo.Net } { let x = demo.Net.get(url); "$x, $x" }
pub fn around(a: str, b: str) -> str { "($a $b)" }`,
      },
      entry: 'demo.run',
    }
  );
  assert.deepEqual(needs(text), []);
  for (const m of [checked, fast])
    for (const [way, _0] of [
      'slow a, slow a',
      'slow a, slow a!',
      '(slow a, slow a [b])',
      'slow a, slow a',
    ].entries())
      assert.deepEqual(await m.run(way + 1), { $: 'Shown', _0 });
});

const START = `
pub fn main(text: str) -> str ${WAITS} { "\${demo.markdown.title(text)} \${open(text)}" }
fn open(text: str) -> str ${WAITS} { js.later { => "\${demo.markdown.count(text) ?? 0} \${heavy(text)}" } }
fn heavy(text: str) -> str { "HEAVY $text" }`;

test('what a page needs at once is apart from what it loads, also within a namespace', async () => {
  const { checked, fast, text, folder, said } = await build(START, [], {
    more,
    entry: 'demo.main',
  });
  assert.deepEqual(needs(text), ['./demo/markdown.js']);
  const at = (path) => readFileSync(join(folder, path), 'utf8');
  assert.match(at('demo/markdown.js'), /function title/);
  assert.doesNotMatch(at('demo/markdown.js'), /function (count|parse)/);
  assert.match(at('demo/markdown-later.js'), /export function count/);
  assert.match(at('demo-later.js'), /export function heavy/);
  assert.doesNotMatch(said, /note:/);
  for (const m of [checked, fast])
    assert.equal(await m.main('a\nb'), 'a 2 HEAVY a\nb');
});

test('each block loads only what it needs of a namespace', async () => {
  const { checked, fast, folder } = await build(
    `
pub fn main(text: str) -> str ${WAITS} { "\${demo.colors.of(titled(text))} \${counted(text)} \${drawn(text)}" }
fn titled(text: str) -> str ${WAITS} { js.later { => demo.markdown.title(text) } }
fn counted(text: str) -> u64 ${WAITS} { js.later { => demo.markdown.count(text) ?? 0 } }
fn drawn(text: str) -> str ${WAITS} { js.later { => demo.markdown.render(demo.markdown.parse(text)) } }`,
    [],
    { more, entry: 'demo.main' }
  );
  const modules = readdirSync(join(folder, 'demo'))
    .filter((name) => /^markdown.*\.js$/.test(name))
    .map((name) => readFileSync(join(folder, 'demo', name), 'utf8'));
  const functions = modules.map((text) =>
    Array.from(text.matchAll(/function (\w+)/g), (one) => one[1]).join(' ')
  );
  // Counting parses too, so `parse` is apart from what only one of them uses.
  assert.deepEqual(functions.toSorted(), ['count', 'parse', 'render', 'title']);
  for (const m of [checked, fast])
    assert.equal(await m.main('a\nb'), '[a] 2 a|b');
});

test('bundlers give what a page loads later files of their own', async () => {
  const { folder } = await build(START, [], { more, entry: 'demo.main' });
  const all = await bundled(
    folder,
    `import { main } from './demo.js';\nglobalThis.said = main('a\\nb');\n`
  );
  for (const { name, first, later, start } of all) {
    assert.doesNotMatch(first, /HEAVY/, name);
    assert.match(later, /HEAVY/, name);
    assert.match(later, /demo\.markdown\.Empty/, name);
    await import(pathToFileURL(start).href);
    assert.equal(await globalThis.said, 'a 2 HEAVY a\nb', name);
  }
});

test('bundlers leave out what a block does not name', async () => {
  const { folder } = await build(
    `
pub fn one() -> str ${WAITS} { js.later { => demo.parts.a() } }
pub fn two() -> str ${WAITS} { js.later { => "\${demo.parts.b()}\${demo.parts.b()}" } }
pub fn three() -> str ${WAITS} { js.later { => "\${demo.parts.c()}\${demo.other.d()}\${demo.other.e()}" } }`,
    [],
    {
      more: {
        'demo.parts':
          'pub fn a() -> str { "PART A" }\npub fn b() -> str { "PART B" }\npub fn c() -> str { "PART C" }\npub fn unused() -> str { "UNUSED" }',
        'demo.other':
          'pub fn d() -> str { "OTHER D" }\npub fn e() -> str { "OTHER E" }\npub fn more() -> str { "UNUSED" }',
      },
    }
  );
  const all = await bundled(
    folder,
    `import { one, two, three } from './demo.js';\nglobalThis.parts = Promise.all([one(), two(), three()]);\n`
  );
  for (const { name, first, later, start } of all) {
    assert.doesNotMatch(first, /PART|OTHER/, name);
    for (const part of ['PART A', 'PART B', 'PART C', 'OTHER D', 'OTHER E'])
      assert.ok(later.includes(part), `${name}: ${part}`);
    // esbuild keeps every export of a module that an `import()` names.
    if (name !== 'esbuild') assert.doesNotMatch(later, /UNUSED/, name);
    await import(pathToFileURL(start).href);
    assert.deepEqual(
      await globalThis.parts,
      ['PART A', 'PART BPART B', 'PART COTHER DOTHER E'],
      name
    );
  }
});

test('a block can load npm modules', async () => {
  const { checked, fast, text } = await build(`
pub fn join(a: str) -> str ${WAITS} { js.later { => joined(a, "b") } }
pub fn base(a: str) -> str ${WAITS} { js.later { => { let s = name_of(a); "$s $s" } } }
pub fn all(a: str) -> bool ${WAITS} { js.later { => whole(a) } }
priv fn joined(a: str, b: str) -> str { js.import("node:path", "posix.join", pure: true) }
priv fn name_of(a: str) -> str { js.import("node:path", "basename", pure: true) }
priv fn whole(a: str) -> bool { js.import("node:assert", "default", pure: false) }`);
  assert.deepEqual(needs(text), []);
  assert.match(text, /\(await import\("node:path"\)\)\.posix\.join\(a, "b"\)/);
  assert.match(text, /const \{ basename \} = await import\("node:path"\);/);
  for (const m of [checked, fast]) {
    assert.equal(await m.join('a'), 'a/b');
    assert.equal(await m.base('a/b'), 'b b');
    await m.all('yes');
  }
});

test('code that did not load is a js.Error for `try_later`', async () => {
  const { fast, folder } = await build(
    `
pub fn title(text: str) -> str ${WAITS} {
    try { js.try_later { => demo.markdown.title(text) }? } catch { js.Error { .. } => "offline" }
}`,
    [],
    { more }
  );
  assert.ok(existsSync(join(folder, 'demo/markdown.js')));
  rmSync(join(folder, 'demo/markdown.js'));
  assert.equal(await fast.title('a'), 'offline');
});

test('a task that is stopped while its code loads does not run it', async () => {
  const { fast, folder } = await build(
    `
pub fn race() -> str ${WAITS} {
    try { with_timeout(std.time.millis(20)) { js.later { => seen(demo.markdown.title("ran")) } } } catch { std.tasks.Timeout { .. } => "late" }
}
priv fn seen(text: str) -> str { js.expr("globalThis.seen = #0") }`,
    [],
    { more }
  );
  appendFileSync(
    join(folder, 'demo/markdown.js'),
    'await new Promise((done) => setTimeout(done, 60));\n'
  );
  assert.equal(await fast.race(), 'late');
  await new Promise((done) => setTimeout(done, 100));
  assert.equal(globalThis.seen, undefined);
});
