// The browser that plays the scenes. It is the one that the desktop app's tests use, so nothing else is installed.
import { createRequire } from 'node:module';
import { openClipboard } from './clipboard.mjs';

const { chromium } = createRequire(
  new URL('../../apps/desktop/package.json', import.meta.url)
)('playwright-core');

/**
 * A browser without a window, and its clipboard. It always paints whole tiles. Otherwise it paints only what changed,
 * and then the edge of a curve can come out a little different each time.
 */
export async function openBrowser() {
  const browser = await chromium.launch({
    headless: true,
    args: ['--disable-partial-raster'],
  });
  return { browser, clipboard: await openClipboard(browser) };
}
