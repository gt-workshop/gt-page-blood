// Compares what the package does with Chrome and with the original in it, on random input. The native program has to give
// the same answers.
import { test } from 'node:test';
import { native } from '../../../../tools/bloodjs/test/native.mjs';
import { seedsOr } from '../../../../tools/bloodjs/test/seeds.mts';
import { open } from './chrome.mjs';
import { equal } from './page/equal.mjs';
import { program, uses } from './program.mjs';

const page = await open();
const askNatively = native(program, uses);
function check(name, often) {
  test(name, async () => {
    const { wrong, asked } = await page.evaluate(
      ([name, seeds]) => window.checks.run(name, seeds),
      [name, seedsOr(1, often)]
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
