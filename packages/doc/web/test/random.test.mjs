// Compares our view with the original's on random documents, decorations, edits and selections: what they draw, and where
// everything is in the window.
import { describe, test } from 'node:test';
import { seedsOr } from '../../../../tools/bloodjs/test/seeds.mts';
import { open, start } from './browsers.mjs';
import { bundle } from './build.mjs';

const names = (process.env.BROWSERS ?? 'chrome,webkit,firefox').split(',');
const checks = (process.env.CHECKS ?? 'draw,coords,edges').split(',');
/** How many documents each check has. Firefox takes much longer for each. */
const OFTEN = { chrome: 200, webkit: 200, firefox: 30 };

const script = await bundle('checks.mjs');
describe('random documents', { concurrency: true }, () => {
  for (const name of names)
    test(name, async (t) => {
      const browser = await start(name);
      for (const check of checks)
        await t.test(check, async () => {
          const page = await open(browser, script);
          const { wrong } = await page.evaluate(
            ([check, seeds]) => window.tests.run(check, seeds),
            [check, seedsOr(1, OFTEN[name])]
          );
          if (wrong) throw new Error(wrong);
        });
    });
});
