/** How the docs are compared with the original. */
import type { Look, Looks } from '../compare/looks.ts';
import { answers } from './answers.ts';
import { walks } from './walks.ts';

const GUIDES = [
  '/page',
  '/page/documents',
  '/page/google-docs',
  '/page/writing',
  '/grader',
  '/grader/checks',
  '/grader/api',
];
const SEARCH = '[aria-label="Search docs"]';
const MENU = '[aria-label="Open navigation"]';

/** What is in the window after something happened there. */
const scene = (
  after: string,
  act: Look['act'],
  widths = [1280],
  path = '/page/writing'
): Look => ({ path, after, act, widths, isWindow: true });

const pointer = (selector: string, path?: string, width = 1280): Look =>
  scene(
    `the pointer on ${selector}`,
    (page) => page.hover(selector),
    [width],
    path
  );
const keyboard = (presses: number): Look =>
  scene(`Tab ${presses} times`, async (page) => {
    for (let i = 0; i < presses; i++) await page.keyboard.press('Tab');
  });
const scrolled = (top: number): Look =>
  scene(`scrolled to ${top}`, async (page) => {
    await page.evaluate((top) => scrollTo(0, top), top);
    await page.waitForTimeout(100);
  });

/** The search after someone typed something, whether or not it was open. */
const search = (text: string, widths: number[]): Look =>
  scene(
    text ? `searching for ${text}` : 'a click on the search',
    async (page) => {
      const field = page.locator('[role="combobox"]');
      if (!(await field.count())) await page.click(SEARCH);
      await field.fill(text);
    },
    widths
  );
/** The example after someone wrote something else there. */
const example = (after: string, text: string, widths: number[]): Look => ({
  path: '/page/writing',
  after: `an example with ${after}`,
  act: async (page) => {
    await page.fill('.paper textarea', text);
    // gt-grader comes when someone begins to write.
    await page.waitForFunction(
      (start) =>
        document.querySelector('.stats b')!.textContent.startsWith(start),
      `${text.match(/\w+/g)?.length ?? 0} word`
    );
  },
  widths,
  isWindow: true,
});

const scenes: Look[] = [
  ...['/page/writing#reading-grade', '/grader/api#no-such-place'].map(
    (path): Look => ({ path, isWindow: true })
  ),
  ...[300, 2000, 100_000].map(scrolled),
  ...[1, 2, 3, 4, 7, 12].map(keyboard),

  // What opens.
  scene('a click on the product', (page) => page.click('aside .trigger')),
  ...[480, 1280].map((width) =>
    scene('a click on the uses', (page) => page.click('.actions .trigger'), [
      width,
    ])
  ),
  ...[360, 900].map((width) =>
    scene(
      'a click on the contents',
      (page) => page.click('.mobile-toc summary'),
      [width]
    )
  ),
  ...[360, 700].map((width) =>
    scene('a click on the menu', (page) => page.click(MENU), [width])
  ),
  scene(
    'a click on the product in the menu',
    async (page) => {
      await page.click(MENU);
      await page.click('dialog .trigger');
    },
    [480]
  ),
  search('', [360, 700, 1280]),
  search('draft', [360, 700, 1280]),
  search('zzz', [360, 1280]),

  // What changes.
  scene('copying the page', (page) => page.click('.split > .copy')),
  scene('copying code', (page) => page.click('.code .copy'), [1280], '/page'),
  example(
    'mistakes',
    'It was really written in order to utilize it .',
    [360, 1280]
  ),
  example('nothing wrong', 'We ship today.', [1280]),
  example('no text', '', [1280]),

  // What the pointer is on.
  ...[
    '.brand',
    '.github',
    SEARCH,
    '.controls .theme',
    '.switcher .trigger',
    '.tree a:not([aria-current])',
    '.sidebar footer a',
    '.toc a:nth-of-type(3)',
    '.split > .copy',
    '.split .trigger',
    '.prose h2 a',
    '.prose p a',
    '.related a',
    '.article-footer a',
  ].map((selector) => pointer(selector)),
  pointer('.code .copy', '/page'),
  pointer('.missing a', '/nope'),
  pointer('.mobile-toc summary', undefined, 480),
];

export const looks: Looks = {
  original: 'http://localhost:3013',
  theme: 'gt-docs-theme',
  answers,
  walks,
  pages: [...[...GUIDES, '/nope'].map((path): Look => ({ path })), ...scenes],
};
