// The worker for rules, in Node's threads. Ported from the original's tests of its engine and its runtime, besides what
// this one does differently on purpose.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, afterEach, test } from 'node:test';
import { build } from '../../../../tools/bloodjs/test/build.mjs';
import { alive, endAll } from '../../../../tools/bloodjs/test/threads.mjs';

const { fast, folder } = await build(
  `
/// Gives somebody a function that runs a rule on a text.
pub fn open(give: js.Fn<fn(js.Fn<fn(str, str) -> js.Promise<Result<Vec<rules.Span>, rules.Trouble>>>) -> ()>) needs { std.tasks.Tasks } {
    provide { rules.web.InWorker } { give.send(finder()) }
}
fn finder() -> js.Fn<fn(str, str) -> js.Promise<Result<Vec<rules.Span>, rules.Trouble>>> needs { rules.Engine } {
    js.answer2 { source, text => ask(js.Ref.of(Asked { source: source.clone(), text: text.clone() })) }
}
struct Asked { source: str, text: str }
fn ask(asked: js.Ref<Asked>) -> js.Promise<Result<Vec<rules.Span>, rules.Trouble>> needs { rules.Engine } {
    js.start { =>
        let Asked { source, text } = asked.take()
        try rules.Engine.find(source, text)
    }
}`,
  ['rules', 'rules.web'],
  { onlyFast: true }
);

// The interpreter keeps its limits, so a rule can neither hang nor break it. Two words stand for what could go wrong
// all the same. The clock there only goes on while the worker computes, however busy the computer is.
const own = join(folder, 'rules');
const file = join(
  own,
  readdirSync(own).find((name) => name.endsWith('serve.worker.js'))
);
writeFileSync(
  file,
  `import { parentPort } from 'node:worker_threads';
parentPort.on('message', (message) => {
  // Only our own code knows what the fields are called.
  const said = Object.values(message);
  if (said.includes('hang')) for (;;);
  if (said.includes('break')) throw new TypeError('A bug');
});
performance.now = () => {
  const { user, system } = process.threadCpuUsage();
  return (user + system) / 1000;
};
${readFileSync(file, 'utf8')}`
);

// How long the page would wait, and how long it really does here. A worker needs a moment to start, and more when the
// computer has much else to do.
const later = globalThis.setTimeout;
const waits = [];
let short = {};
globalThis.setTimeout = (run, ms, ...rest) => {
  waits.push(ms);
  return later(run, short[ms] ?? 60_000, ...rest);
};

after(endAll);
afterEach(async () => {
  await endAll();
  waits.length = 0;
  short = {};
});
const open = async () => {
  const find = await new Promise((give) => fast.open(give));
  return async (source, text) => {
    const { $, value, error } = await find(source, text);
    return $ === 'Ok' ? value : error;
  };
};
const words = (word) =>
  `function* detect(text: string) { for (const m of text.matchAll(/${word}/g)) yield { start: m.index!, end: m.index! + m[0].length } }`;

test('one worker runs all rules, and starts with the first', async () => {
  const find = await open();
  assert.equal(alive(), 0);
  const text = '😀 However, however';
  assert.deepEqual(await find(words('[Hh]owever'), text), [
    { start: 3, end: 10 },
    { start: 12, end: 19 },
  ]);
  assert.deepEqual(await find(words('none'), text), []);
  assert.deepEqual(
    await Promise.all([find(words('H'), text), find(words(','), text)]),
    [[{ start: 3, end: 4 }], [{ start: 10, end: 11 }]]
  );
  assert.equal(alive(), 1);
  // It had ten seconds to start, and each rule a second and a half.
  assert.deepEqual(waits, [10_000, 1500, 1500, 1500, 1500]);
});

test('a rule that can’t run says why, and the worker stays', async () => {
  const find = await open();
  const mark = (start, end) =>
    `const detect = () => [{ start: ${start}, end: ${end} }]`;
  for (const [source, trouble] of [
    ['function detect( {', 'Syntax'],
    ['const other = 1', 'Syntax'],
    ['function detect(text) { throw Error(text) }', 'Failed'],
    ['const detect = () => 1', 'Failed'],
    [mark(0, 5), 'Range'],
    [mark(0, 1), 'Range'],
    [mark(2, 4), 'Range'],
    [mark(1, 1), 'Range'],
    [mark('"0"', 2), 'Range'],
    ['function detect() { for (;;); }', 'Limit'],
    [`/* ${'x'.repeat(16_384)} */`, 'Input'],
  ])
    assert.equal(await find(source, '😀a\nb'.slice(0, 4)), trouble, source);
  assert.equal(await find(words('a'), 'a'.repeat(1_000_001)), 'Input');
  assert.deepEqual(await find(words('a'), '😀a\n'), [{ start: 2, end: 3 }]);
  assert.equal(alive(), 1);
});

test('a worker that hangs is ended before the next rule', async () => {
  const find = await open();
  assert.deepEqual(await find(words('a'), 'a'), [{ start: 0, end: 1 }]);
  short = { 1500: 200 };
  const first = find('hang', 'a');
  const others = [find(words('b'), 'ab'), find(words('a'), 'ab')];
  assert.equal(await first, 'Limit');
  // The next worker isn't ready yet, so its rules get all their time.
  short = {};
  assert.deepEqual(await Promise.all(others), [
    [{ start: 1, end: 2 }],
    [{ start: 0, end: 1 }],
  ]);
  assert.equal(alive(), 1);
});

test('a worker with a bug is ended, and the next rule gets another', async () => {
  const find = await open();
  const all = [find('break', 'a'), find(words('a'), 'a')];
  assert.deepEqual(await Promise.all(all), [
    'Unavailable',
    [{ start: 0, end: 1 }],
  ]);
  assert.equal(alive(), 1);
});

test('a worker that never comes doesn’t stop the next', async () => {
  const find = await open();
  renameSync(file, `${file}.gone`);
  assert.equal(await find(words('a'), 'a'), 'Unavailable');
  assert.equal(alive(), 0);
  renameSync(`${file}.gone`, file);
  // One that is never ready is ended after ten seconds.
  short = { 10_000: 1 };
  assert.equal(await find(words('a'), 'a'), 'Unavailable');
  assert.equal(alive(), 0);
  short = {};
  assert.deepEqual(await find(words('a'), 'a'), [{ start: 0, end: 1 }]);
});
