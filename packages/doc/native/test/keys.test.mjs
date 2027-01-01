// Presses keys at random in the original's view, in Chrome, and plays the same once more with our rules, which are told
// where Chrome has the text. Everything has to be the same after every key: the document, the selection and the marks.
import { test } from 'node:test';
import { keyHere, keyOf, press } from '../../../typing/test/keys.mjs';
import { Chance } from '../../test/random.mjs';
import { start } from '../../web/test/browsers.mjs';
import { bundle } from './build.mjs';
import { randomKey } from './keys.mjs';
import { isOdd } from './odd.mjs';
import { open, playAgain, sessionsOf } from './sessions.mjs';

/** The only keys to press, if KEYS says so. */
const only = process.env.KEYS?.split(',');
const STEPS = 30;

/**
 * What somebody did to a document, and what Chrome had before each step. Where a key would do something odd, a program
 * selects something else instead.
 */
async function record(browser, script, own, hasTables) {
  const c = new Chance(own);
  const { page, devtools } = await open(browser, script, own, c, hasTables);
  const steps = [];
  for (let i = 0; i < STEPS; i++) {
    const step = await page.evaluate(() => globalThis.tests.look());
    steps.push(step);
    const key = only ? c.pick(only) : randomKey(c);
    const here = only ? key : keyHere(key);
    if (c.is(0.15) || isOdd(key, step) || isOdd(here, step))
      step.set = await page.evaluate(
        (own) => globalThis.tests.select(own),
        c.below(2 ** 32)
      );
    else {
      step.key = keyOf(here);
      await press(page, devtools, step.key);
    }
  }
  steps.push(await page.evaluate(() => globalThis.tests.look()));
  await page.close();
  return steps;
}

for (const where of ['', ' in tables'])
  test(`keys at random${where}`, { timeout: 600_000 }, async () => {
    const [script, browser] = await Promise.all([
      bundle('person.mjs'),
      start('chrome'),
    ]);
    playAgain(
      await sessionsOf((own) => record(browser, script, own, Boolean(where)))
    );
  });
