// What somebody does with components, as messages to the program alone: it has to know where each component is after every
// edit, never to keep controls that are out of date, and to draw and to ask for the same natively as in JavaScript.
// `controls.test.mjs` compares the same program with the original.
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
  ...['jump', 'renew'],
];
const blocks = (source) =>
  original.read(source, 'mdx').content ?? [{ type: 'paragraph' }];
/** Blocks with a component, a paragraph with one in a line, or a heading that a card can lead to. */
const randomBlocks = (c) =>
  blocks(
    c.pick([
      ...Array(7).fill(() => randomComponent(c)),
      () => `a ${randomComponent(c, 'Note')} b`,
      () => '# a',
      () => '# a',
    ])()
  );
/** A document, in some with a card that leads to a heading, which comes and goes. */
function randomDocument(c) {
  const [content] = randomPage(c);
  if (c.is(0.3))
    content.content.unshift(...blocks('<Card title="a" href="#a" />'));
  return content;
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
    const content = randomDocument(c);
    // The first time that components come near only loads the controls.
    const acts = [
      ...['near', 'near'].map((act) => ({ ...randomAct(c), act })),
      ...Array.from({ length: 25 }, () => randomAct(c)),
    ];
    let first;
    const compare = (answer) => {
      for (const [at, { wrong, stale }] of answer.entries()) {
        assert.deepEqual(wrong, [], `a component is elsewhere after ${at}`);
        assert.ok(!stale, `controls are out of date after ${at}`);
      }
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
