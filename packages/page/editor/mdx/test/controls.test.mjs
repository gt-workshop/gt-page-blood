// Random documents with components in both versions of GT Page, side by side in a browser: somebody presses the controls,
// types, writes sources and lets other edits happen, and both have to show the same after each.
import { test } from 'node:test';
import { seedsOr } from '../../../../../tools/bloodjs/test/seeds.mts';
import { Chance } from '../../../../markdown/test/random.mjs';
import { Both, openBrowser } from './both.mjs';
import { files } from './build.mjs';
import { randomDeed, randomPage } from './deeds.mjs';

const [DOCUMENTS, AT_ONCE] = [24, 4];
const DEEDS = Number(process.env.DEEDS ?? 30);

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
  const seeds = seedsOr(1, DOCUMENTS);
  await Promise.all(
    Array.from({ length: Math.min(AT_ONCE, seeds.length) }, async () => {
      const both = await Both.open(browser, given);
      for (let own; (own = seeds.shift()) !== undefined; )
        await play(both, own).catch((error) => {
          seeds.length = 0;
          throw new Error(`Run it again with SEED=${own}\n${error.message}`);
        });
      await both.close();
    })
  );
});
