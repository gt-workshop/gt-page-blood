// The worker that finds colors, in Node's threads, with a server for the grammars that can fail or keep somebody waiting.
import assert from 'node:assert/strict';
import { renameSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { after, afterEach, test } from 'node:test';
import { build } from '../../../../tools/bloodjs/test/build.mjs';
import { alive, endAll } from '../../../../tools/bloodjs/test/threads.mjs';
import { files } from '../../scripts/grammars.mjs';

const { fast, folder } = await build(
  `
/// Gives somebody a function that asks for colors, and one that doesn't wait for the answer.
pub fn open(grammars: str, give: js.Fn<fn(Asks) -> ()>) needs { std.tasks.Tasks } {
    provide { highlight.web.InWorker(grammars.clone()) } { give.send(asks()) }
}
pub struct Asks { colors: js.Fn<fn(Vec<highlight.Block>) -> js.Promise<Vec<Vec<highlight.Range>>>>, hurry: js.Fn<fn(Vec<highlight.Block>) -> js.Promise<u64>> }
fn asks() -> Asks needs { highlight.Painter, std.tasks.Tasks } {
    Asks { colors: js.answer { blocks => ask(js.Ref.of(blocks.clone())) }, hurry: js.answer { blocks => ask_in_vain(js.Ref.of(blocks.clone())) } }
}
fn ask(blocks: js.Ref<Vec<highlight.Block>>) -> js.Promise<Vec<Vec<highlight.Range>>> needs { highlight.Painter } {
    js.start { => highlight.Painter.colors(blocks.take()) }
}
fn ask_in_vain(blocks: js.Ref<Vec<highlight.Block>>) -> js.Promise<u64> needs { highlight.Painter, std.tasks.Tasks } { js.start { => hurry(blocks) } }
fn hurry(blocks: js.Ref<Vec<highlight.Block>>) -> u64 needs { highlight.Painter, std.tasks.Tasks } {
    race { highlight.Painter.colors(blocks.take()).len(), 0 }
}
/// The same colors without a worker.
pub fn here(blocks: Vec<highlight.Block>, files: js.Fn<fn(str) -> str>) -> Vec<Vec<highlight.Range>> {
    let h = highlight.Highlighter.new()
    for name in h.missing(blocks) { h.add(name, files.ask(name.clone())) }
    h.colors(blocks)
}`,
  ['highlight', 'highlight.web'],
  { onlyFast: true }
);

const grammars = files();
/** What was asked for, and what goes wrong: names that fail, and names that nobody answers. */
const log = [];
const broken = new Set();
const silent = new Set();
const server = createServer(({ url }, response) => {
  const name = /^\/grammars\/(.*)\.json$/.exec(url)[1];
  log.push(name);
  if (silent.has(name)) return;
  const text = broken.has(name) ? undefined : grammars.get(name);
  response.writeHead(text ? 200 : 500).end(text ?? 'Broken');
});
await new Promise((done) => server.listen(0, 'localhost', done));
const address = `http://localhost:${server.address().port}/grammars`;

// Nobody waits ten seconds here for what never comes: the next `short` of these waits end early. All others are as long as
// they should be, because a worker can need a while on a busy computer.
const later = globalThis.setTimeout;
const waits = [];
let short = 0;
globalThis.setTimeout = (run, ms, ...rest) => {
  waits.push(ms);
  const ends = ms === 10_000 && short > 0;
  if (ends) short--;
  return later(run, ends ? 300 : ms, ...rest);
};

after(async () => {
  await endAll();
  server.closeAllConnections();
  server.close();
});
afterEach(async () => {
  await endAll();
  log.length = 0;
  broken.clear();
  silent.clear();
});
const open = () => new Promise((give) => fast.open(address, give));

const js = { lang: 'js', text: 'const a = "é🌊";\n' };
const ts = { lang: 'ts', text: 'let a: string;' };
const json = { lang: 'json', text: '{ "a": 1 }' };
const html = { lang: 'html', text: '<p class="a"><script>let a = 1</script>' };
const here = (...blocks) => fast.here(blocks, (name) => grammars.get(name));

test('one worker finds all colors, and fetches each grammar once', async () => {
  const { colors } = await open();
  assert.deepEqual([alive(), log], [0, []]);
  const unknown = { lang: 'constructor', text: 'a' };
  assert.deepEqual(await colors([js, unknown, json]), here(js, unknown, json));
  assert.deepEqual(log.splice(0).sort(), ['javascript', 'json']);
  assert.ok(here(js)[0].length > 2);
  // HTML has styles and scripts inside.
  assert.deepEqual(await colors([html, js]), here(html, js));
  assert.deepEqual(log.splice(0).sort(), ['css', 'html']);
  assert.deepEqual(await colors([json, html]), here(json, html));
  assert.deepEqual([alive(), log], [1, []]);
});

test('code stays as it is without its grammar, and the next question tries again', async () => {
  const { colors } = await open();
  broken.add('typescript');
  assert.deepEqual(await colors([ts, json]), [[], here(json)[0]]);
  broken.clear();
  assert.deepEqual(await colors([ts]), here(ts));
  assert.deepEqual(log.sort(), ['json', 'typescript', 'typescript']);
});

test('a worker that takes too long is ended, and the questions after it get another', async () => {
  const { colors } = await open();
  silent.add('typescript');
  waits.length = 0;
  short = 1;
  const first = colors([ts]);
  const others = [colors([json]), colors([js])];
  assert.deepEqual(await first, []);
  assert.deepEqual(log, ['typescript']);
  assert.deepEqual(await Promise.all(others), [here(json), here(js)]);
  assert.ok(waits.includes(10_000));
  assert.equal(alive(), 1);
  silent.clear();
  assert.deepEqual(await colors([ts]), here(ts));
});

test('a worker that never comes doesn’t stop the next', async () => {
  const { colors } = await open();
  const file = join(folder, 'highlight/highlight.web.serve.worker.js');
  renameSync(file, `${file}.gone`);
  short = 1;
  assert.deepEqual(await colors([js]), []);
  assert.equal(alive(), 0);
  renameSync(`${file}.gone`, file);
  assert.deepEqual(await colors([js]), here(js));
});

test('nobody has to wait for an answer', async () => {
  const { colors, hurry } = await open();
  assert.equal(await hurry([js]), 0);
  assert.deepEqual(await colors([json]), here(json));
  assert.deepEqual(log, ['javascript', 'json']);
  assert.equal(alive(), 1);
});
