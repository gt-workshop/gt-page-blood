// Random documents with everything that GT Page has, laid out by Chrome in the original and by ours: every block and every
// line of text has to be in the same place.
import { test } from 'node:test';
import { rmSync } from 'node:fs';
import { openChrome } from './chrome.mjs';
import { ask, build } from './ours.mjs';
import { compare } from './compare.mjs';

const seed = Number(process.env.SEED ?? Math.floor(Math.random() * 2 ** 32));
const COUNT = process.env.SEED ? 1 : 200 * Number(process.env.TIMES ?? 1);
console.log(`SEED=${seed}`);

test('random documents', { timeout: 600_000 }, async () => {
  const scale = process.env.SCALE ? Number(process.env.SCALE) : 2;
  const chrome = await openChrome(scale);
  const program = build();
  try {
    const page = await chrome.open();
    const seeds = Array.from({ length: COUNT }, (_, i) => (seed + i * 7919) >>> 0);
    const asked = await page.evaluate(
      async (seeds) => {
        const all = [];
        for (const seed of seeds) {
          const question = globalThis.tests.random(seed);
          all.push([question, await globalThis.tests.show(question)]);
        }
        return all;
      },
      seeds
    );
    const answers = await ask(program, asked.map(([question]) => ({ ...question, scale })));
    const wrong = [];
    for (const [i, [question, theirs]] of asked.entries()) {
      const said = compare(answers[i], theirs);
      if (said.length) wrong.push({ seed: seeds[i], question, said });
    }
    if (!wrong.length) return;
    const told = wrong.slice(0, Number(process.env.SHOW ?? 5)).map(
      ({ seed, said }) => `SEED=${seed}\n  ${said.slice(0, 8).join('\n  ')}`
    );
    throw new Error(`${wrong.length} of ${COUNT} documents:\n${told.join('\n')}`);
  } finally {
    await chrome.close();
    rmSync(program.dir, { recursive: true });
  }
});
