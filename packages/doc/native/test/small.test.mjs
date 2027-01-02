// Presses one key in each of many small documents, in Chrome and with our rules. Hundreds of them take as long as a few of the
// sessions in `keys.test.mjs`, so they find what is wrong with typing and deleting much sooner.
import { test } from 'node:test';
import { keyOf, press } from '../../../typing/test/keys.mjs';
import { isMac } from '../../../typing/test/systems.mjs';
import { isNew } from '../../../../tools/bloodjs/test/seeds.mts';
import { Chance } from '../../test/random.mjs';
import { start } from '../../web/test/browsers.mjs';
import { bundle } from './build.mjs';
import { isOdd } from './odd.mjs';
import { emptyPage, playAgain, sessionsOf } from './sessions.mjs';
import { smallDocument } from './small.mjs';

const MAC_KEYS =
  'Alt+Backspace,Alt+Delete,Meta+Backspace,Control+d,Control+h,Control+k';
const KEYS = (
  process.env.KEYS ??
  `a, ,Backspace,Delete,${isMac ? MAC_KEYS : 'Control+Backspace,Control+Delete'}`
).split(',');

/** What there was before the key and after it, in a page that others have used before. */
async function record({ page, devtools }, own, hasObjects) {
  const c = new Chance(own);
  for (;;) {
    const key = c.pick(KEYS);
    await page.evaluate(
      ({ doc, selection, decorated }) => {
        document.body.replaceChildren();
        globalThis.tests.show(doc, selection, decorated);
      },
      smallDocument(c, hasObjects)
    );
    const before = await page.evaluate(() => globalThis.tests.look());
    if (isOdd(key, before)) continue;
    before.key = keyOf(key);
    await press(page, devtools, before.key);
    return [before, await page.evaluate(() => globalThis.tests.look())];
  }
}

for (const [what, often] of [
  ['text', 600],
  ['pictures and components', 300],
])
  test(`a key beside ${what}`, { timeout: 600_000 }, async () => {
    const [script, browser] = await Promise.all([
      bundle('person.mjs'),
      start('chrome'),
    ]);
    const free = [];
    const sessions = await sessionsOf(async (own) => {
      const tab = free.pop() ?? (await emptyPage(browser, script, own, 500));
      const steps = await record(tab, own, what !== 'text');
      free.push(tab);
      return steps;
    }, often);
    // About one of 500 that nobody has tried yet still finds something rare.
    playAgain(sessions, isNew ? sessions.length / 100 : 0);
  });
