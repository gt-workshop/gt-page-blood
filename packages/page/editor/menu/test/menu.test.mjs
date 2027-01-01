// The context menu beside the original's, in random documents: what someone who points there gets to see, and what its
// commands do. A native program answers all of it once more.
import { test } from 'node:test';
import { Chance, seed } from '../../../../doc/test/random.mjs';
import { both } from '../../../../library/test/both.mjs';
import { plain } from '../../../test/html.mjs';
import { randomSession } from './sessions.mjs';
import { packages, source } from './source.mjs';

const [ask, askNatively] = await both(source, packages);
const TIMES = Number(process.env.TIMES ?? 1);
/** What can be compared. Nobody sees that the document gets the focus twice. */
const inPlain = (seen) =>
  seen.map(({ html, asks, ...step }) => ({
    ...step,
    html: plain(html),
    asks: asks.filter(
      (one, i) => one !== 'focus document' || asks[i - 1] !== one
    ),
  }));

test('the menu and its commands', async () => {
  let steps = 0;
  for (let i = 0; i < 400 * TIMES; i++) {
    const own = (seed + i * 7919) >>> 0;
    const { session, seen } = await randomSession(new Chance(own));
    const question = session.map((part) => JSON.stringify(part));
    const where = `SEED=${own} ${JSON.stringify(session)}`;
    ask(question, inPlain(seen), where, true, inPlain);
    steps += seen.length;
  }
  console.log(`${steps} steps`);
});

test('a native program gives the same answers', askNatively);
