// What somebody does with components, as messages to the program alone: it has to know where each component is after every
// edit, and a native program has to draw and to ask for the same as JavaScript. `controls.test.mjs` compares the same
// program with the original.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { both } from '../../../../library/test/both.mjs';
import {
  randomComponent,
  randomLabel,
} from '../../../../doc/markdown/test/components.mjs';
import * as original from '../../../../doc/markdown/test/original.mjs';
import { Chance, seed } from '../../../../markdown/test/random.mjs';
import { KEYS, LINES, randomPage } from './deeds.mjs';
import { packages, source } from './source.mjs';

const [ask, askNatively] = await both(source, packages);
const OFTEN = process.env.SEED ? 1 : 80 * Number(process.env.TIMES ?? 1);

const ACTS = [
  ...Array(8).fill('use'),
  ...['near', 'near', 'key', 'key', 'button', 'undo', 'undo', 'redo', 'delete'],
  ...['type', 'type', 'select', 'select', 'node', 'replace', 'insert', 'tag'],
];
/** Blocks with a component, or a paragraph with one in a line. */
function randomBlocks(c) {
  const made = original.read(
    c.is(0.8) ? randomComponent(c) : `a ${randomComponent(c, 'Note')} b`,
    'mdx'
  );
  return made.content ?? [{ type: 'paragraph' }];
}
const randomAct = (c) => ({
  act: c.pick(ACTS),
  text: c.pick([
    () => randomLabel(c),
    () => c.pick(LINES),
    () => randomComponent(c).toWellFormed(),
  ])(),
  key: c.pick(KEYS),
  at: c.below(1_000_001),
  to: c.below(1_000_001),
  nth: c.below(1000),
  content: randomBlocks(c),
});

test('sessions with components', () => {
  for (let i = 0; i < OFTEN; i++) {
    const own = (seed + i * 7919) >>> 0;
    const c = new Chance(own);
    const [content] = randomPage(c);
    const acts = [
      { ...randomAct(c), act: 'near' },
      ...Array.from({ length: 25 }, () => randomAct(c)),
    ];
    let first;
    const compare = (answer) => {
      for (const [at, { wrong }] of answer.entries())
        assert.deepEqual(wrong, [], `a component is elsewhere after ${at}`);
      first ??= answer;
      assert.deepEqual(answer, first);
      return true;
    };
    // JavaScript can cut a character like 😀 into two, which a native text can't.
    const question = [content, acts].map((part) =>
      JSON.stringify(part).replace(/[\u{10000}-\u{10ffff}]/gu, '…')
    );
    ask(question, true, `SEED=${own}`, true, compare);
  }
});
test('the same natively', askNatively);
