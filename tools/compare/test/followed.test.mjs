// Scenes that chance makes up, as the native window plays them, without a browser or a window.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { followed, madeUp, noted } from '../native/random.mjs';

test('the window does what came of a scene in the original', async () => {
  let top = 0;
  const page = { evaluate: () => [['scroll-page', 0, 0, top]] };
  const scene = {
    async play(person) {
      await person.capture('at first');
      // Steps look for something in the page, and can scroll to it.
      top = 120;
      await person.clickAt(3, 4, { times: 2 });
      await person.press('Enter', { times: 3 });
    },
  };
  const notes = [];
  await noted(scene, notes).play({
    page,
    capture() {},
    // What a click itself does isn't noted, because the window does it too.
    clickAt: () => (top = 130),
    press() {},
  });
  assert.deepEqual(notes, [
    ['capture', 'at first'],
    ['scrollTo', [['scroll-page', 0, 0, 120]]],
    ['clickAt', 3, 4, { times: 2 }],
    ['press', 'Enter', { times: 3 }],
  ]);
  const done = [];
  const person = new Proxy(
    {},
    {
      get:
        (_, name) =>
        (...given) =>
          void done.push([name, ...given]),
    }
  );
  await followed(scene, notes).play(person);
  assert.deepEqual(done, notes);
});

test('what somebody else does in Google Docs is done for the window too', async () => {
  const person = () => {
    const done = [];
    const insert = (...given) => done.push(given);
    return { page: { evaluate: () => [] }, done, google: { insert } };
  };
  const [first, second] = [person(), person()];
  const scene = {
    play: ({ google }) => google.insert('river', 'very ', 'high'),
  };
  const notes = [];
  await noted(scene, notes).play(first);
  await followed(scene, notes).play(second);
  assert.deepEqual(first.done, [['river', 'very ', 'high']]);
  assert.deepEqual(second.done, first.done);
});

test('a scene by chance has a number, and more of them are others each time', () => {
  const names = (words, ...counts) =>
    madeUp(words, ...counts).map(({ group, name }) => `${group} ${name}`);
  assert.deepEqual(names(['random 4711', 'sidebar', 'random google 12']), [
    'random 4711',
    'random google 12',
  ]);
  assert.equal(new Set([...names([], 3, 2), ...names([], 3, 2)]).size, 10);
});
