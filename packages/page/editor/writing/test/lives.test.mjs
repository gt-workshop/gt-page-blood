// The same life with the original's page and with ours: somebody writes, changes the checks and presses what they see beside
// the text, while ChatGPT answers as it likes. Whenever something has happened, both have the same document with the same
// marks and the same selection, show the same statistics and notes, and ask ChatGPT the same.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { seed, startFrom } from '../../../../chatgpt/test/random.mjs';
import { Time } from '../../../../host/test/time.mjs';
import { Life } from './life.mjs';

/** With TIMES there are more of them. */
const LIVES = 12 * Number(process.env.TIMES ?? 1);
/** So many at most, while something hasn't come up often enough. Much of it is in few lives, but then often. */
const MOST = 5 * LIVES;
const STEPS = 40;
/** How often both get a turn after something happened. */
const TURNS = 4;
/** What has to come up, and how often at least. It's usually about ten times as often. */
const LEAST = {
  note: 70,
  'match-link': 10,
  'rule-toggle': 50,
  'fix-loading': 30,
  'fix-apply': 10,
  'fix-request': 15,
};

test('both show the same beside the same document', async (t) => {
  const time = new Time(undefined, TURNS);
  t.after(() => time.end());
  // The original rests after 12 ms of its own work.
  t.mock.method(performance, 'now', () => time.now);
  const seen = Object.fromEntries(Object.keys(LEAST).map((what) => [what, 0]));
  const count = (html) => {
    for (const what in seen)
      if (html.includes(`class="${what}`)) seen[what] += 1;
  };
  const missing = () =>
    Object.entries(LEAST).filter(([what, least]) => seen[what] < least);
  let lives = 0;
  for (; lives < LIVES || (lives < MOST && missing().length); lives++) {
    time.clear();
    const own = (seed + lives * 7919) >>> 0;
    startFrom(own);
    // In a document with many findings, each fix needs a click. That's every fourth one.
    const life = new Life(time, count, own % 4 === 3);
    try {
      for (let n = 0; n < STEPS; n++) await life.step();
    } catch (problem) {
      const path = life.path.join(', ');
      throw new Error(`SEED=${own}: ${path}`, { cause: problem });
    }
    life.close();
  }
  assert.deepEqual(missing(), [], JSON.stringify(seen));
  t.diagnostic(
    `seed ${seed}: ${lives} lives with ${lives * STEPS} steps, ${JSON.stringify(seen)}`
  );
});
