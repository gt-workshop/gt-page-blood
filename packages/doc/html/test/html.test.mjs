// Compares what the package does with Chrome and with the original in it, on random input.
import { test } from 'node:test';
import { open } from './chrome.mjs';

/** A new seed for every run, unless SEED says which. TIMES runs everything more often. */
const seed = Number(process.env.SEED ?? Math.floor(Math.random() * 2 ** 32));
const times = Number(process.env.TIMES ?? 1);
console.log(`SEED=${seed}`);

const page = await open();
function check(name, often) {
  test(name, async () => {
    const { wrong } = await page.evaluate(
      ([name, seed, often]) => checks.run(name, seed, often),
      [name, seed, process.env.SEED ? 1 : often * times]
    );
    if (wrong) throw new Error(wrong);
  });
}
check('styles', 20_000);
check('read', 10_000);
check('write', 5_000);
check('copy', 5_000);
check('paste', 5_000);
check('parse', 20_000);
