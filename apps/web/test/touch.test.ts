/** What a finger does on a phone, where a browser guesses what somebody means. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { everywhere } from './everywhere.ts';
import { visit } from './visit.ts';

const { origin } = await visit('page');

test('a tap that misses a button does nothing', () =>
  everywhere(async (_, engine, browser) => {
    const context = await browser.newContext({
      viewport: { width: 393, height: 659 },
      hasTouch: true,
      reducedMotion: 'reduce',
    });
    const page = await context.newPage();
    page.setDefaultTimeout(20_000);
    await page.goto(origin);
    await page.waitForSelector('.ProseMirror p');
    await page.tap('.library-toggle');
    const button = page.locator('.new-doc');
    await button.waitFor();
    const { x, y, height } = (await button.boundingBox())!;
    // Safari takes one that is even nearer for a tap on the button.
    await page.touchscreen.tap(x - 8, y + height / 2);
    await page.evaluate(() => new Promise(requestAnimationFrame));
    // A new document would be there in place of the library.
    assert.ok(await button.isVisible(), engine);
    await context.close();
  }));
