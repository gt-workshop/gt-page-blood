// The machine beside the engine that the original runs rules in, which is QuickJS.
//
// Known to be different, in what nobody has seen a rule do:
// - Old mode, which only `Function` and `(0, eval)` lead to: there is no `with`, `arguments` don't follow the parameters, and
//   what a direct `eval` or a block declares stays inside.
// - Messages of syntax errors are acorn's. `stack` leaves out library functions that other ones call, and where a JSON text
//   is wrong.
// - A negated class with the flag `v` is refused when its longer texts cancel each other out. Natively, letters follow
//   Unicode 18 instead of 17, half characters are lost in the code for `Function`, and dates after 2262 have the time zone
//   of that year.
// - Library functions can call each other 250 deep instead of 400 to 800. A rule that calls itself without an end fails,
//   where the original's engine breaks down. All long lists, functions and objects hold 8 million values, and a rule's
//   functions take along a million variables. With more, a rule has reached its limit, which there is the time.
// - `super.x = 1` is an error when a proxy refuses it, as the standard wants, `take` and `drop` of an iterator don't start
//   from 0 again after 2^63, and a full memory never throws `null`.
// - Mistakes of the original: a few numbers have a digit more than they need. `yield` in the head of a loop and some iterators
//   break its engine. When the pattern of a `catch` fails, `finally` is left out. `RiskyBuffers` does what goes wrong with
//   buffers that change meanwhile, and `lastIndexOf` finds no negative number in an `Int8Array`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { asked, ASKS } from './asked.mjs';
import { Buffers } from './buffers.mjs';
import { CASES } from './cases.mjs';
import { Dates } from './dates.mjs';
import { Losses } from './losses.mjs';
import { ours, theirs } from './machines.mjs';
import { Patterns } from './patterns.mjs';
import { Chance, seed } from './random.mjs';
import { Stories } from './stories.mjs';
import { FAILURES, USES, walk } from './walks.mjs';

/** What is wrong with a program only has another message here, which nobody sees. */
const plain = (told) =>
  told.startsWith('throws SyntaxError') ? 'throws SyntaxError' : told;
/** What our machine makes of a program when it frees memory at every turn, or nothing when that takes too long. */
const tidy = (program, options) => {
  const told = ours(program, { ms: 200, ...options, isTidy: true });
  return told === 'takes too long' ? undefined : plain(told);
};

for (const { subject, strict, programs } of CASES)
  test(`programs about ${subject}`, () => {
    const different = [];
    for (const program of programs) {
      const options = { strict, ms: 20_000 };
      const wanted = plain(theirs(program, options));
      const given = plain(ours(program, options));
      if (given !== wanted) different.push({ program, wanted, given });
      const second = tidy(program, { strict }) ?? given;
      if (second !== given) different.push({ program, given, second });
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
/** What a program without an end comes to. Each engine has limits of its own, and so another one may be the first. */
const NO_END = /InternalError: (stack overflow|out of memory)$/;
/** Only QuickJS knows whether a whole number once had a fraction, which changes this message. */
const same = (told) =>
  told.replaceAll(
    /value has no property|cannot read property of (undefined|null)/g,
    'no property'
  );

/** Lets both engines run random programs, and ours once more while it frees memory at every turn. */
function compareMany(write) {
  const steps = Number(process.env.STEPS ?? 300);
  const different = [];
  for (let i = 0; i < steps; i++) {
    const own = (seed + i) >>> 0;
    const program = write(new Chance(own));
    const wanted = same(plain(theirs(program)));
    if (!/^(gives|throws) /.test(wanted) || BROKEN.test(wanted)) continue;
    for (const run of [(p) => plain(ours(p, { ms: 20_000 })), tidy]) {
      const given = same(run(program) ?? wanted);
      if (given === wanted || given === 'fills the stack') continue;
      const [line, a, b] = firstDifference(wanted, given);
      if (NO_END.test(a) && NO_END.test(b)) continue;
      // To see the program, run this again with its seed and with STEPS=1 and SHOW=1.
      if (process.env.SHOW) console.log(program);
      different.push({ seed: own, line, wanted: a, given: b });
      break;
    }
  }
  assert.deepEqual(different, []);
}
test('random programs', () =>
  compareMany((chance) => new Stories(chance).program()));
test('random programs that lose things', () =>
  compareMany((chance) => new Losses(chance).program()));
test('random uses of regular expressions', () =>
  compareMany((chance) => new Patterns(chance).program()));
test('random dates', () =>
  compareMany((chance) => new Dates(chance).program()));
test('random uses of buffers', () =>
  compareMany((chance) => new Buffers(chance).program()));

test('what proxies are asked for', () => {
  const different = [];
  for (const use of ASKS) {
    const wanted = theirs(asked(use));
    const given = ours(asked(use));
    if (given === wanted) continue;
    const [line, a, b] = firstDifference(wanted, given);
    different.push({ use, line, wanted: a, given: b });
  }
  assert.deepEqual(different, []);
});

/** The number of the first line that isn't the same in two texts, and both of these lines. */
function firstDifference(wanted, given) {
  const [a, b] = [wanted, given].map((text) => text.split('\\n'));
  const line = a.findIndex((text, i) => text !== b[i]);
  return [line, a[line], b[line]];
}
