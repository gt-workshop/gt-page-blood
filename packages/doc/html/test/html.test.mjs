// Compares what the package does with Chrome and with the original in it, on random input. The native program has to give
// the same answers.
import { test } from 'node:test';
import { native } from '../../../../tools/bloodjs/test/native.mjs';
import { open } from './chrome.mjs';
import { equal } from './page/equal.mjs';
import { program, uses } from './program.mjs';

/** A new seed for every run, unless SEED says which. TIMES runs everything more often. */
const seed = Number(process.env.SEED ?? Math.floor(Math.random() * 2 ** 32));
const times = Number(process.env.TIMES ?? 1);
console.log(`SEED=${seed}`);

const page = await open();
const askNatively = native(program, uses);
function check(name, often) {
  test(name, async () => {
    const { wrong, asked } = await page.evaluate(
      ([name, seed, often]) => window.checks.run(name, seed, often),
      [name, seed, process.env.SEED ? 1 : often * times]
    );
    if (wrong) throw new Error(wrong);
    const answers = askNatively(asked.map(([question]) => question));
    asked.forEach(([question, answer], i) =>
      equal(answers[i], answer, question)
    );
  });
}
check('styles', 20_000);
check('read', 10_000);
check('write', 5_000);
check('copy', 5_000);
check('paste', 5_000);
check('parse', 20_000);
