/** What the editor loads, and when, and that everything works before the rest of it is there. */
import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { chromium, type Browser, type Page } from 'playwright-core';
import { CHROME } from '../../../tools/bloodjs/test/chrome.mts';
import { dist } from '../build/folders.ts';
import { styles } from '../compare/styles.ts';
import { answered, DOCUMENT, visit } from './visit.ts';

const assets = join(dist, 'page/static/assets');
/** The scripts with the grader, which are all that know one of its words. */
const graders = globSync('*.js', { cwd: assets }).filter((file) =>
  readFileSync(join(assets, file), 'utf8').includes('notwithstanding')
);

const { origin } = await visit('page');
let browser: Browser;
before(async () => {
  browser = await chromium.launch({ executablePath: CHROME });
});
after(() => browser.close());

/** Opens GT Page for somebody new. `asked` has the names of all scripts that it asks for. */
async function open(prepare?: (page: Page) => Promise<unknown>) {
  const page = await browser.newPage({ reducedMotion: 'reduce' });
  page.setDefaultTimeout(20_000);
  const asked: string[] = [];
  page.on('request', (request) => {
    const script = /\/assets\/(.+\.js)$/.exec(request.url());
    if (script) asked.push(script[1]!);
  });
  page.on('pageerror', (error) => assert.fail(error));
  await prepare?.(page);
  await page.goto(origin);
  await page.waitForSelector(DOCUMENT);
  return { page, asked };
}

test('the first half of the page already looks right', async () => {
  const sent = await (await fetch(origin)).text();
  // Without its script, it stays as it is.
  const whole = sent.replace(/<script type="module".*?<\/script>/, '');
  const half = whole.slice(0, whole.indexOf('<script type="text/css">'));
  assert.ok(half.length < whole.length * 0.6, `${half.length} bytes`);
  /** What somebody sees who is here for the first time, and when they come back. */
  const look = async (body: string, width: number, theme: string) => {
    const page = await browser.newPage({
      viewport: { width, height: 800 },
      reducedMotion: 'reduce',
    });
    await page.addInitScript(
      (theme) => localStorage.setItem('gt-page-theme', theme),
      theme
    );
    await page.route(`${origin}/`, (route) =>
      route.fulfill({ contentType: 'text/html', body })
    );
    await page.goto(origin);
    await page.waitForSelector('.ProseMirror');
    await answered(page);
    const first = await page.evaluate(styles);
    await page.reload();
    await answered(page);
    const again = await page.evaluate(styles);
    await page.close();
    return [first, again] as const;
  };
  for (const theme of ['light', 'dark'])
    for (const width of [360, 700, 1000, 1440]) {
      const [early, late] = await Promise.all(
        [half, whole].map((body) => look(body, width, theme))
      );
      const about = `${theme}, ${width} wide`;
      for (const [visit, shown] of early!.entries()) {
        const then = late![visit]!;
        assert.ok(shown.length > 100, `${shown.length} elements`);
        assert.equal(shown.length, then.length, about);
        for (const [i, one] of shown.entries())
          assert.equal(one, then[i], `${about}, visit ${visit + 1}`);
      }
      assert.ok(early![0].length > early![1].length, 'The page to write on');
    }
});

test('the rest comes in one piece once the document is there, and nobody waits for it to type', async () => {
  const { promise: sent, resolve: send } = Promise.withResolvers<void>();
  const { page, asked } = await open(async (page) => {
    await page.route('**/assets/rest-*.js', async (route) => {
      await sent;
      await route.continue();
    });
    await page.addInitScript((isThere) => {
      const wait = new MutationObserver(() => {
        if (!document.querySelector(isThere)) return;
        performance.mark('document');
        wait.disconnect();
      });
      wait.observe(document, { childList: true, subtree: true });
    }, DOCUMENT);
  });
  const names = () => asked.map((name) => name.replace(/-[\w-]{8}\.js$/, ''));
  await page.click('.ProseMirror p');
  await page.keyboard.type('The bridge was built by friends.');
  await page.waitForSelector('.ProseMirror p:text("built by friends.")');
  assert.deepEqual(names(), ['editor', 'rest']);
  send();
  await page.waitForSelector('.ProseMirror [data-issue]:text("was built")');
  assert.deepEqual(names(), ['editor', 'rest', 'grading.web.serve.worker']);
  const [there, wanted] = await page.evaluate(() => [
    performance.getEntriesByName('document')[0]!.startTime,
    performance
      .getEntriesByType('resource')
      .find(({ name }) => name.includes('/assets/rest-'))!.startTime,
  ]);
  assert.ok(there! < wanted!, `${wanted} ms, and the document at ${there}`);
});

test('the HTML makes the same databases as the program', async () => {
  const databases = async (prepare: (page: Page) => Promise<unknown>) => {
    const page = await browser.newPage();
    await prepare(page);
    await page.goto(origin);
    const made = await page.evaluate(async () => {
      let all: IDBDatabaseInfo[] = [];
      while (all.length < 2) all = await indexedDB.databases();
      const about = all.map(async ({ name, version }) => {
        const request = indexedDB.open(name!);
        await new Promise((resolve) => (request.onsuccess = resolve));
        const open = request.result;
        const stores = [...open.objectStoreNames].map((store) => {
          const { keyPath, autoIncrement, indexNames } = open
            .transaction(store)
            .objectStore(store);
          return { store, keyPath, autoIncrement, indexes: [...indexNames] };
        });
        return { name, version, stores };
      });
      return Promise.all(about);
    });
    await page.close();
    return made.sort((a, b) => a.name!.localeCompare(b.name!));
  };
  const byHtml = await databases((page) =>
    page.route('**/assets/editor-*.js', (route) => route.abort())
  );
  const byProgram = await databases((page) =>
    page.addInitScript(() => {
      const { open } = IDBFactory.prototype;
      IDBFactory.prototype.open = () => {
        throw new Error('The program has to do it');
      };
      // The first time it changes is between the scripts in the HTML and the program.
      const allow = () => (IDBFactory.prototype.open = open);
      document.addEventListener('readystatechange', allow, { once: true });
    })
  );
  assert.deepEqual(byHtml, byProgram);
});

test('a browser that allows no workers grades in the page', async () => {
  const { page, asked } = await open((page) =>
    page.addInitScript(() => {
      window.Worker = class {
        constructor() {
          throw new Error('Workers are not allowed');
        }
      } as unknown as typeof Worker;
    })
  );
  await page.click('.ProseMirror p');
  await page.keyboard.type('The bridge was built by friends.');
  await page.waitForSelector('.ProseMirror [data-issue]:text("was built")');
  assert.ok(!asked.some((name) => name.includes('worker')), asked.join(', '));
  assert.ok(asked.some((name) => graders.includes(name)));
});

test('a worker grades, and the page never loads the grader', async () => {
  const { page, asked } = await open();
  await page.click('.ProseMirror p');
  await page.keyboard.type('The bridge was built by friends.');
  await page.waitForSelector('.ProseMirror [data-issue]:text("was built")');
  const loaded = asked.filter((name) => graders.includes(name));
  assert.equal(loaded.length, 1, loaded.join(', '));
  assert.match(loaded[0]!, /^grading\.web\.serve\.worker-/);
});

test('the toolbar says how large the text is when it gets less room', async () => {
  const { page } = await open((page) =>
    page.setViewportSize({ width: 1100, height: 800 })
  );
  await page.click('.ProseMirror p');
  await page.keyboard.type('Rivers');
  await page.keyboard.press('ControlOrMeta+a');
  await page.getByRole('combobox', { name: 'Text style' }).click();
  await page.getByRole('option', { name: 'Heading 1' }).click();
  await page.waitForSelector('.ProseMirror h1:text("Rivers")');
  /** What the field says beside the size that the title has, in points. */
  const sizes = () =>
    page.evaluate(() => {
      const field =
        document.querySelector<HTMLInputElement>('.size-picker input')!;
      const title = document.querySelector('.ProseMirror h1')!;
      const px = parseFloat(getComputedStyle(title).fontSize);
      return { said: Number(field.value), real: Math.round((px * 72) / 96) };
    });
  const before = await sizes();
  assert.equal(before.said, before.real);
  // Nothing in the program knows of this, like a column that comes beside the page.
  await page.addStyleTag({ content: '.editor-area { max-width: 640px }' });
  await page.waitForFunction(
    (was) =>
      document.querySelector<HTMLInputElement>('.size-picker input')!.value !==
      String(was),
    before.said
  );
  const after = await sizes();
  assert.ok(
    after.real < before.real,
    `${after.real} and ${before.real} points`
  );
  assert.equal(after.said, after.real);
  await page.close();
});
