/** How gt.page is compared with the original. */
import type { Look, Looks } from '../compare/looks.ts';
import { answers } from './answers.ts';

const scrolled = (path: string, top: number): Look => ({
  path,
  after: `scrolled to ${top}`,
  act: async (page) => {
    await page.evaluate((top) => scrollTo(0, top), top);
  },
  isWindow: true,
});

export const looks: Looks = {
  original: 'http://localhost:9464',
  theme: 'gt-page-theme',
  answers,
  pages: [
    { path: '/legal' },
    { path: '/legal/terms' },
    { path: '/legal/privacy' },
    { path: '/connections' },
    { path: '/downloads' },
    { path: '/nope' },
    { path: '/legal/privacy#desktop', isWindow: true },
    { path: '/legal/terms#contact', isWindow: true },
    scrolled('/legal/terms', 900),
    scrolled('/legal/privacy', 2600),
    scrolled('/legal/privacy', 100_000),
    {
      path: '/legal/terms',
      after: 'the pointer on a link',
      act: (page) => page.hover('.legal-toc a:nth-child(3)'),
      widths: [1280],
      isWindow: true,
    },
    {
      path: '/legal',
      after: 'the pointer on a policy',
      act: (page) => page.hover('.legal-ledger-row'),
      isWindow: true,
    },
    {
      path: '/legal',
      after: 'the keyboard on the link to the app',
      act: async (page) => {
        await page.keyboard.press('Tab');
        await page.keyboard.press('Tab');
      },
      isWindow: true,
    },
  ],
};
