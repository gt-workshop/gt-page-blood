/** What someone does in the docs, to compare with the original. */
import type { Page } from 'playwright-core';
import type { Walk } from '../compare/walks.ts';

type Step = Walk['steps'][number];
const click = (selector: string): Step => [
  `a click on ${selector}`,
  // A busy computer needs a while for it in some browsers.
  (page) => page.click(selector, { timeout: 20_000 }),
];
/** Safari doesn't focus a button that someone clicks, and then keys scroll the page. */
const focus = (selector: string): Step => [
  `the focus on ${selector}`,
  (page) => page.focus(selector),
];
const press = (...keys: string[]): Step => [
  `the keys ${keys.join(' ')}`,
  async (page) => {
    for (const key of keys) await page.keyboard.press(key);
  },
];
const type = (text: string): Step => [
  `typing ${text}`,
  (page) => page.keyboard.type(text),
];
const scroll = (top: number): Step => [
  `scrolling to ${top}`,
  async (page) => {
    await page.evaluate((top) => scrollTo(0, top), top);
    // The original remembers where a page was a little later.
    await page.waitForTimeout(200);
  },
];
const go = (words: string, go: (page: Page) => Promise<unknown>): Step => [
  words,
  go,
];
const back = go('going back', (page) => page.goBack());
const forward = go('going forward', (page) => page.goForward());
const reload = go('loading again', async (page) => {
  await page.reload({ waitUntil: 'networkidle' });
});
/** What the clipboard holds, in the title, where the comparison sees it. */
const paste = go('a look at the clipboard', (page) =>
  page.evaluate(async () => {
    document.title = await navigator.clipboard.readText();
  })
);

const SIDE = 'aside .trigger';
const USES = '.actions .trigger';
const MENU = '[aria-label="Open navigation"]';
const SEARCH = '[aria-label="Search docs"]';
const outside = go('a press beside the window', (page) =>
  page.mouse.click(470, 790)
);

export const walks: Walk[] = [
  {
    name: 'The list with both products',
    path: '/page/writing',
    width: 1280,
    steps: [
      click(SIDE),
      click(SIDE),
      click(SIDE),
      click('h1'),
      click(SIDE),
      focus(SIDE),
      press('Escape'),
      press('ArrowDown'),
      press('ArrowDown'),
      press('ArrowDown'),
      press('End'),
      press('Home'),
      press('ArrowUp'),
      press('Tab'),
      press('Shift+Tab'),
      press('ArrowUp'),
      press('Escape'),
      press('End'),
      press('Enter'),
      back,
      forward,
    ],
  },
  {
    name: 'The list of uses',
    path: '/page',
    width: 1280,
    steps: [
      click(USES),
      focus(USES),
      press('ArrowUp'),
      press('ArrowUp'),
      press('Home'),
      press('Enter'),
      paste,
      click('.split > .copy'),
      paste,
      click('.code .copy'),
      paste,
    ],
  },
  {
    name: 'The guides of the sidebar',
    path: '/page',
    width: 1280,
    steps: [
      scroll(700),
      click('.tree a:text("Managing drafts")'),
      scroll(1200),
      click('.toc a:nth-of-type(3)'),
      click('.toc a:nth-of-type(1)'),
      back,
      back,
      back,
      forward,
      forward,
      forward,
      click('.tree a:text("Managing drafts")'),
      click('.brand'),
      scroll(400),
      click('.brand'),
      press('Tab', 'Tab', 'Tab', 'Enter'),
      scroll(100_000),
      reload,
      back,
      back,
    ],
  },
  {
    name: 'The guides in a text',
    path: '/page/writing',
    width: 900,
    steps: [
      scroll(100_000),
      click('.related a:nth-of-type(2)'),
      scroll(100_000),
      click('.related a:nth-of-type(1)'),
      back,
      scroll(300),
      click('.prose a[href^="/page"]'),
      back,
      back,
      click('.mobile-toc summary'),
      click('.mobile-toc a:nth-of-type(4)'),
      scroll(0),
      click('.prose h2 a'),
      back,
      back,
    ],
  },
  {
    name: 'The sidebar on a phone',
    path: '/page/documents',
    width: 480,
    steps: [
      click(MENU),
      press('Escape'),
      click(MENU),
      click('dialog .close'),
      click(MENU),
      outside,
      scroll(500),
      click(MENU),
      click('dialog .tree a:nth-of-type(2)'),
      click(MENU),
      click('dialog .trigger'),
      press('Escape'),
      press('ArrowDown', 'ArrowDown'),
      press('Enter'),
      back,
      click(MENU),
      press('Meta+k'),
      press('Escape'),
      click('.controls .trigger'),
      click('.controls .panel a:nth-of-type(2)'),
    ],
  },
  {
    name: 'The search',
    path: '/page/writing',
    width: 1280,
    steps: [
      click(SEARCH),
      type('draft'),
      press('ArrowDown'),
      press('ArrowDown'),
      press('ArrowUp', 'ArrowUp', 'ArrowUp'),
      press('Escape'),
      press('Control+k'),
      type('restore a version'),
      press('Enter'),
      scroll(100),
      press('Meta+k'),
      type('restore a version'),
      press('Enter'),
      press('Meta+k'),
      press('Meta+k'),
      press('Meta+k'),
      type('zzz'),
      press('Enter'),
      press('ArrowDown'),
      click('dialog .close'),
      click(SEARCH),
      type('how do i'),
      click('.results a:nth-of-type(2)'),
      back,
      click('.sidebar .trigger'),
      click('.sidebar .panel a:nth-of-type(2)'),
      click(SEARCH),
      type('API reference'),
      press('Enter'),
      click(SEARCH),
      outside,
    ],
  },
  {
    name: 'The theme and the example',
    path: '/page/writing',
    width: 1280,
    steps: [
      click('.controls .theme'),
      click('.controls .theme'),
      click('.controls .theme'),
      reload,
      click('.paper textarea'),
      press('ControlOrMeta+a'),
      type('It was really written by Sam in order to utilize a rewrite.'),
      click('.example-bar button'),
      press('Tab', 'Backspace'),
      click('.example-bar button'),
    ],
  },
];
