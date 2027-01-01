// A person who works with Google Docs in the whole window of GT Page, with the original and with ours: everything around
// the document has the same markup in both after each thing that happens, each button and field does the same, and the
// editor has the same text with the same marks.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { seed } from '../../../doc/test/random.mjs';
import { counts, liveAll } from '../../../google/test/life.mjs';
import { assertSame, plain } from '../../test/html.mjs';
import { DEEDS, follow } from './deeds.mjs';
import { OurPage } from './ours.mjs';
import { Theirs } from './theirs.mjs';

/** The parts that somebody has seen, and how often. */
const seen = {};
const PARTS = /\n<div id="#\d+">(?=[^<]*\n<)/g;

/** What ours only measures or does in a browser: where things are in a dialog and how large, and who gets the focus. */
const IN_BROWSER =
  / (?:autofocus|data-held)=""| style="(?:--dialog-top|min-width|max-height):[^"]*"/g;
const shown = (html) => plain(html.replace(IN_BROWSER, ''));
function compare(original, our) {
  // A menu closes when the focus goes elsewhere, and only a browser knows that.
  const { opened } = original;
  if (opened?.isConnected && opened.getAttribute('aria-expanded') === 'false')
    our.leaveMenu();
  const html = shown(original.html);
  assertSame(shown(our.html), html, 'the markup');
  for (const part of html.match(PARTS) ?? [])
    seen[part.trim()] = (seen[part.trim()] ?? 0) + 1;
}

test('the whole window shows and does the same', async (t) => {
  await liveAll(seed, 15, {
    Theirs,
    Ours: OurPage,
    deeds: DEEDS,
    follow,
    compare,
  });
  t.diagnostic(JSON.stringify(counts));
  t.diagnostic(JSON.stringify(OurPage.left));
  for (const kind of [
    'while open',
    'while open, comments',
    'type',
    'asked save',
  ])
    assert.ok(counts[kind] > 2, kind);
});
