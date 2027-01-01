// The same life with the original's page and with ours: somebody writes, changes the checks and presses what they see beside
// the text, while ChatGPT answers as it likes. Whenever something has happened, both have the same document with the same
// marks and the same selection, show the same statistics and notes, and ask ChatGPT the same.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { seed, seedNow } from '../../../../chatgpt/test/random.mjs';
import { Time } from '../../../../host/test/time.mjs';
import { Life } from './life.mjs';

/** With TIMES there are more of them. */
const LIVES = 12 * Number(process.env.TIMES ?? 1);
const STEPS = 40;
/** How often both get a turn after something happened. */
const TURNS = 4;
/** What has to come up, and how often at least. It's about ten times as often. */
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
  for (let i = 0; i < LIVES; i++) {
    time.clear();
    const own = seedNow();
    // In a document with many findings, each fix needs a click.
    const life = new Life(time, count, i % 4 === 3);
    try {
      for (let n = 0; n < STEPS; n++) await life.step();
    } catch (problem) {
      console.log(`SEED=${own}: ${life.path.join(', ')}`);
      throw problem;
    }
    life.close();
  }
  for (const [what, least] of Object.entries(LEAST))
    assert.ok(seen[what] >= least, `${what}: ${seen[what]}`);
  t.diagnostic(
    `seed ${seed}: ${LIVES} lives with ${LIVES * STEPS} steps, ${JSON.stringify(seen)}`
  );
});
