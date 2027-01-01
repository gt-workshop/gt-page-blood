// Compares our view with the original's on random documents, decorations, edits and selections: what they draw, and where
// everything is in the window. Of long documents, ours leaves out what is far away, and nobody may see that.
import { describe, test } from 'node:test';
import { open, start } from './browsers.mjs';
import { bundle } from './build.mjs';

/** A new seed for every run, unless SEED says which. TIMES runs everything more often. */
const seed = Number(process.env.SEED ?? Math.floor(Math.random() * 2 ** 32));
const times = Number(process.env.TIMES ?? 1);
const names = (process.env.BROWSERS ?? 'chrome,webkit,firefox').split(',');
const checks = (process.env.CHECKS ?? 'draw,coords,edges,far').split(',');
/** How many documents each check has. Firefox takes much longer for each, and everybody does for long ones. */
const OFTEN = { chrome: 200, webkit: 200, firefox: 30 };
const LONG = { chrome: 20, webkit: 20, firefox: 10 };
/** A window so low that most of a long document is far away. */
const LOW = { width: 700, height: 150 };
console.log(`SEED=${seed}`);

const script = await bundle('checks.mjs');
describe('random documents', { concurrency: true }, () => {
  for (const name of names)
    test(name, async (t) => {
      const browser = await start(name);
      for (const check of checks)
        await t.test(check, async () => {
          const page = await open(browser, script);
          const isLong = check === 'far';
          if (isLong) await page.setViewportSize(LOW);
          const many = (isLong ? LONG : OFTEN)[name] * times;
          const often = process.env.SEED ? 1 : many;
          const { wrong } = await page.evaluate(
            ([check, seed, often]) => window.tests.run(check, seed, often),
            [check, seed, often]
          );
          if (wrong) throw new Error(wrong);
        });
    });
});
