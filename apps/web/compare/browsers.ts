/** The browsers that pages are compared in, which `pnpm browsers` installs. */
import {
  chromium,
  firefox,
  webkit,
  type Browser,
  type BrowserContext,
} from 'playwright-core';
import { CHROME } from '../../../tools/bloodjs/test/chrome.mts';

export const browsers = {
  chrome: () => chromium.launch({ executablePath: CHROME }),
  firefox: () => firefox.launch(),
  webkit: () => webkit.launch(),
} satisfies Record<string, () => Promise<Browser>>;

export const isBrowser = (name: string): name is keyof typeof browsers =>
  Object.hasOwn(browsers, name);

/**
 * Keeps what pages copy away from the clipboard of whoever runs this. Without a
 * window, Chrome has a clipboard of its own. In the others, each page gets one.
 */
export async function ownClipboard(context: BrowserContext) {
  if (context.browser()?.browserType() === chromium)
    return context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await context.addInitScript(() => {
    let held = '';
    const clipboard = {
      async write([item]: ClipboardItem[]) {
        const text = await item!.getType('text/plain');
        held = await text.text();
      },
      async writeText(text: string) {
        held = text;
      },
      readText: async () => held,
    };
    Object.defineProperty(navigator, 'clipboard', { value: clipboard });
  });
}
