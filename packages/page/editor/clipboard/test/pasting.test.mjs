// Pastes the same things into the original's editor and into ours, and gives the menu's commands for the clipboard. After
// every step both have the same document, and both have asked their view for the same. What only a browser can do, such as
// reading HTML, is left out here. A native program answers all of it once more.
import { test } from 'node:test';
import * as warm from '../../../../../apps/page/src/editor/clipboard.ts';
import { Chance, seed } from '../../../../doc/test/random.mjs';
import { both } from '../../../../library/test/both.mjs';
import { randomSession } from './sessions.mjs';
import { packages, source } from './source.mjs';

const [ask, askNatively] = await both(source, packages);
const TIMES = Number(process.env.TIMES ?? 1);

/** What the error says is for the tests of the menu. */
const read = (seen) =>
  seen.map((step) => ({ ...step, problem: !!step.problem }));

/** Compares random sessions. `load` gives the clipboard of the original. */
async function compare(count, isCold, load) {
  let steps = 0;
  for (let i = 0; i < count * TIMES; i++) {
    const own = (seed + i * 7919) >>> 0;
    const { session, seen } = await randomSession(
      new Chance(own),
      await load(own),
      isCold
    );
    const question = session.map((part) => JSON.stringify(part));
    ask(
      question,
      read(seen),
      `SEED=${own} ${JSON.stringify(session)}`,
      true,
      read
    );
    steps += seen.length;
  }
  console.log(`${steps} steps`);
}

test('pastes and the commands of the menu do the same', () =>
  compare(400, false, () => warm));

test('the first Markdown waits for what reads it in both', () => {
  const path = '../../../../../apps/page/src/editor/clipboard.ts';
  // A copy of the original that hasn't read anything yet.
  return compare(300, true, (own) => import(`${path}?cold=${own}`));
});

test('a native program gives the same answers', askNatively);
