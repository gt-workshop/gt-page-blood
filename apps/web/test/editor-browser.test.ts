/** What the editor loads, and when, and that everything works before the rest of it is there. */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium, type Browser, type Page } from 'playwright-core';
import { visit } from './visit.ts';

const { origin } = await visit('page');
let browser: Browser;
before(async () => {
  browser = await chromium.launch({ channel: 'chrome' });
});
after(() => browser.close());

/** Opens GT Page for somebody new. `asked` has the names of all scripts that it asks for. */
async function open(prepare?: (page: Page) => Promise<unknown>) {
  const page = await browser.newPage({ reducedMotion: 'reduce' });
  page.setDefaultTimeout(20_000);
  const asked: string[] = [];
  page.on('request', (request) => {
    const script = /([\w.-]+)-[\w-]{8}\.js$/.exec(request.url());
    if (script) asked.push(script[1]!);
  });
  page.on('pageerror', (error) => assert.fail(error));
  await prepare?.(page);
  await page.goto(origin);
  await page.waitForSelector('.ProseMirror p');
  return { page, asked };
}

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
});

test('a worker grades, and the page never loads the grader', async () => {
  const { page, asked } = await open();
  await page.click('.ProseMirror p');
  await page.keyboard.type('The bridge was built by friends.');
  await page.waitForSelector('.ProseMirror [data-issue]:text("was built")');
  assert.deepEqual(
    asked.filter((name) => /^(?:web|grad)/.test(name)),
    ['grading.web.serve.worker']
  );
});
