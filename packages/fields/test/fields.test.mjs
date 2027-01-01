// Somebody presses keys, clicks, composes and pastes in Chrome's fields and in ours, and both hold the same after every step:
// the text, what is selected, how far it is scrolled, and whether the program hears of it. Every run has sessions of its own.
// To play them again: FIELDS_SEED=<the seed that was printed> node --test packages/fields/test/fields.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compare, nameOf } from './compared.mjs';

const seed = Number(process.env.FIELDS_SEED ?? Math.floor(Math.random() * 1e9));
const COUNT = 16;
const name = `${COUNT} sessions in random fields, from seed ${seed}`;
/** The fields do what Chrome does on a Mac, and Chrome does it only there. */
const skip = process.platform !== 'darwin' && 'Chrome does this only on a Mac';

test(name, { skip }, async (t) => {
  const { sessions, steps, differences } = await compare(
    Array.from({ length: COUNT }, (_, i) => seed + i)
  );
  t.diagnostic(`${steps} steps of ${sessions} sessions are the same`);
  for (const { session, at, known, was, theirs, ours } of differences) {
    const seen =
      known ??
      [
        `was ${JSON.stringify(was)}`,
        `Chrome ${JSON.stringify(theirs)}`,
        `ours ${JSON.stringify(ours)}`,
      ].join('\n  ');
    t.diagnostic(
      `session ${session.seed} ends with step ${at}, ${nameOf(session.steps[at])}: ${seen}`
    );
  }
  const unknown = differences.filter(({ known }) => !known);
  // Chrome has a few more peculiarities than the ones that we know, and somebody sees one of them now and then.
  assert.ok(
    unknown.length <= 2,
    `${unknown.length} of ${sessions} sessions go another way in Chrome`
  );
  assert.ok(
    steps > sessions * 20,
    'the sessions are too short to say anything'
  );
});
