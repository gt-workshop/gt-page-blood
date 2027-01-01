// Somebody presses keys, clicks, composes and pastes in Chrome's fields and in ours, and both hold the same after every step:
// the text, what is selected, how far it is scrolled, and whether the program hears of it. Every run has sessions of its own.
// To play them again: FIELDS_SEED=<the seed that was printed> node --test packages/fields/test/fields.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compare } from './compared.mjs';

const seed = Number(process.env.FIELDS_SEED ?? Math.floor(Math.random() * 1e9));
const COUNT = 16;

test(`${COUNT} sessions in random fields, from seed ${seed}`, async (t) => {
  const { sessions, steps, differences } = await compare(
    Array.from({ length: COUNT }, (_, i) => seed + i)
  );
  t.diagnostic(`${steps} steps of ${sessions} sessions are the same`);
  const unknown = [];
  for (const difference of differences) {
    const { session, at, name, known, differs, was, theirs, ours } = difference;
    const where = `session ${session.seed} ends with step ${at}, ${name}`;
    t.diagnostic(`${where}: ${known ?? `another ${differs.join(', ')}`}`);
    if (!known)
      unknown.push(
        [
          where,
          `was ${JSON.stringify(was)}`,
          `Chrome ${JSON.stringify(theirs)}`,
          `ours ${JSON.stringify(ours)}`,
        ].join('\n  ')
      );
  }
  // A difference that compared.mjs has no name for is a mistake here, or something of Chrome's that belongs there.
  assert.equal(unknown.length, 0, unknown.join('\n'));
  assert.ok(
    steps > sessions * 20,
    'the sessions are too short to say anything'
  );
});
