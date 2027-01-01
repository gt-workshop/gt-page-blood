// Lets a person type, press keys and use the mouse in our view and in the original's, at random, and compares them after
// each step: the document, what is selected, and the page.
import { describe, test } from 'node:test';
import { Chance } from '../../test/random.mjs';
import { open, start } from './browsers.mjs';
import { bundle } from './build.mjs';
import { Both, randomDeed } from './person.mjs';

/** A new seed for every run, unless SEED says which. TIMES runs everything more often. */
const seed = Number(process.env.SEED ?? Math.floor(Math.random() * 2 ** 32));
const times = Number(process.env.TIMES ?? 1);
const names = (process.env.BROWSERS ?? 'chrome').split(',');
const DEEDS = (process.env.DEEDS ?? 'type,type,key,key,key,click,drag').split(',');
/** How many documents there are, how many at a time, and how much is done to each. */
const [DOCUMENTS, AT_ONCE, STEPS] = [process.env.SEED ? 1 : 12 * times, 4, 25];
console.log(`SEED=${seed}`);

const script = await bundle('person.mjs');
/** Edits one document. */
async function edit(browser, own) {
  const c = new Chance(own);
  const both = await Both.open(browser, open, script, { seed: own });
  try {
    for (let i = 0; i < STEPS; i++) {
      const box = await both.pages[1].evaluate(() => tests.place());
      await both.do(...randomDeed(c, box, DEEDS));
    }
  } catch (error) {
    throw new Error(`SEED=${own}\n${error.message}`);
  }
  await both.close();
}
describe('a person at random', () => {
  for (const name of names)
    test(name, async () => {
      const browser = await start(name);
      const seeds = Array.from({ length: DOCUMENTS }, (_, i) => (seed + i * 7919) >>> 0);
      const wrong = [];
      const work = async () => {
        while (seeds.length) await edit(browser, seeds.shift()).catch((error) => wrong.push(error.message));
      };
      await Promise.all(Array.from({ length: AT_ONCE }, work));
      if (wrong.length) throw new Error(`${wrong.length} of ${DOCUMENTS} documents:\n${wrong.join('\n\n')}`);
    });
});
