// Code that runs in a thread of its own: `js.Worker`.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { build } from './build.mjs';
import { bundled } from './bundlers.mjs';
import { alive, endAll } from './threads.mjs';

after(endAll);

const WAITS = 'needs { std.tasks.Tasks }';
const words = `
pub struct Ask { text: str, limit: Option<u32> = .None }
pub enum Token { Word(str), Number { value: u32, at: (u64, u64) }, End }
pub fn serve(page: js.Port<Ask, Vec<Token>>) ${WAITS} { while true { page.post(split(page.next())) } }
fn split(a: Ask) -> Vec<Token> {
    let out: Vec<Token> = []
    let most = a.limit ?? 100
    for w in a.text.split_whitespace() {
        if out.len() >= most.to_u64() { break }
        assert w != "HEAVY"
        let number: Option<u32> = try std.num.parse_u32(w)
        out.push(if number is .Some(value) { .Number { value, at: (1, w.len()) } } else { .Word(w.clone()) })
    }
    out.push(.End)
    out
}`;
const WORDS = 'js.Worker<demo.words.Ask, Vec<demo.words.Token>>';
const page = `
pub fn start() -> ${WORDS} ${WAITS} fails { js.Error } { js.Worker.start(demo.words.serve)? }
pub fn here() -> ${WORDS} ${WAITS} { js.Worker.here { port => demo.words.serve(port) } }
pub fn ask(w: ${WORDS}, text: str, limit: Option<u32>) -> Vec<demo.words.Token> ${WAITS} fails { js.Error } {
    w.ask(demo.words.Ask { text: text.clone(), limit })?
}
// It sends its message, and is stopped at once.
pub fn hurry(w: ${WORDS}, text: str) -> u64 ${WAITS} fails { js.Error } {
    race {
        w.ask(demo.words.Ask { text: text.clone() })?.len()
        0
    }
}
pub fn listen(w: ${WORDS}, tell: js.Fn<fn(str) -> ()>) {
    w.listen { got => tell.send(match got { .Ok(all) => "\${all.len()}", .Err(e) => e.message }) }
}
pub fn post(w: ${WORDS}, text: str) { w.post(demo.words.Ask { text: text.clone() }) }
pub fn end(w: ${WORDS}) { w.end() }`;
const more = { 'demo.words': words };
/** The messages of \`listen\`, once there are this many. */
const heard = (m, worker) => {
  const all = [];
  let tell;
  m.listen(worker, (text) => {
    all.push(text);
    tell?.();
  });
  return async (count) => {
    while (all.length < count) await new Promise((next) => (tell = next));
    return all;
  };
};

test('a worker answers as the same code does in the page', async () => {
  const { checked, fast, text, folder } = await build(page, [], { more });
  assert.match(
    text,
    /new Worker\(new URL\("\.\/demo\.words\.serve\.worker\.js", import\.meta\.url\), \{ type: "module" \}\)/
  );
  assert.match(
    readFileSync(join(folder, 'demo.words.serve.worker.js'), 'utf8'),
    /^\/\/ .*\nimport \{ work \} from "\.\/blood-worker\.js";\nimport \{ serve \} from "\.\/demo\/words\.js";\n\nwork\(serve\);\n$/
  );
  for (const m of [checked, fast])
    for (const open of [m.start, m.here]) {
      const worker = open();
      const ask = (...given) => m.ask(worker, ...given);
      // Each gets its own answer, also after one that nobody waited for.
      assert.equal(await m.hurry(worker, 'late'), 0);
      assert.deepEqual(
        await Promise.all([ask('a 12'), ask('b c', 1), ask('')]),
        [
          [
            { $: 'Word', _0: 'a' },
            { $: 'Number', value: 12, at: [1, 2] },
            'End',
          ],
          [{ $: 'Word', _0: 'b' }, 'End'],
          ['End'],
        ]
      );
      const waits = ask('d');
      m.end(worker);
      await assert.rejects(waits, { message: 'The worker was ended' });
      await assert.rejects(ask('e'), { message: 'The worker was ended' });
    }
  assert.equal(alive(), 0);
});

test('a page hears of every message, and of the bug that ends a worker', async () => {
  const { checked, fast } = await build(page, [], { more });
  for (const m of [checked, fast]) {
    const worker = m.start();
    m.post(worker, 'a b');
    const said = heard(m, worker);
    m.post(worker, '1');
    assert.deepEqual(await said(2), ['3', '2']);
    m.post(worker, 'HEAVY');
    assert.match((await said(3))[2], /^Uncaught .*assertion failed/);
    await assert.rejects(m.ask(worker, 'a'), { message: /assertion failed/ });
    assert.equal(alive(), 0);
  }
});

test('code of a worker can ask whether something newer came', async () => {
  const { checked, fast } = await build(
    `
/// Counts to the last number that came, and drops those before.
pub fn count(page: js.Port<u32, (u32, u32)>) ${WAITS} {
    let dropped: u32 = 0
    while true {
        let most = page.next()
        let n: u32 = 0
        while n < most {
            spin(2)
            n += 1
            while page.try_next() is .Some(newer) { most = newer; n = 0; dropped += 1 }
        }
        page.post((n, dropped))
    }
}
/// Keeps the thread busy.
priv fn spin(ms: u32) { js.expr("((ms) => { const end = performance.now() + ms; while (performance.now() < end); })(#0)") }
pub fn start() -> js.Worker<u32, (u32, u32)> ${WAITS} fails { js.Error } { js.Worker.start(count)? }
pub fn post(w: js.Worker<u32, (u32, u32)>, n: u32) { w.post(n) }
pub fn next(w: js.Worker<u32, (u32, u32)>) -> (u32, u32) ${WAITS} fails { js.Error } { w.next()? }`
  );
  for (const m of [checked, fast]) {
    const worker = m.start();
    m.post(worker, 2);
    assert.deepEqual(await m.next(worker), [2, 0]);
    for (const n of [100_000, 100_000, 3]) m.post(worker, n);
    assert.deepEqual(await m.next(worker), [3, 2]);
  }
  await endAll();
});

test('a worker without waiting, and one in the page that cleans up', async () => {
  const { checked, fast } = await build(`
pub fn adds(page: js.Port<u32, u32>) { page.listen { n => page.post(n + 1) } }
pub fn tidies(page: js.Port<u32, u32>) ${WAITS} {
    defer note("left")
    while true { page.post(page.next() * 2) }
}
priv fn note(text: str) { js.expr("globalThis.noted.push(#0)") }
pub fn adding() -> js.Worker<u32, u32> fails { js.Error } { js.Worker.start(adds)? }
pub fn tidy() -> js.Worker<u32, u32> ${WAITS} { js.Worker.here(tidies) }
pub fn ask(w: js.Worker<u32, u32>, n: u32) -> u32 ${WAITS} fails { js.Error } { w.ask(n)? }
pub fn end(w: js.Worker<u32, u32>) { w.end() }`);
  for (const m of [checked, fast]) {
    const worker = m.adding();
    assert.deepEqual(
      await Promise.all([1, 2, 3].map((n) => m.ask(worker, n))),
      [2, 3, 4]
    );
    m.end(worker);
    globalThis.noted = [];
    const here = m.tidy();
    assert.equal(await m.ask(here, 4), 8);
    m.end(here);
    await new Promise((done) => setTimeout(done, 10));
    assert.deepEqual(globalThis.noted, ['left']);
  }
});

const PARTS = `
pub fn main(text: str) -> str ${WAITS} fails { js.Error } {
    let worker = js.Worker.start(serve)?
    defer worker.end()
    "\${short(text)} \${worker.ask(text.clone())?}"
}
pub fn serve(page: js.Port<str, str>) ${WAITS} { while true { page.post(heavy(page.next())) } }
fn heavy(text: str) -> str ${WAITS} { "HEAVY \${short(text)} \${js.later { => demo.rare.of(text) }}" }
fn short(text: str) -> str { text[0..1].clone() }`;
const parts = {
  'demo.rare': 'pub fn of(text: str) -> str { "RARE $text" }',
};

test('a page loads nothing of what only a worker does', async () => {
  const { checked, fast, text, folder } = await build(PARTS, [], {
    more: parts,
    entry: 'demo.main',
  });
  assert.doesNotMatch(text, /HEAVY|function serve/);
  assert.doesNotMatch(text, /import .*(demo-later|rare)/);
  const at = (path) => readFileSync(join(folder, path), 'utf8');
  assert.match(at('demo-later.js'), /import \{ short \} from "\.\/demo\.js"/);
  assert.match(at('demo-later.js'), /await import\("\.\/demo\/rare\.js"\)/);
  for (const m of [checked, fast])
    assert.equal(await m.main('abc'), 'a HEAVY a RARE abc');
  assert.equal(alive(), 0);
});

test('bundlers give a worker files of its own', async () => {
  const { folder } = await build(PARTS, [], {
    more: parts,
    entry: 'demo.main',
  });
  const all = await bundled(
    folder,
    `import { main } from './demo.js';\nglobalThis.said = main('abc');\n`
  );
  for (const { name, first, later, start } of all) {
    assert.doesNotMatch(first, /HEAVY|RARE/, name);
    assert.match(later, /HEAVY/, name);
    await import(pathToFileURL(start).href);
    assert.equal(await globalThis.said, 'a HEAVY a RARE abc', name);
  }
});
