/**
 * What a person can do on the page that signs them in to Google for the app.
 * Our version and the original have to pass the same tests.
 */
import assert from 'node:assert/strict';
import { after, afterEach, before, test } from 'node:test';
import { chromium, type Browser, type Page } from 'playwright-core';
import { CHROME } from '../../../tools/bloodjs/test/chrome.mts';
import { stage } from '../signin/looks.ts';

const APP = 'http://127.0.0.1:9465';
let browser: Browser;
before(async () => {
  browser = await chromium.launch({ executablePath: CHROME });
});
after(() => browser.close());

/** The page of the test that runs. */
let shown: Page | undefined;
afterEach(async ({ name, passed }) => {
  if (passed || !shown) return;
  const text = await shown.locator('body').innerText();
  console.error(
    `${name}: the page shows\n${text}\nand told ${await told(shown)}`
  );
});

/** Opens the page for one of the scenes in `looks.ts`. */
async function open(isOurs: boolean, scene: string) {
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  await stage(context, isOurs);
  // The page notes what it tells the app, because nobody else sees what it sends while it closes.
  await context.addInitScript(() => {
    const send = window.fetch;
    window.fetch = (...asked) => {
      sessionStorage.told = `${sessionStorage.told ?? ''} ${String(asked[0])}`;
      return send(...asked);
    };
  });
  const page = await context.newPage();
  shown = page;
  page.setDefaultTimeout(10_000);
  await page.goto(`${APP}/google.html#${scene.repeat(64)}`);
  return page;
}
/** What the tab has told the app so far. */
const told = async (page: Page) =>
  (await page.evaluate(() => String(sessionStorage.told))).trim().split(' ');
const click = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true }).click();
const heading = (page: Page, name: string) =>
  page.getByRole('heading', { level: 1, name, exact: true }).waitFor();
const buttons = (page: Page) => page.getByRole('button').allTextContents();

for (const isOurs of [true, false]) {
  const version = isOurs ? 'ours' : 'the original';

  test(`${version}: a blocked window gets another click`, async () => {
    const page = await open(isOurs, 'c');
    await heading(page, 'Connect Google Docs');
    const signIn = page.getByRole('button', { name: 'Sign in with Google' });
    await signIn.waitFor();
    assert.deepEqual(await buttons(page), ['Cancel', 'Sign in with Google']);
    assert.ok(await signIn.evaluate((button) => button.matches(':focus')));
    assert.equal(new URL(page.url()).hash, '');
    await page.keyboard.press('Enter');
    await heading(page, 'Google Docs connected');
    assert.equal(await page.title(), 'Google Docs connected · GT Page');
    assert.deepEqual(await told(page), ['/google/claim', '/google/finish']);
  });

  test(`${version}: the button leads back to the app and closes the tab`, async () => {
    const page = await open(isOurs, 'd');
    await heading(page, 'Google Docs connected');
    assert.deepEqual(await buttons(page), ['Return to GT Page']);
    await page.evaluate(() => {
      window.close = () => (document.body.dataset.closed = 'true');
    });
    await click(page, 'Return to GT Page');
    await page.locator('body[data-closed]').waitFor();
    assert.equal((await told(page)).at(-1), '/return');
    assert.equal(page.url(), `${APP}/google.html`);
  });

  test(`${version}: cancelling tells the app once`, async () => {
    const page = await open(isOurs, 'b');
    await page.getByText('Opening Google Docs').waitFor();
    await click(page, 'Cancel');
    await heading(page, 'Sign-in cancelled');
    await page.getByText('You can close this tab safely.').waitFor();
    assert.deepEqual(await buttons(page), ['Return to GT Page']);
    await page.reload();
    await heading(page, 'Google Docs didn’t connect');
    assert.deepEqual(await told(page), ['/google/claim', '/google/finish']);
  });

  test(`${version}: closing the tab tells the app, and another visit is too late`, async () => {
    const page = await open(isOurs, 'b');
    await page.getByText('Opening Google Docs').waitFor();
    await page.reload();
    await heading(page, 'Google Docs didn’t connect');
    await page.getByText('Close this tab and try again in GT Page.').waitFor();
    assert.deepEqual(await buttons(page), []);
    assert.deepEqual(await told(page), ['/google/claim', '/google/finish']);
  });

  test(`${version}: the picture says what it shows`, async () => {
    const page = await open(isOurs, 'e');
    await heading(page, 'Sign-in cancelled');
    await page.waitForFunction(() => {
      const canvas = document.querySelector('canvas')!;
      const { width } = canvas.getBoundingClientRect();
      return canvas.width === Math.ceil(width);
    });
    const credit = page.getByText('The Rosetta Stone', { exact: true });
    await page.locator('summary').press('Enter');
    await credit.waitFor();
    await page.keyboard.press('Escape');
    await credit.waitFor({ state: 'hidden' });
    assert.ok(
      await page
        .locator('summary')
        .evaluate((summary) => summary.matches(':focus'))
    );
    await page.setViewportSize({ width: 375, height: 667 });
    assert.ok(await page.locator('canvas').isHidden());
  });

  test(`${version}: the page follows the system's theme`, async () => {
    const page = await open(isOurs, 'b');
    for (const colorScheme of ['dark', 'light'] as const) {
      await page.emulateMedia({ colorScheme });
      await page.locator(`html[data-theme=${colorScheme}]`).waitFor();
    }
  });
}
