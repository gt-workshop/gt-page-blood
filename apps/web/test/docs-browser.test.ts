/**
 * What the docs load, and when. The original loads everything at first, so the
 * comparison with it says nothing about this.
 */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium, type Browser, type Page } from 'playwright-core';
import { CHROME } from '../../../tools/bloodjs/test/chrome.mts';
import { quiet, visit } from './visit.ts';

const SEARCH = '[aria-label="Search docs"]';
const DRAFTS = '.tree a:text("Managing drafts")';
const GOOGLE = '.tree a:text("Google Docs")';

const { origin } = await visit('docs');
let browser: Browser;
before(async () => {
  browser = await chromium.launch({ executablePath: CHROME });
});
after(() => browser.close());

/** Opens a guide. `asked` has the names of all files that it asks for. */
async function open(path: string) {
  const page = await browser.newPage({ reducedMotion: 'reduce' });
  page.setDefaultTimeout(10_000);
  const asked: string[] = [];
  page.on('request', (request) => {
    const { pathname } = new URL(request.url());
    asked.push(pathname.replace(/^\/assets\/([\w-]+?)-[\w-]{8}\./, '$1.'));
  });
  await page.goto(origin + path);
  await quiet(page);
  await page.evaluate(() => Object.assign(window, { isSame: true }));
  return { page, asked };
}
const heading = (page: Page, name: string) =>
  page.getByRole('heading', { level: 1, name, exact: true }).waitFor();
/** Whether the page was never loaded again. */
const isSame = (page: Page) => page.evaluate(() => 'isSame' in window);
/** Waits for a request, which may already be over. */
async function until(asked: string[], name: string) {
  for (let i = 0; i < 100 && !asked.includes(name); i++)
    await new Promise((done) => setTimeout(done, 20));
  assert.ok(asked.includes(name), `${name} isn't among ${asked.join(', ')}`);
}

test('a guide loads its fonts and the logo, and the rest when someone is about to use it', async () => {
  const { page, asked } = await open('/page/writing');
  // The date is in italics, and keys are as wide as each other. The logo is the icon of the tab too.
  const names = asked.map((one) =>
    one.replace(/^\/fonts\/(\w+)-latin.*/, '$1')
  );
  assert.deepEqual(Array.from(new Set(names)).sort(), [
    '/page/writing',
    'KatagamiMono',
    'KatagamiText',
    'KatagamiText_Italic',
    'gt-logo.svg',
  ]);

  asked.length = 0;
  await page.hover(SEARCH);
  await until(asked, 'search.js');
  await until(asked, 'page.json');
  await page.hover(DRAFTS);
  await until(asked, '/page/documents');
  assert.ok(!asked.includes('grading.js'));
  await page.focus('.paper textarea');
  await until(asked, 'grading.js');

  // Nothing is loaded twice, apart from the icon of the tab, which Chrome asks for when it likes.
  await page.click(SEARCH);
  await page.keyboard.type('draft');
  await page.keyboard.press('Escape');
  await page.click(DRAFTS);
  await heading(page, 'Managing drafts');
  assert.ok(await isSame(page));
  const files = asked.filter((name) => name !== 'gt-logo.svg');
  assert.equal(files.length, new Set(files).size, files.join(', '));
});

/** Lets the search come late, as over a slow connection. */
const slowSearch = (page: Page) =>
  page.route(/\/assets\/(?:search|page)-/, async (route) => {
    await new Promise((done) => setTimeout(done, 400));
    await route.continue();
  });

test('what someone types while the search is loading goes into it', async () => {
  const { page } = await open('/page/writing');
  await slowSearch(page);
  await page.keyboard.press('ControlOrMeta+k');
  await page.keyboard.type('drafy');
  await page.keyboard.press('Backspace');
  await page.keyboard.type('t');
  const field = page.getByRole('combobox');
  await field.waitFor();
  await page.keyboard.type('s');
  assert.equal(await field.inputValue(), 'drafts');
  await page.keyboard.press('Enter');
  await heading(page, 'Managing drafts');

  const { page: other } = await open('/page/writing');
  await slowSearch(other);
  await other.keyboard.press('ControlOrMeta+k');
  await other.keyboard.type('drafts');
  await other.keyboard.press('Enter');
  await heading(other, 'Managing drafts');
});

test('the search stays closed for someone who has changed their mind', async () => {
  const { page } = await open('/page/writing');
  await slowSearch(page);
  await page.click(SEARCH);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(700);
  assert.equal(await page.locator('dialog').count(), 0);

  const { page: other } = await open('/page/writing');
  await slowSearch(other);
  await other.click(SEARCH);
  await other.click(DRAFTS);
  await heading(other, 'Managing drafts');
  await other.waitForTimeout(700);
  assert.equal(await other.locator('dialog').count(), 0);
});

test('after a change to the website, a link loads the whole page', async () => {
  const { page } = await open('/page');
  await page.route('**/page/documents', async (route) => {
    const answer = await route.fetch();
    const body = (await answer.text()).replace('<style>', '<style>a{}');
    await route.fulfill({ response: answer, body });
  });
  await page.click(DRAFTS);
  await page.waitForURL('**/page/documents');
  await heading(page, 'Managing drafts');
  assert.ok(!(await isSame(page)));
});

test('a guide that can’t be loaded for a moment opens like any other page', async () => {
  const { page } = await open('/page');
  await page.route('**/page/documents', (route) =>
    route.request().isNavigationRequest() ? route.continue() : route.abort()
  );
  await page.click(DRAFTS);
  await page.waitForURL('**/page/documents');
  await heading(page, 'Managing drafts');
});

test('a search that is gone after a change to the website loads the page again', async () => {
  const { page } = await open('/page');
  await page.route('**/search-*.js', (route) => route.fulfill({ status: 404 }));
  const loaded = page.waitForEvent('load');
  await page.click(SEARCH);
  await loaded;
  await page.unroute('**/search-*.js');
  await page.click(SEARCH);
  await page.locator('[role="combobox"]').waitFor();
});

test('whoever changes their mind gets the guide that they chose last', async () => {
  const { page } = await open('/page');
  const waiting: (() => void)[] = [];
  await page.route('**/page/documents', async (route) => {
    await new Promise<void>((go) => waiting.push(go));
    await route.continue();
  });
  await page.click(DRAFTS);
  await page.click(GOOGLE);
  await heading(page, 'Editing Google Docs');
  for (const go of waiting) go();
  await quiet(page);
  await heading(page, 'Editing Google Docs');
  assert.equal(page.url(), `${origin}/page/google-docs`);
  await page.goBack();
  await heading(page, 'GT Page Quickstart');
  assert.ok(await isSame(page));
});

test('the links to assistants name the address at which the docs are', async () => {
  const { page } = await open('/page');
  const named = () =>
    page.locator('.actions a[href*="?q="]').evaluateAll((all) =>
      all.map((one) =>
        decodeURIComponent((one as HTMLAnchorElement).href)
          .split(': ')
          .at(-1)
      )
    );
  assert.deepEqual(await named(), Array(2).fill(`${origin}/page.md`));
  await page.click(DRAFTS);
  await heading(page, 'Managing drafts');
  assert.deepEqual(await named(), Array(2).fill(`${origin}/page/documents.md`));
});
