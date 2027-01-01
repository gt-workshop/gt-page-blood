/** Does the same in all browsers that are here. */
import { existsSync } from 'node:fs';
import { after, before } from 'node:test';
import {
  chromium,
  firefox,
  webkit,
  type Browser,
  type Page,
} from 'playwright-core';
import { CHROME } from '../../../tools/bloodjs/test/chrome.mts';

const engines = [
  () => chromium.launch({ executablePath: CHROME }),
  // `pnpm browsers` installs these two as well, but most tests don't need them.
  ...[firefox, webkit]
    .filter((one) => existsSync(one.executablePath()))
    .map((one) => () => one.launch()),
];
const browsers: Browser[] = [];
before(async () => {
  browsers.push(...(await Promise.all(engines.map((launch) => launch()))));
});
after(() => Promise.all(browsers.map((one) => one.close())));

/** Does it in all of them at once. Each page that `open` gives knows nothing of the others. */
export async function everywhere(
  act: (
    open: () => Promise<Page>,
    name: string,
    browser: Browser
  ) => Promise<void>
) {
  await Promise.all(
    browsers.map((one) =>
      act(() => one.newPage(), one.browserType().name(), one)
    )
  );
}
