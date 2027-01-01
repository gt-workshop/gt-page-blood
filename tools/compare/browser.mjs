// The browser that plays the scenes. It is the one of the website's tests, so nothing else is installed.
import { createRequire } from 'node:module';
import { COMPANION } from './app/computer.mjs';
import { openClipboard } from './clipboard.mjs';

const require = createRequire(
  new URL('../../apps/web/package.json', import.meta.url)
);
const { chromium } = require('playwright-core');
/** Each version of Playwright has a browser of its own. */
export const browserVersion = require('playwright-core/package.json').version;

/**
 * A browser without a window, and its clipboard. It reaches nothing but `hosts`, even if a page asks in a way that
 * ./outside.mjs doesn't see, and never an app that runs on this computer. It always paints whole tiles. Otherwise it
 * paints only what changed, and then the edge of a curve can come out a little different each time.
 */
export async function openBrowser(hosts = ['localhost', '127.0.0.1']) {
  const rules = [
    `MAP ${new URL(COMPANION).host} ~NOTFOUND`,
    ...hosts.map((host) => `MAP ${host} ${host}`),
    'MAP * ~NOTFOUND',
  ];
  const browser = await chromium.launch({
    headless: true,
    args: [
      '--disable-partial-raster',
      // What a screen reader gets. Otherwise the tree lacks what the browser has left out because it is out of sight.
      '--force-renderer-accessibility',
      `--host-resolver-rules=${rules.join(', ')}`,
    ],
  });
  return { browser, clipboard: await openClipboard(browser) };
}
