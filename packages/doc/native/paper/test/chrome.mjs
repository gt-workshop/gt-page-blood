// Shows documents in Chrome with the original's view, styles and fonts, and says where everything in them is.
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { joined, STYLES } from '../../../../../apps/native/build/styles.ts';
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
const PICTURE =
  '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="30"/>';

async function answer(route) {
  const { pathname } = new URL(route.request().url());
  if (pathname === '/')
    return route.fulfill({ contentType: 'text/html', body: PAGE });
  const sheet = SHEETS.find(([name]) => pathname === `/${name}`);
  if (sheet) return route.fulfill({ contentType: 'text/css', body: sheet[1] });
  if (pathname.startsWith('/fonts/'))
    return route.fulfill({
      contentType: 'font/woff2',
      body: await readFile(join(app, 'public', pathname)),
    });
  return route.fulfill({ contentType: 'image/svg+xml', body: PICTURE });
}

/**
 * Opens Chrome as it is on a screen with `scale` pixels to a CSS pixel. Playwright's own way to ask for a scale lays
 * pages out without it.
 */
export async function openChrome(scale = 2) {
  const { chromium } = createRequire(join(root, 'apps/desktop/package.json'))(
    'playwright-core'
  );
  const browser = await chromium.launch({
    channel: 'chrome',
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
    /** Shows the document for a seed. Gives it, as a question for ours, and where everything in it is. */
    async show(page, seed, kind = 'random') {
      // ALL puts in what isn't done yet too.
      const question = await page.evaluate(
        ([kind, seed, hasAll]) => globalThis.tests[kind](seed, hasAll),
        [kind, seed, Boolean(process.env.ALL)]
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
    close: () => browser.close(),
  };
}
