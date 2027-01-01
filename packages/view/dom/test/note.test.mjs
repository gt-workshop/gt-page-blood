// What someone types is there at once, and the rest of the page follows when the browser has painted.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { build } from './build.mjs';
import { event, openPage, paint } from './page.mjs';

const dir = build('note');
const trial = await import(pathToFileURL(join(dir, 'view/dom/trial.js')).href);

/** A note in an empty page, and the titles with which it was drawn since. */
function open() {
  const page = openPage();
  const drawn = [];
  const note = trial.startNote(page, (title) => drawn.push(title));
  drawn.length = 0;
  const say = ($, text) =>
    trial.tellNote(note, text === undefined ? $ : { $, _0: text });
  const shows = (id) => page.find(id).inside();
  return { page, drawn, say, shows };
}

test('the page follows once the browser has painted', async () => {
  const { drawn, say, shows } = open();
  say('Type', 'Hel');
  say('Type', 'lo');
  assert.equal(shows('note'), 'Hello');
  assert.equal(shows('title'), ' 0');
  assert.deepEqual(drawn, []);
  assert.equal(await paint(), 1);
  // What the page knows was asked right before it was drawn.
  assert.equal(shows('title'), 'Hello 5');
  assert.equal(shows('heard'), 'type,type,follow,follow');
  assert.deepEqual(drawn, ['Hello']);
  assert.equal(await paint(), 0);
});

test('a page that nobody sees follows too', async () => {
  const { say, shows } = open();
  say('Type', 'a');
  await wait(150);
  assert.equal(shows('title'), 'a 1');
  assert.equal(await paint(), 0);
});

test('what was left comes before anything else that happens', async () => {
  const { page, drawn, say, shows } = open();
  say('Type', 'a');
  await paint();
  say('Type', 'b');
  page.find('press').dispatchEvent(event('click'));
  assert.equal(shows('heard'), 'type,follow,type,follow,press ab');
  assert.deepEqual(drawn, ['a', 'ab', 'ab']);
  assert.equal(await paint(), 0);
});

test('a message that can’t wait takes along what was left', async () => {
  const { drawn, say, shows } = open();
  say('Type', 'a');
  say('Press');
  assert.equal(shows('heard'), 'type,press ,follow');
  assert.equal(shows('title'), 'a 1');
  assert.deepEqual(drawn, ['a']);
  assert.equal(await paint(), 0);
});

test('a timer doesn’t need the page to be drawn', async () => {
  const { drawn, say } = open();
  say('Remind');
  assert.deepEqual(drawn, []);
  await paint();
  assert.deepEqual(drawn, ['']);
});
