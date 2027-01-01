// The Chrome that tests start. It's the same on every computer, because each version draws, edits and measures a little
// differently: Chrome for Testing, as the playwright-core in apps/web/package.json brings it. `pnpm browsers` installs it.
//
//   CHROME=/path/to/chrome    starts another one
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(
  new URL('../../../apps/web/package.json', import.meta.url)
);
/** What starts it, and Firefox and WebKit too. */
export const playwright = require('playwright-core');

/** Where its program is. */
export const CHROME: string =
  process.env.CHROME || playwright.chromium.executablePath();
if (!existsSync(CHROME))
  throw new Error(`Run pnpm browsers, because there is no ${CHROME}`);
