// Shows documents in Chrome with the original's view, styles and fonts, and says where everything in them is.
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { joined, STYLES } from '../../../../../apps/native/build/styles.ts';
import {
  CHROME,
  playwright,
} from '../../../../../tools/bloodjs/test/chrome.mts';
import { root } from '../../../../lines/native/test/ours.mjs';
import { bundle } from '../../test/build.mjs';

export const app = join(root, 'apps/page');
/** The stylesheets as the app for computers has them, by their names and in their order. */
export const SHEETS = Object.entries(STYLES).map(([name, paths]) => [
  name,
  joined(paths),
]);
const links = SHEETS.map(([name]) => `<link rel=stylesheet href="/${name}">`);
const PAGE = `<!doctype html><meta charset=utf-8><title>Test</title>${links.join('')}<body></body>`;
const picture = (width, height) => ({
  contentType: 'image/svg+xml',
  body: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"/>`,
});
/** A picture from Google is as large as its address says. Another one isn't there, and the rest have no answer. */
function photo(route, pathname) {
  const size = /^\/(\d+)x(\d+)$/.exec(pathname);
  if (size) return route.fulfill(picture(size[1], size[2]));
  if (pathname === '/gone') return route.fulfill({ status: 404 });
}

async function answer(route) {
  const { hostname, pathname } = new URL(route.request().url());
  if (hostname.endsWith('.googleusercontent.com'))
    return photo(route, pathname);
  if (pathname === '/')
    return route.fulfill({ contentType: 'text/html', body: PAGE });
  const sheet = SHEETS.find(([name]) => pathname === `/${name}`);
  if (sheet) return route.fulfill({ contentType: 'text/css', body: sheet[1] });
  if (pathname.startsWith('/fonts/'))
    return route.fulfill({
      contentType: 'font/woff2',
      body: await readFile(join(app, 'public', pathname)),
    });
  return route.fulfill(picture(40, 30));
}

/**
 * Opens Chrome as it is on a screen with `scale` pixels to a CSS pixel. Playwright's own way to ask for a scale lays
 * pages out without it.
 */
export async function openChrome(scale = 2) {
  const browser = await playwright.chromium.launch({
    executablePath: CHROME,
    args: [
      `--force-device-scale-factor=${scale}`,
      '--window-size=1400,1000',
      '--hide-scrollbars',
    ],
  });
  const context = await browser.newContext({ viewport: null });
  await context.route('**/*', answer);
  let devtools;
  const script = await bundle('../../paper/test/page/drawn.mjs');
  return {
    browser,
    /** A page that has all fonts, with the functions of page/drawn.mjs as `tests`. */
    async open() {
      const page = await context.newPage();
      page.on('pageerror', (error) => console.error(error));
      await page.goto('http://paper.test/');
      await page.addScriptTag({ content: script });
      await page.evaluate(() => globalThis.tests.ready());
      return page;
    },
    /**
     * Shows the document for a seed, which a function makes here or one with this name in the page. Gives it, as a question
     * for ours, and where everything in it is.
     */
    async show(page, seed, kind = 'random') {
      const question =
        typeof kind === 'function'
          ? kind(seed)
          : await page.evaluate(
              ([kind, seed]) => globalThis.tests[kind](seed),
              [kind, seed]
            );
      return [question, await this.place(page, question)];
    },
    async place(page, question) {
      const { width, height } = question;
      devtools ??= await context.newCDPSession(page);
      // The scale stays that of the screen.
      const size = { width, height, deviceScaleFactor: 0, mobile: false };
      await devtools.send('Emulation.setDeviceMetricsOverride', size);
      return page.evaluate((all) => globalThis.tests.show(all), question);
    },
    /** What can be seen of the page now, as a PNG. */
    async picture() {
      const { data } = await devtools.send('Page.captureScreenshot');
      return Buffer.from(data, 'base64');
    },
    close: () => browser.close(),
  };
}
