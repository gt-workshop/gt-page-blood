// What people take from a page in Chrome: files, and texts on the clipboard. That one is another one here, so that nobody
// who runs this loses what they copied.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from '../../../../tools/bloodjs/test/build.mjs';

const root = fileURLToPath(new URL('../../../..', import.meta.url));
const { chromium } = createRequire(join(root, 'apps/desktop/package.json'))(
  'playwright-core'
);
const { folder } = await build(
  `
pub fn save(name: str, kind: str, text: str) -> str {
    provide { host.web.Tab } { match try host.Window.save(name, kind, text) { .Ok(_) => "", .Err(e) => e.detail } }
}
pub fn begin() -> u32 needs { std.tasks.Tasks } { provide { host.web.Clipboard } { host.Clipboard.begin(false) } }
pub fn finish(id: u32, move text: str) -> str needs { std.tasks.Tasks } {
    provide { host.web.Clipboard } { match try host.Clipboard.finish(id, .{ text }) { .Ok(_) => "", .Err(e) => e.detail } }
}
pub fn give_up(id: u32) needs { std.tasks.Tasks } { provide { host.web.Clipboard } { host.Clipboard.give_up(id) } }
`,
  ['host', 'host.web'],
  { onlyFast: true }
);

const browser = await chromium.launch({ channel: 'chrome' });
after(() => browser.close());

/** A page whose clipboard is `new`, `old`, as in browsers that take no promise, or `refused`. */
async function open(kind = 'new') {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('**/*', async (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname === '/')
      return route.fulfill({
        contentType: 'text/html',
        body: `<!doctype html><script type=module>window.ours = await import('/demo.js')</script>`,
      });
    const body = await readFile(join(folder, pathname)).catch(() => undefined);
    return body
      ? route.fulfill({ contentType: 'text/javascript', body })
      : route.fulfill({ status: 404 });
  });
  await page.goto('http://localhost/');
  await page.waitForFunction(() => window.ours);
  await page.evaluate((kind) => {
    window.calls = [];
    const refuse = () => {
      if (kind === 'refused')
        throw new DOMException('Write permission denied.', 'NotAllowedError');
    };
    const clipboard = {
      async write(items) {
        window.calls.push('write');
        refuse();
        const blob = await items[0].getType('text/plain');
        window.calls.push(blob.type, await blob.text());
      },
      async writeText(text) {
        window.calls.push('writeText');
        refuse();
        window.calls.push(text);
      },
    };
    Object.defineProperty(navigator, 'clipboard', { value: clipboard });
    if (kind === 'old') delete window.ClipboardItem;
  }, kind);
  const end = async () => {
    // A promise that nobody caught is reported a moment later.
    await page.evaluate(() => new Promise((done) => setTimeout(done, 50)));
    assert.deepEqual(errors, []);
    await page.close();
  };
  return { page, end };
}

test('a file has its name, its kind and its text', async () => {
  const { page, end } = await open();
  const file = ['Café # 1.md', 'text/markdown;charset=utf-8', 'Über “it” 👋\n'];
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.evaluate((file) => window.ours.save(...file), file),
  ]);
  assert.equal(download.suggestedFilename(), file[0]);
  assert.equal(await readFile(await download.path(), 'utf8'), file[2]);
  const kind = await page.evaluate((file) => {
    let blob;
    URL.createObjectURL = (given) => (blob = given) && 'blob:none';
    HTMLAnchorElement.prototype.click = () => {};
    return window.ours.save(...file) || blob.type;
  }, file);
  assert.equal(kind, file[1]);
  const problem = await page.evaluate((file) => {
    URL.createObjectURL = () => {
      throw new Error('no memory');
    };
    return window.ours.save(...file);
  }, file);
  assert.match(problem, /no memory/);
  await end();
});

/** Copies a text that takes a moment, and says what had already begun during the click. */
const copy = (page, text) =>
  page.evaluate(async (text) => {
    const { ours, calls } = window;
    calls.length = 0;
    const id = ours.begin();
    const atOnce = [...calls];
    await new Promise((done) => setTimeout(done, 10));
    return { atOnce, problem: await ours.finish(id, text), calls };
  }, text);

test('a copy begins with the click and gets its text later', async () => {
  const { page, end } = await open();
  for (const text of ['One “é”', 'Two'])
    assert.deepEqual(await copy(page, text), {
      atOnce: ['write'],
      problem: '',
      calls: ['write', 'text/plain', text],
    });
  await end();
});

test('an old browser copies as soon as there is a text', async () => {
  const { page, end } = await open('old');
  const { atOnce, problem, calls } = await copy(page, 'One');
  assert.deepEqual([atOnce, problem, calls], [[], '', ['writeText', 'One']]);
  await end();
});

test('people hear that they can’t copy', async () => {
  const { page, end } = await open('refused');
  assert.match((await copy(page, 'One')).problem, /permission denied/);
  await end();
});

test('a copy without a text ends, and others go on', async () => {
  for (const kind of ['new', 'old', 'refused']) {
    const { page, end } = await open(kind);
    const problem = await page.evaluate(async () => {
      const { ours } = window;
      const [first, second] = [ours.begin(), ours.begin()];
      ours.giveUp(first);
      return ours.finish(second, 'Two');
    });
    assert.equal(problem === '', kind !== 'refused');
    if (!problem)
      assert.equal(await page.evaluate(() => window.calls.at(-1)), 'Two');
    await end();
  }
});
