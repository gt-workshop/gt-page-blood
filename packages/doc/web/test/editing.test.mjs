// Lets a person type, press keys and use the mouse in our view and in the original's, at random, and compares them after
// each step: the document, what is selected, and the page.
import { describe, test } from 'node:test';
import { Chance } from '../../test/random.mjs';
import { open, start } from './browsers.mjs';
import { bundle } from './build.mjs';
import { Both, randomDeed, randomPause } from './person.mjs';

/** A new seed for every run, unless SEED says which. TIMES runs everything more often. */
const seed = Number(process.env.SEED ?? Math.floor(Math.random() * 2 ** 32));
const times = Number(process.env.TIMES ?? 1);
const names = (process.env.BROWSERS ?? 'chrome').split(',');
const DEEDS = (process.env.DEEDS ?? 'type,type,key,key,key,click,click,copy,paste,drag,move,drop').split(',');
/** How many documents there are, how many at a time, and how much is done to each. */
const [DOCUMENTS, AT_ONCE, STEPS] = [process.env.SEED ? 1 : 80 * times, 4, 20];
console.log(`SEED=${seed}`);

const script = await bundle('person.mjs');
/** Edits one document at random. */
async function edit(both, own) {
  const c = new Chance(own);
  await both.show({ seed: own });
  for (let i = 0; i < STEPS; i++) await both.do(...randomDeed(c, both.box, DEEDS), randomPause(c));
}
/** Edits documents until none is left, and gives what went wrong. */
async function editAll(browser, seeds) {
  const wrong = [];
  let both = await Both.open(browser, open, script);
  while (seeds.length) {
    const own = seeds.shift();
    try {
      await edit(both, own);
    } catch (error) {
      wrong.push(`SEED=${own}\n${error.message}`);
      await both.close();
      both = await Both.open(browser, open, script);
    }
  }
  await both.close();
  return wrong;
}
describe('a person at random', () => {
  for (const name of names)
    test(name, async () => {
      const browser = await start(name);
      const seeds = Array.from({ length: DOCUMENTS }, (_, i) => (seed + i * 7919) >>> 0);
      const all = await Promise.all(Array.from({ length: Math.min(AT_ONCE, DOCUMENTS) }, () => editAll(browser, seeds)));
      const wrong = all.flat();
      if (wrong.length) throw new Error(`${wrong.length} of ${DOCUMENTS} documents:\n${wrong.join('\n\n')}`);
    });
});
