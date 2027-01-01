// Scenes that chance makes up, without a browser.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { explore, known, randomScene, recipe } from '../random.mjs';

test('a number always gives the same scene', () => {
  const told = (number) => {
    const scene = randomScene(number);
    return [...recipe(scene, []), JSON.stringify(scene.stored)];
  };
  assert.deepEqual(told(7), told(7));
  assert.notDeepEqual(told(7), told(8));
});

test('only what is needed to see a difference remains', async () => {
  const numbers = Array.from({ length: 20 }, (_, i) => i + 1);
  const scene = randomScene(7).with({
    blocks: numbers,
    steps: numbers.map((name) => ({ name })),
  });
  let plays = 0;
  /** The two differ from step 15 on, if step 13 came before it and there is block 7. */
  async function playBoth({ blocks, steps }) {
    plays++;
    const names = steps.map(({ name }) => name);
    const at = names.indexOf(15) + 1;
    const captures = ['at first', ...names].map((name) => ({ name }));
    const isOdd = at && names.includes(13) && blocks.includes(7);
    return { both: [{ captures }, { captures }], at: isOdd ? at : undefined };
  }
  const found = await explore(scene, playBoth);
  assert.deepEqual(found.scene.blocks, [7]);
  assert.deepEqual(
    found.scene.steps.map(({ name }) => name),
    [13, 15]
  );
  for (const { captures } of found.both) assert.equal(captures.length, 3);
  assert.ok(plays < 20, `${plays} plays`);
});

test('one step remains of a scene that always differs after the first one', async () => {
  const scene = randomScene(8);
  const { scene: shortest } = await explore(scene, async ({ steps }) => {
    const captures = Array.from({ length: steps.length + 1 }, () => ({}));
    return {
      both: [{ captures }, { captures }],
      at: steps.length ? 1 : undefined,
    };
  });
  assert.equal(shortest.steps.length, 1);
  assert.equal(shortest.blocks.length, 0);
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

test('what chance finds again and again is known, and nothing else', () => {
  const bar = (sign, top) =>
    `    ${sign} section.linkbar … style="left: 365.14px; top: ${top}px;"`;
  const scroll = (sign, top) =>
    `    ${sign} div.scroll-page (scrolled)="0, ${top}"`;
  const isKnown = (steps, ...said) =>
    Boolean(known({ steps: steps.map((name) => ({ name })) }, [{ said }]));
  const picture = '  picture       9 pixels differ, from 1, 2 to 3, 4';

  const jumped = [picture, '  page  in div.app', scroll('-', 0)];
  assert.ok(isKnown(['a note', 'anything'], ...jumped, scroll('+', 153)));
  assert.ok(!isKnown(['anything'], ...jumped, scroll('+', 153)));
  assert.ok(!isKnown(['a note'], ...jumped, '    + p "Another text"'));
  assert.ok(!isKnown(['a note'], picture));

  assert.ok(isKnown(['type "a"'], picture, bar('-', 412.3), bar('+', 413.07)));
  assert.ok(!isKnown(['type "a"'], bar('-', 412.3), bar('+', 413.4)));
  assert.ok(!isKnown(['type "a"'], bar('-', 412.3)));
});
