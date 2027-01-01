// The colors of code in random sessions, beside the original: which blocks are asked for and when, and what is shown
// while edits, answers and other documents come in any order. A native program answers all of it once more.
import { test } from 'node:test';
import { Chance, seed } from '../../../../doc/test/random.mjs';
import { both } from '../../../../library/test/both.mjs';
import { packages, source } from './source.mjs';

const [ask, askNatively] = await both(source, packages);
const { randomSession } = await import('./sessions.mjs');
const TIMES = Number(process.env.TIMES ?? 1);

test('colors follow what someone does', async () => {
  for (let i = 0; i < 300 * TIMES; i++) {
    const own = (seed + i * 7919) >>> 0;
    const { question, seen } = await randomSession(new Chance(own));
    ask(question, seen, `SEED=${own}`);
  }
});

test('a native program does the same', askNatively);
