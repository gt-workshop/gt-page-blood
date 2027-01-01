// What somebody does with a page in Chrome has the same effects in our own window: what has the focus and what is open, where
// everything is, what fields hold, and what the program hears in which order.
// To play only some sessions: WINDOW_ONLY=<a part of their names> node --test packages/view/native/test/window.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sessions as behaviors } from './behaviors.mjs';
import { compare, report } from './compared.mjs';
import { sessions as controls } from './controls.mjs';
import { sessions as forms } from './forms.mjs';
import { randomSession, sessions as selecting } from './selecting.mjs';
import { sessions as selects } from './selects.mjs';
import { sessions as sliders } from './sliders.mjs';

const only = process.env.WINDOW_ONLY ?? '';

const all = {
  'dialogs, menus, windows beside a text and drags': behaviors,
  'the list of a select': selects,
  'the cross of a search field and the corner of a long one': controls,
  'forms that are not right yet': forms,
  sliders,
  'the text of a page': selecting,
};
for (const [what, those] of Object.entries(all))
  test(what, { timeout: 600_000 }, (t) =>
    play(
      t,
      those().filter(({ name }) => name.includes(only))
    )
  );

test('what people select on pages by chance', { timeout: 600_000 }, (t) => {
  const seed = Number(process.env.SEED ?? Date.now() % 2 ** 31);
  t.diagnostic(`SEED=${seed}`);
  return play(
    t,
    Array.from({ length: Number(process.env.TIMES ?? 40) }, (_, n) =>
      randomSession(seed + n)
    )
  );
});

async function play(t, sessions) {
  const found = await compare(sessions);
  t.diagnostic(`${found.steps} steps of ${found.sessions} sessions`);
  const different = found.differences.map(report);
  assert.equal(different.length, 0, `\n${different.join('\n\n')}`);
}
