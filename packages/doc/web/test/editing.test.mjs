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
const DEEDS =
  'type,type,type,key,key,key,key,click,click,copy,paste,drag,move,drop,insert,correct,format,mark,allow'.split(
    ','
  );
const OTHERS = {
  chrome: ['compose', 'compose'],
  android: ['compose', 'compose', 'compose', 'tap', 'tap'],
  iphone: ['tap', 'tap'],
};
const deedsIn = (name) =>
  process.env.DEEDS?.split(',') ?? [...DEEDS, ...(OTHERS[name] ?? [])];
/** How many documents there are, how many at a time, and how much is done to each. */
const [DOCUMENTS, AT_ONCE, STEPS] = [process.env.SEED ? 1 : 80 * times, 4, 20];
console.log(`SEED=${seed}`);

const script = await bundle('person.mjs');
/** Edits one document at random. */
async function edit(browser, both, own) {
  await both.show({ seed: own });
  await use(both, new Chance(own), deedsIn(browser.name), STEPS);
}
/** Edits documents until none is left, and notes those that didn't come out the same. */
async function editAll(browser, seeds, found) {
  let both = await Both.open(browser, open, script);
  /** Edits a document, and gives what was wrong with it. Pages in which something was wrong aren't used again. */
  const attempt = async (own) => {
    try {
      await edit(browser, both, own);
    } catch (error) {
      await both.close();
      both = await Both.open(browser, open, script);
      return error;
    }
  };
  while (seeds.length) {
    const own = seeds.shift();
    const error = await attempt(own);
    if (!error) continue;
    const isBroken = error instanceof Broken;
    // When the computer is busy, one of both pages can be so late that something else comes out.
    const list = isBroken
      ? found.broken
      : (await attempt(own))
        ? found.wrong
        : found.once;
    list.push(`SEED=${own}\n${error.message}`);
  }
  await both.close();
}
describe('a person at random', () => {
  for (const name of names)
    test(name, async () => {
      const browser = await start(name);
      const seeds = Array.from(
        { length: DOCUMENTS },
        (_, i) => (seed + i * 7919) >>> 0
      );
      const found = { broken: [], once: [], wrong: [] };
      await Promise.all(
        Array.from({ length: Math.min(AT_ONCE, DOCUMENTS) }, () =>
          editAll(browser, seeds, found)
        )
      );
      const { broken, once, wrong } = found;
      if (broken.length)
        console.log(
          `The original broke in ${broken.length} documents:\n${broken.join('\n\n')}`
        );
      if (once.length)
        console.log(
          `${once.length} documents differed only once:\n${once.join('\n\n')}`
        );
      if (wrong.length)
        throw new Error(
          `${wrong.length} of ${DOCUMENTS} documents:\n${wrong.join('\n\n')}`
        );
    });
});
