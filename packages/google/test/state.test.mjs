// All of our Google Docs against the original's own screens and hook, on two desks with the same Google Drive: a person who
// signs in and out, opens, writes, comments and closes, others who write too, and a network that is slow and breaks.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { seed } from '../../doc/test/random.mjs';
import { Ours } from './app.mjs';
import { DEEDS } from './deeds.mjs';
import { counts, liveAll } from './life.mjs';
import { Original } from './theirs.mjs';

/** What is pressed in the original is what ours is told. */
function follow(deed, our) {
  deed.act();
  const told = typeof deed.tell === 'function' ? deed.tell() : deed.tell;
  if (told) our.tell(told);
  if (deed.edit) our.edit(deed.edit);
  if (deed.tellLinks) our.tellLinks(deed.tellLinks);
  if (deed.paste) our.paste(deed.paste);
}

test('ours does and shows the same as the original', async () => {
  await liveAll(seed, 15, { Theirs: Original, Ours, deeds: DEEDS, follow });
  console.log(JSON.stringify(counts));
});
test('a lot has happened in them', () => {
  const needed = [
    'while open',
    'while open, comments',
    'while closed, signed out',
    'type',
    'asked save',
    'asked revision',
    'asked comments',
  ];
  for (const kind of needed) assert.ok(counts[kind] > 2, kind);
});
