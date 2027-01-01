// The same life with the original and with ours, for somebody with rules and an editor of their own: whatever happens, both
// show the same, tell the editor the same and keep the same. A native program goes through it once more.
import assert from 'node:assert/strict';
import { mock, test } from 'node:test';
import { Chance, seed } from '../../../doc/test/random.mjs';
import { both } from '../../../library/test/both.mjs';
import { plain } from '../../test/html.mjs';
import { frameAt } from './frame.mjs';
import { packages, source } from './source.mjs';

// Nobody waits for an engine that hangs.
mock.timers.enable({ apis: ['setTimeout'] });
const { randomLife } = await import('./lives.mjs');
const [ask, askNatively] = await both(source, packages);

/** With TIMES there are more of them. */
const LIVES = 60 * Number(process.env.TIMES ?? 1);
const STEPS = 60;

test('the same happens in both', async (t) => {
  const counts = new Map();
  for (let i = 0; i < LIVES; i++) {
    const own = (seed + i * 7919) >>> 0;
    const { start, steps, seen } = await randomLife(new Chance(own), STEPS);
    for (const what of kinds(seen))
      counts.set(what, (counts.get(what) ?? 0) + 1);
    const given = steps.map(({ value, ...step }) => ({
      ...step,
      given: [value],
    }));
    const where = `SEED=${own}`;
    ask(
      ['life', JSON.stringify(start), JSON.stringify(given)],
      seen,
      where,
      true,
      (answer) => {
        compare(answer, JSON.parse(JSON.stringify(seen)), where, steps);
        return answer;
      }
    );
  }
  t.diagnostic(
    `${LIVES} lives with ${LIVES * STEPS} steps: ${JSON.stringify(Object.fromEntries(counts))}`
  );
});

/** Says the first thing that differs, and after which step. */
function compare(ours, theirs, where, steps) {
  assert.equal(ours.length, theirs.length, where);
  for (const [n, now] of ours.entries())
    for (const part of Object.keys(theirs[n]))
      assert.deepEqual(
        now[part],
        theirs[n][part],
        `${where}: ${part} after step ${n}, ${JSON.stringify(steps[n - 1])}`
      );
}

/** What came up. */
function* kinds(seen) {
  for (const { told, warning, menu } of seen) {
    for (const message of told)
      yield typeof message === 'string'
        ? message.split(' ')[0]
        : Object.keys(message)[0];
    if (warning[0]) yield warning[0].slice(0, 40);
    if (menu.length > 1) yield 'undo';
  }
}

/** An editor that somebody has, and a document for it. */
const START = {
  documents: [
    {
      ...{ id: 'first', title: '', createdAt: 1, updatedAt: 1 },
      content: { type: 'doc', content: [{ type: 'paragraph' }] },
    },
  ],
  active: 'first',
  kept: {
    local: JSON.stringify({
      ...{ id: 'one', js: 'run()', css: '', documentVersion: 4 },
      sources: { 'Page.tsx': 'x' },
    }),
  },
};
test('the frame is the same at every address', () => {
  for (const origin of [
    ...['https://gt.page', 'http://localhost:9463', 'http://127.0.0.1'],
    ...['https://pages-git-main.example.app', 'https://xn--bcher-kva.example'],
  ]) {
    const start = JSON.stringify({ ...START, origin });
    ask(['frame', start], plain(frameAt(origin)), origin, true, plain);
  }
});

test('a native program does the same', askNatively);
