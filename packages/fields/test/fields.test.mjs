// Somebody presses keys, clicks, composes and pastes in Chrome's fields and in ours, and both hold the same after every step:
// the text, what is selected, how far it is scrolled, and whether the program hears of it.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isNew, seedsOr } from '../../../tools/bloodjs/test/seeds.mts';
import { compare } from './compared.mjs';

/**
 * Which part of the sessions that nobody has tried yet may differ. About one of 300 still finds something rare, and the log
 * names it. A new mistake is in far more.
 */
const MAY_DIFFER = isNew ? 1 / 16 : 0;

test('sessions in random fields', { timeout: 600_000 }, async (t) => {
  const { sessions, steps, differences } = await compare(seedsOr(126705, 16));
  t.diagnostic(`${steps} steps of ${sessions} sessions are the same`);
  const unknown = [];
  for (const difference of differences) {
    const { session, at, name, known, differs, was, theirs, ours } = difference;
    const where = `SEED=${session.seed} ends with step ${at}, ${name}`;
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
  const said = unknown.join('\n');
  assert.ok(unknown.length <= sessions * MAY_DIFFER, said);
  if (said) t.diagnostic(said);
  assert.ok(
    steps > sessions * 20,
    'the sessions are too short to say anything'
  );
});
