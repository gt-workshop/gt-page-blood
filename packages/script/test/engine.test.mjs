// The machine beside the engine that the original runs rules in.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { ours, theirs } from './machines.mjs';
import { Chance, seed } from './random.mjs';
import { Stories } from './stories.mjs';
import { FAILURES, USES, walk } from './walks.mjs';

const cases = new URL('cases/', import.meta.url);
/** The programs of a file, one in each line. A line that starts with two spaces goes on with the one before. */
const programsIn = (name) =>
  readFileSync(new URL(name, cases), 'utf8')
    .trimEnd()
    .split(/\n(?! {2})/)
    .map((program) => program.replaceAll('\n  ', '\n'));

/** What is wrong with a program only has another message here, which nobody sees. */
const plain = (told) =>
  told.startsWith('throws SyntaxError') ? 'throws SyntaxError' : told;
const isLate = (told) => told === 'takes too long';
/** What both say of a program. Where only one is too slow for it, the computer may be, so both get more time. */
function both(program, options) {
  const ask = (more) =>
    [theirs, ours].map((run) => plain(run(program, { ...options, ...more })));
  const told = ask();
  return isLate(told[0]) === isLate(told[1]) ? told : ask({ ms: 10_000 });
}

for (const file of readdirSync(cases))
  test(`programs about ${file.replace('.txt', '')}`, () => {
    const different = [];
    for (const program of programsIn(file)) {
      // Those in `old.txt` aren't strict, as in the code for `Function`.
      const options = { strict: file !== 'old.txt' };
      const [wanted, given] = both(program, options);
      if (given !== wanted) different.push({ program, wanted, given });
    }
    assert.deepEqual(different, []);
  });

test('iterators that fail', () => {
  const different = [];
  const compare = (use, failures) => {
    const program = walk(use, failures);
    const wanted = theirs(program);
    if (wanted === 'breaks down') {
      // Some failures leave the original's engine with a wrong count of what is in use. Those can't be compared.
      if (failures.length > 1) for (const one of failures) compare(use, [one]);
      return;
    }
    const given = ours(program);
    if (given === wanted) return;
    const [line, a, b] = firstDifference(wanted, given);
    different.push({ use, line, wanted: a, given: b });
  };
  for (const use of USES) compare(use, FAILURES);
  assert.deepEqual(different, []);
});

/** What the original's engine says of a program that it can't run although nothing is wrong with it. */
const BROKEN =
  /inconsistent stack size|stack underflow|nip_catch|out of memory/;
/** Only QuickJS knows whether a whole number once had a fraction, which changes this message. */
const same = (told) =>
  told.replaceAll(
    /value has no property|cannot read property of (undefined|null)/g,
    'no property'
  );

test('random programs', () => {
  const steps = Number(process.env.STEPS ?? 300);
  const different = [];
  for (let i = 0; i < steps; i++) {
    const own = (seed + i) >>> 0;
    const program = new Stories(new Chance(own)).program();
    const wanted = same(plain(theirs(program)));
    if (!/^(gives|throws) /.test(wanted) || BROKEN.test(wanted)) continue;
    const given = same(plain(ours(program, { ms: 20_000 })));
    if (given === wanted || given === 'fills the stack') continue;
    // To see the program, run this again with its seed and with STEPS=1 and SHOW=1.
    if (process.env.SHOW) console.log(program);
    const [line, a, b] = firstDifference(wanted, given);
    different.push({ seed: own, line, wanted: a, given: b });
  }
  assert.deepEqual(different, []);
});
/** The number of the first line that isn't the same in two texts, and both of these lines. */
function firstDifference(wanted, given) {
  const [a, b] = [wanted, given].map((text) => text.split('\\n'));
  const line = a.findIndex((text, i) => text !== b[i]);
  return [line, a[line], b[line]];
}
