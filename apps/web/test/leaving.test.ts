/**
 * What somebody has written is there again, however soon after the last letter
 * they go. A page waits for its next frame before it saves, and for the edit
 * before to be safe, but one that goes away gets neither.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Browser, BrowserContext, Page } from 'playwright-core';
import { everywhere } from './everywhere.ts';
import { DOCUMENT, visit } from './visit.ts';

const { origin } = await visit('page');

/** Waits until somebody can write in the document. */
async function ready(page: Page) {
  page.setDefaultTimeout(20_000);
  await page.click(`${DOCUMENT} p`);
}
async function open(context: BrowserContext) {
  const page = await context.newPage();
  await page.goto(origin);
  await ready(page);
  return page;
}
/** Runs in the page. Nothing else can happen between the letter and the end. */
type Leave = (letter: string) => void;
/** The page may be gone before it can say that it has run. */
const leave = (page: Page, how: Leave, letter: string) =>
  page.evaluate(how, letter).catch(() => {});

/** Writes and leaves with `how` in a page that `start` gives, and then says what somebody finds who comes back. */
async function found(
  browser: Browser,
  how: (page: Page) => Promise<unknown>,
  start = open
) {
  const context = await browser.newContext();
  await how(await start(context));
  const page = await open(context);
  const text = await page.textContent('.ProseMirror');
  await context.close();
  return text;
}

test('a letter is saved when somebody goes to another page right after it', () =>
  everywhere(async (_, engine, browser) => {
    const text = await found(browser, async (page) => {
      const gone = page.waitForURL('about:blank');
      const how: Leave = (letter) => {
        document.execCommand('insertText', false, letter);
        location.href = 'about:blank';
      };
      await leave(page, how, 'a');
      await gone;
    });
    assert.equal(text, 'a', engine);
  }));

test('a letter is saved when somebody closes the window right after it', () =>
  everywhere(async (_, engine, browser) => {
    /** A script may only close what a script has opened. */
    const start = async (context: BrowserContext) => {
      const first = await open(context);
      const [page] = await Promise.all([
        first.waitForEvent('popup'),
        first.evaluate(() => void window.open('/')),
      ]);
      await first.close();
      await ready(page);
      return page;
    };
    const how = async (page: Page) => {
      const gone = page.waitForEvent('close');
      const how: Leave = (letter) => {
        document.execCommand('insertText', false, letter);
        window.close();
      };
      await leave(page, how, 'a');
      await gone;
    };
    assert.equal(await found(browser, how, start), 'a', engine);
  }));

test('a letter is saved that somebody writes while the one before is being saved', () =>
  everywhere(async (_, engine, browser) => {
    const text = await found(browser, async (page) => {
      const gone = page.waitForURL('about:blank');
      // The database never says that it has the first letter.
      await page.evaluate(() =>
        Object.defineProperty(IDBTransaction.prototype, 'oncomplete', {
          set() {},
        })
      );
      await page.keyboard.type('a');
      // The page would ask whether somebody really wants to go.
      await page.waitForFunction(
        () => !dispatchEvent(new Event('beforeunload', { cancelable: true }))
      );
      const how: Leave = (letter) => {
        document.execCommand('insertText', false, letter);
        location.href = 'about:blank';
      };
      await leave(page, how, 'b');
      await gone;
    });
    assert.equal(text, 'ab', engine);
  }));

test('a letter is saved at once when nobody sees the page any more', () =>
  everywhere(async (_, engine, browser) => {
    const text = await found(browser, async (page) => {
      const how: Leave = (letter) => {
        // A phone can end the page now, without a frame, a timer or a word.
        window.requestAnimationFrame = () => 0;
        window.setTimeout = (() => 0) as unknown as typeof setTimeout;
        document.execCommand('insertText', false, letter);
        Object.defineProperty(document, 'hidden', { get: () => true });
        document.dispatchEvent(new Event('visibilitychange'));
      };
      await leave(page, how, 'a');
    });
    assert.equal(text, 'a', engine);
  }));
