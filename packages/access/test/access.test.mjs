// Chrome and we tell a screen reader the same about random pages: what is there, what it is called, and how it is.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isNew, seedsOr } from '../../../tools/bloodjs/test/seeds.mts';
import { openChrome } from './chrome.mjs';
import { differences, said } from './compared.mjs';
import { reader } from './ours.mjs';
import { madeUp } from './pages.mjs';
import { written } from './written.mjs';

/** What is different about pages, for those of them where something is. */
async function compare(pages, look, read) {
  const seen = [];
  for (const page of pages) seen.push(await look(page));
  const both = seen.map((one, i) => written(one, `${i}`));
  const ours = read(both.map(({ lines }) => lines));
  const different = pages.flatMap((page, i) => {
    const { ids } = both[i];
    const found = differences(said(seen[i], ids), ids, ours[i]);
    return found.length ? [{ page, found, ids }] : [];
  });
  return {
    things: ours.reduce((n, { things }) => n + things.size, 0),
    different,
  };
}

test('random pages', { timeout: 600_000 }, async (t) => {
  const pages = seedsOr(1, 300).map(madeUp);
  const chrome = await openChrome();
  t.after(chrome.close);
  const read = reader();
  const { things, different } = await compare(pages, chrome.look, read);
  // Chrome sometimes remembers what it said about a page before. What counts is what it says about a new document.
  const again = different.length
    ? await compare(
        different.map(({ page }) => page),
        (page) => chrome.look(page, true),
        read
      )
    : { different };
  const problems = again.different.map(({ page, found, ids }) => {
    const all = found.map(
      ({ what, at, ...sides }) =>
        `${what} at ${ids[at]}: ${JSON.stringify(sides)}`
    );
    return `SEED=${page.seed} ${page.html}\n  ${all.join('\n  ')}`;
  });
  t.diagnostic(`${things} things in ${pages.length} pages`);
  t.diagnostic(`${problems.length} pages are different`);
  // About one new page in a thousand has something in it that no screen has, such as a label for a box in closed details.
  const rare = isNew ? pages.length / 100 : 0;
  assert.ok(problems.length <= rare, problems.slice(0, 5).join('\n'));
  assert.ok(things > pages.length * 4, 'the pages are too small');
});
