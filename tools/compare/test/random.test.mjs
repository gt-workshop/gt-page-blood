// Scenes that chance makes up, without a browser.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { explore, randomScene, recipe } from '../random.mjs';

test('a number always gives the same scene', () => {
  const told = (number) => {
    const scene = randomScene(number);
    return [...recipe(scene, []), JSON.stringify(scene.stored)];
  };
  assert.deepEqual(told(7), told(7));
  assert.notDeepEqual(told(7), told(8));
});

test('only what is needed to see a difference remains', async () => {
  const scene = randomScene(7).with({
    blocks: ['a', 'b', 'c'],
    steps: ['one', 'two', 'three', 'four', 'five'].map((name) => ({ name })),
  });
  let plays = 0;
  /** The two differ from the step "three" on, if "one" came before it and there is the block "b". */
  async function playBoth({ blocks, steps }) {
    plays++;
    const names = steps.map(({ name }) => name);
    const at = names.indexOf('three') + 1;
    const captures = ['at first', ...names].map((name) => ({ name }));
    const isOdd = at && names[0] === 'one' && blocks.includes('b');
    return { both: [{ captures }, { captures }], at: isOdd ? at : undefined };
  }
  const found = await explore(scene, playBoth);
  assert.deepEqual(found.scene.blocks, ['b']);
  assert.deepEqual(
    found.scene.steps.map(({ name }) => name),
    ['one', 'three']
  );
  for (const { captures } of found.both) assert.equal(captures.length, 3);
  assert.ok(plays < 10);
});

test('what differs only at one exact time doesn’t count', async () => {
  const scene = randomScene(7).with({ blocks: [], steps: [{ name: 'one' }] });
  const captures = [{ name: 'at first' }, { name: 'one' }];
  const pauses = [];
  /** The two differ in their second moment, unless it comes a little later. */
  const playBoth = (isAlways) => async (one) => {
    const waited = [];
    await one.with({ steps: [{ act: () => {} }] }).play({
      capture: async () => {},
      wait: async (ms) => waited.push(ms),
    });
    pauses.push(waited[0]);
    const isOdd = isAlways || waited[0] === pauses[0];
    return { both: [{ captures }, { captures }], at: isOdd ? 1 : undefined };
  };
  assert.ok(!(await explore(scene, playBoth(false))).isOdd);
  assert.equal(new Set(pauses).size, 2);
  assert.ok((await explore(scene, playBoth(true))).isOdd);
});
