// Shows documents in Chrome with the original's view, styles and fonts, and says where everything in them is.
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { root } from '../../../../lines/native/test/ours.mjs';
import { bundle } from '../../test/build.mjs';

export const app = join(root, 'apps/page');
/** The styles of the document and of what is around it, in the order in which the app loads them. */
export const SHEETS = {
  'host.css': 'src/workspace/host.css',
  'page.css': 'src/editor/page.css',
  'surfaces.css': 'src/editor/surfaces.css',
  'mdx.css': 'src/editor/mdx.css',
  'mdxDocs.css': 'src/editor/mdxDocs.css',
};
const links = Object.keys(SHEETS).map(
  (name) => `<link rel=stylesheet href="/${name}">`
);
const PAGE = `<!doctype html><meta charset=utf-8><title>Test</title>${links.join('')}<body></body>`;
const PICTURE =
  '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="30"/>';

async function answer(route) {
  const { pathname } = new URL(route.request().url());
  if (pathname === '/')
    return route.fulfill({ contentType: 'text/html', body: PAGE });
  const sheet = SHEETS[pathname.slice(1)];
  if (sheet)
    return route.fulfill({
      contentType: 'text/css',
      body: await readFile(join(app, sheet)),
    });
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
    close: () => browser.close(),
  };
}
