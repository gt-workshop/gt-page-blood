// The Chrome that tests start. It's the same on every computer, because each version draws, edits and measures a little
// differently: Chrome for Testing, as the playwright-core in apps/web/package.json brings it. `pnpm browsers` installs it.
//
//   CHROME=beta               starts the next one, which people get in a few weeks. `pnpm browsers chrome-beta` installs
//                             it, and GitHub plays all tests in it every night: see random.yml
//   CHROME=/path/to/chrome    starts any other
//
// node tools/bloodjs/test/chrome.mts says which version it is.
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(
  new URL('../../../apps/web/package.json', import.meta.url)
);
/** What starts it, and Firefox and WebKit too. */
export const playwright = require('playwright-core');

const { CHROME: wanted } = process.env;
const BETA =
  process.platform === 'darwin'
    ? '/Applications/Google Chrome Beta.app/Contents/MacOS/Google Chrome Beta'
    : '/opt/google/chrome-beta/chrome';
/** Where its program is. */
export const CHROME: string =
  wanted === 'beta' ? BETA : wanted || playwright.chromium.executablePath();
if (!existsSync(CHROME)) {
  const command = `pnpm browsers${wanted === 'beta' ? ' chrome-beta' : ''}`;
  throw new Error(`Run ${command}, because there is no ${CHROME}`);
}
if (import.meta.main)
  console.log(execFileSync(CHROME, ['--version'], { encoding: 'utf8' }).trim());
