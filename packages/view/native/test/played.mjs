// Plays what somebody does with a page in Chrome and in our own window, for the tests beside this. It has to have the same effects
// in both: what has the focus and what is open, where everything is, what fields hold, and what the program hears in which order.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isNew } from '../../../../tools/bloodjs/test/seeds.mts';
import { compare, report } from './compared.mjs';

const only = process.env.WINDOW_ONLY ?? '';
/**
 * Which part of the sessions that nobody has tried yet may differ. About one of 20 with the mouse or keys still finds a rare
 * place, many of them beside a field that stands in a line of text. The log names it, and a new mistake is in far more.
 */
const MAY_DIFFER = isNew ? 1 / 6 : 0;

/** Plays all of these sessions whose names somebody asks for, and gives those that differ. */
async function playAll(t, those, options) {
  const sessions = those.filter(({ name }) => name.includes(only));
  if (!sessions.length) {
    t.skip('No session has such a name');
    return [];
  }
  const found = await compare(sessions, options);
  t.diagnostic(`${found.steps} steps of ${found.sessions} sessions`);
  return found.differences;
}
/** A test that plays sessions on both sides, and fails where the effects differ. */
export function play(what, those, options) {
  test(what, { timeout: 600_000 }, async (t) => {
    const different = (await playAll(t, those(), options)).map(report);
    assert.equal(different.length, 0, `\n${different.join('\n\n')}`);
  });
}
/** The same with a session that is made of each seed. Of those that nobody has tried yet, a few may differ. */
export function playSeeds(what, seeds, make, options) {
  test(what, { timeout: 600_000 }, async (t) => {
    const those = seeds().map((seed) => ({ ...make(seed), seed }));
    const different = await playAll(t, those, options);
    if (!different.length) return;
    const told = different.map(
      (one) => `SEED=${one.session.seed}\n${report(one)}`
    );
    const said = `${told.length} of ${those.length} sessions:\n${told.join('\n\n')}`;
    assert.ok(told.length <= those.length * MAY_DIFFER, said);
    console.log(`${what}: ${said}`);
  });
}
