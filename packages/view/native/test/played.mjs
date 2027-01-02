// Plays what somebody does with a page in Chrome and in our own window, for the tests beside this. It has to have the same effects
// in both: what has the focus and what is open, where everything is, what fields hold, and what the program hears in which order.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compare, report } from './compared.mjs';

const only = process.env.WINDOW_ONLY ?? '';

/** A test that plays sessions on both sides, and fails where the effects differ. */
export function play(what, those, options) {
  test(what, { timeout: 600_000 }, async (t) => {
    const sessions = those().filter(({ name }) => name.includes(only));
    if (!sessions.length) return t.skip('No session has such a name');
    const found = await compare(sessions, options);
    t.diagnostic(`${found.steps} steps of ${found.sessions} sessions`);
    const different = found.differences.map(report);
    assert.equal(different.length, 0, `\n${different.join('\n\n')}`);
  });
}
