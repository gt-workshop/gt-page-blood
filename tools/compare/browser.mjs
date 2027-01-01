// The browser that plays the scenes. It is the one that the desktop app's tests use, so nothing else is installed.
import { createRequire } from 'node:module';
import { COMPANION } from './app/computer.mjs';
import { openClipboard } from './clipboard.mjs';

const { chromium } = createRequire(
  new URL('../../apps/desktop/package.json', import.meta.url)
)('playwright-core');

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
      `--host-resolver-rules=${rules.join(', ')}`,
    ],
  });
  return { browser, clipboard: await openClipboard(browser) };
}
