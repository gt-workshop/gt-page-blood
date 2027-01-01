// Chrome and we tell a screen reader the same about random pages: what is there, what it is called, and how it is.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { seedsOr } from '../../../tools/bloodjs/test/seeds.mts';
import { openChrome } from './chrome.mjs';
import { differences, said } from './compared.mjs';
import { reader } from './ours.mjs';
import { madeUp } from './pages.mjs';
import { written } from './written.mjs';

test('random pages', { timeout: 600_000 }, async (t) => {
  const pages = seedsOr(1, 300).map(madeUp);
  const chrome = await openChrome();
  t.after(chrome.close);
  const seen = [];
  for (const page of pages) seen.push(await chrome.look(page));
  const read = reader();
  const both = seen.map((one, i) => written(one, `${i}`));
  const ours = read(both.map(({ lines }) => lines));
  let things = 0;
  const problems = pages.flatMap(({ seed, html }, i) => {
    things += ours[i].things.size;
    const { ids } = both[i];
    const found = differences(said(seen[i], ids), ids, ours[i]).map(
      ({ what, at, ...sides }) =>
        `${what} at ${ids[at]}: ${JSON.stringify(sides)}`
    );
    return found.length
      ? [`SEED=${seed} ${html}\n  ${found.join('\n  ')}`]
      : [];
  });
  t.diagnostic(`${things} things in ${pages.length} pages`);
  assert.equal(problems.length, 0, problems.slice(0, 5).join('\n'));
  assert.ok(things > pages.length * 4, 'the pages are too small');
});
