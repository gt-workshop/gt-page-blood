// Random documents with components in both versions of GT Page, side by side in a browser: somebody presses the controls,
// types, writes sources and lets other edits happen, and both have to show the same after each.
import { test } from 'node:test';
import { Chance, seed } from '../../../../markdown/test/random.mjs';
import { Both, openBrowser } from './both.mjs';
import { files } from './build.mjs';
import { randomDeed, randomPage } from './deeds.mjs';

/** SEED repeats one document. TIMES runs as many more. */
const DOCUMENTS = process.env.SEED ? 1 : 24 * Number(process.env.TIMES ?? 1);
const DEEDS = Number(process.env.DEEDS ?? 30);
const AT_ONCE = 4;

async function play(both, own) {
  const c = new Chance(own);
  await both.show(...randomPage(c));
  for (let i = 0; i < DEEDS && !both.isOver; i++) {
    const [seen, { document }] = [
      await both.ask('situation'),
      await both.ask('now'),
    ];
    await both.do(...randomDeed(c, seen, document));
  }
}

test('components in random documents', async () => {
  // No browser stays open when something can't be built.
  const given = await files();
  const browser = await openBrowser();
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(AT_ONCE, DOCUMENTS) }, async () => {
      const both = await Both.open(browser, given);
      while (next < DOCUMENTS) {
        const own = (seed + next++ * 7919) >>> 0;
        await play(both, own).catch((error) => {
          next = DOCUMENTS;
          throw new Error(`Run it again with SEED=${own}\n${error.message}`);
        });
      }
      await both.close();
    })
  );
});
