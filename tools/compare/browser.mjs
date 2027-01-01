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
 * Scenes happen on a Mac, also when they are played on Linux. Playwright then sends what the keys of a Mac do in a text,
 * and the browser marks the word under a right click. Zero is the Mac in Chromium's list of systems.
 */
const MAC = [
  '--user-agent=Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',
  '--blink-settings=editingBehaviorType=0',
];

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
      // Keys and wheels scroll at once. The browser would glide there on the real clock, and nobody knows how far it has come.
      '--disable-smooth-scrolling',
      // Linux moves the edges of letters onto pixels, and how far depends on what else is in the file of a font.
      '--font-render-hinting=none',
      // What a screen reader gets. Otherwise the tree lacks what the browser has left out because it is out of sight.
      '--force-renderer-accessibility',
      `--host-resolver-rules=${rules.join(', ')}`,
      ...MAC,
    ],
  });
  return { browser, clipboard: await openClipboard(browser) };
}
