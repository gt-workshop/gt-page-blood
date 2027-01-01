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

/**
 * The guide that opens after a click on a link to an installer. Both versions
 * only have one when they were built and started with the same installers.
 */
const guide = (path: string, installer: string): Look => ({
  path,
  after: `a click on the installer ${installer}`,
  act: async (page) => {
    // Nobody needs the installer itself.
    await page.route('**/download?*', (route) =>
      route.fulfill({ status: 204 })
    );
    // The download would keep Firefox and Safari from loading the original's picture.
    await page.evaluate(() =>
      addEventListener('click', (event) => event.preventDefault())
    );
    const open = page.locator('dialog[open]');
    if (!(await open.count()))
      await page.click(`a[href="/download?platform=${installer}"]`);
    await open.waitFor();
    await page.waitForFunction(() =>
      Array.from(document.images).every((image) => image.complete)
    );
  },
  isWindow: true,
});
const installers = [
  'macos',
  'windows',
  'linux-x64',
  'linux-arm64',
  'linux-x64-deb',
  'linux-arm64-deb',
].filter(
  (one) =>
    process.env[
      `GT_PAGE_${one.replaceAll('-', '_').toUpperCase()}_DOWNLOAD_URL`
    ]
);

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
    ...installers.map((one) => guide('/downloads', one)),
    // These pages offer the one for the computer that this runs on.
    ...(installers.includes('macos') && process.platform === 'darwin'
      ? [guide('/legal', 'macos'), guide('/connections', 'macos')]
      : []),
  ],
};
