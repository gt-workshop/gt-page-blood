// Lets a person type, press keys and use the mouse in our view and in the original's, at random, and compares them after
// each step: the document, what is selected, and the page.
import { describe, test } from 'node:test';
import { Chance } from '../../test/random.mjs';
import { open, start } from './browsers.mjs';
import { bundle } from './build.mjs';
import { Both, Broken, use } from './person.mjs';

/** A new seed for every run, unless SEED says which. TIMES runs everything more often. */
const seed = Number(process.env.SEED ?? Math.floor(Math.random() * 2 ** 32));
const times = Number(process.env.TIMES ?? 1);
const names = (process.env.BROWSERS ?? 'chrome').split(',');
/** What people do everywhere, and what they only do in some browsers. Chrome alone lets a test use an input method. */
const DEEDS = 'type,type,type,key,key,key,key,click,click,copy,paste,drag,move,drop,insert,correct,format,mark,allow'.split(',');
const OTHERS = { chrome: ['compose', 'compose'], android: ['compose', 'compose', 'compose', 'tap', 'tap'], iphone: ['tap', 'tap'] };
const deedsIn = (name) => process.env.DEEDS?.split(',') ?? [...DEEDS, ...(OTHERS[name] ?? [])];
/** How many documents there are, how many at a time, and how much is done to each. */
const [DOCUMENTS, AT_ONCE, STEPS] = [process.env.SEED ? 1 : 80 * times, 4, 20];
console.log(`SEED=${seed}`);

const script = await bundle('person.mjs');
/** Edits one document at random. */
async function edit(browser, both, own) {
  await both.show({ seed: own });
  await use(both, new Chance(own), deedsIn(browser.name), STEPS);
}
/** Edits documents until none is left, and gives what went wrong. */
async function editAll(browser, seeds, broken) {
  const wrong = [];
  let both = await Both.open(browser, open, script);
  while (seeds.length) {
    const own = seeds.shift();
    try {
      await edit(browser, both, own);
    } catch (error) {
      (error instanceof Broken ? broken : wrong).push(`SEED=${own}\n${error.message}`);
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
      const broken = [];
      const groups = Array.from({ length: Math.min(AT_ONCE, DOCUMENTS) }, () => editAll(browser, seeds, broken));
      const wrong = (await Promise.all(groups)).flat();
      if (broken.length) console.log(`The original broke in ${broken.length} documents:\n${broken.join('\n\n')}`);
      if (wrong.length) throw new Error(`${wrong.length} of ${DOCUMENTS} documents:\n${wrong.join('\n\n')}`);
    });
});
