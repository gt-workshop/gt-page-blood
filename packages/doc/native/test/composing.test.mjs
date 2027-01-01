// Writes at random with an input method in the original's view, in Chrome, and plays the same once more with our rules. After
// each step everything has to be the same: the document, what the page shows as selected, and the marks of the next text.
import { test } from 'node:test';
import { keyHere, keyOf, press } from '../../../typing/test/keys.mjs';
import { schema, state } from '../../test/original.mjs';
import { Chance } from '../../test/random.mjs';
import { start } from '../../web/test/browsers.mjs';
import { bundle } from './build.mjs';
import { isOdd } from './odd.mjs';
import { open, playAgain, sessionsOf } from './sessions.mjs';

const TEXTS = [
  '´',
  'に',
  'にほ',
  'にほん',
  '日本',
  '한',
  '하',
  'ㅎ',
  'nǐ hǎo',
  '😀',
  'a',
];
const KEYS = [
  'x',
  ' ',
  'Backspace',
  'ArrowLeft',
  'Shift+ArrowRight',
  'Enter',
  'Meta+z',
  'Meta+b',
];
const STEPS = 15;

const selected = ({ doc, selection }) =>
  state.Selection.fromJSON(schema.nodeFromJSON(doc), selection);
/** The nodes that a position is in, from a depth on. */
const around = ($pos, from = 1) =>
  Array.from({ length: $pos.depth - from + 1 }, (_, i) => $pos.node(from + i));
/** Whether what is selected goes from one block into another, or into a component in a line or out of it. */
const isSpread = (step) => {
  const { $from, $to } = selected(step);
  return !$from.sameParent($to);
};
const isComponent = (node) => node?.type.name === 'mdx_span';
const isCell = (node) => node.type.name === 'google_cell';
const isBreak = (node) => node.type.name === 'hard_break';

/**
 * Whether Chrome does something odd when a text takes the place of what is selected. Ours does the same as for a letter that
 * somebody types. Nobody can see the place in a component that has no text, and Chrome can write next to it. It writes behind
 * the text before a selected node. It can drop the first of several blocks if that is selected from its start. Of several
 * cells in a table it empties each, and writes into the second one. What is written from a component in a line to something
 * outside of it can go into a second component inside of the first. And when a text with marks starts a line and goes with
 * only some of what follows, the next text comes behind the first one instead of taking its place.
 */
function isOddOver(step) {
  if (step.selection.type !== 'text') return true;
  const { $from, $to, from, to } = selected(step);
  const isInEmpty = (at) => isComponent(at.parent) && !at.parent.childCount;
  if ([$from, $to].some(isInEmpty)) return true;
  if (from === to) return false;
  const [before, first, next] = [
    $from.nodeBefore,
    $from.nodeAfter,
    $to.nodeAfter,
  ];
  if (isSpread(step)) {
    const shared = $from.sharedDepth(to) + 1;
    return (
      !$from.parentOffset ||
      [before, $from.parent, $to.parent].some(isComponent) ||
      [$from, $to].some((at) => around(at, shared).some(isCell))
    );
  }
  const isPart = to - from > first.nodeSize && next && !isBreak(next);
  return (
    isComponent(first) || (!before?.isText && first.marks.length > 0 && isPart)
  );
}

/**
 * Whether what an input method writes now will be all that has its marks, at the start of a line or with several of them, or
 * all that is in a block of code. Chrome puts a text with a space in anew instead of changing the letters that were there, and
 * then it can go into the element of the text beside it, or get lost in code. ProseMirror draws it again, so the next one
 * comes behind it. Ours always takes its place.
 */
function isAlone(step) {
  const { from, to, $from } = selected(step);
  const [parent, first] = [$from.parent, $from.nodeAfter];
  if (parent.type.spec.code) return to - from >= parent.content.size;
  const isWhole = !$from.textOffset && to - from >= first?.nodeSize;
  const marks = step.marks ?? (isWhole ? first.marks : []);
  return marks.length > ($from.nodeBefore?.isText ? 1 : 0);
}
/**
 * Whether Chrome leaves something else than it should when somebody gives up an unfinished text. One that is all of a
 * component stays in there. With one that is all of a cell the whole table can go, and with any in a table that has a row
 * without a cell, which only chance makes.
 */
function isLeftWrong(step, last) {
  const { $from } = selected(step);
  const isAll = $from.parent.content.size === last.text.length;
  const hasEmptyRow = ({ type, content }) =>
    type.name === 'google_table' && content.content.some((r) => !r.childCount);
  return (
    (isAll && (isComponent($from.parent) || isCell($from.node(-1)))) ||
    around($from).some(hasEmptyRow)
  );
}

/**
 * What an input method could do next after its last text, which is empty when there is none. Nothing is left of a text that
 * somebody gives up, which the original leaves partly there if a part of it is selected. When a text has changed, the cursor
 * is at its end, or a part is selected: ProseMirror thinks that Chrome is wrong about some other places and puts it at the
 * end, and so it does for the first text with marks that somebody has chosen for it. Ours goes where the input method says.
 * A text that comes at once, such as an emoji from the list, never takes the place of several blocks. Chrome can lose what is
 * left of the last one then, give it the size of a heading, or take lists apart, and ours does the same as otherwise.
 */
function randomText(c, step, texts, last) {
  const hasMarks = step.marks !== null;
  const done = last.text ? c.is(0.35) : !isSpread(step) && c.is(0.1);
  const isSame = last.text && c.is(0.2);
  const isGivenUp = last.text && !done && !isSame && c.is(0.2);
  if (isGivenUp && last.from === last.to && !isLeftWrong(step, last))
    return { text: '', from: 0, to: 0, done };
  const text = isSame ? last.text : c.pick(texts);
  const edges = [...new Intl.Segmenter().segment(text)].map((s) => s.index);
  edges.push(text.length);
  let ends = c.is(0.6) ? [text.length] : [c.pick(edges), c.pick(edges)];
  if (!isSame && (ends[0] === ends[1] || (!last.text && hasMarks)))
    ends = [text.length];
  return { text, from: Math.min(...ends), to: Math.max(...ends), done };
}
const compose = (devtools, { text, from, to, done }) =>
  done
    ? devtools.send('Input.insertText', { text })
    : devtools.send('Input.imeSetComposition', {
        text,
        selectionStart: from,
        selectionEnd: to,
      });

/** What somebody did to a document, and what Chrome had before each step. */
async function record(browser, script, own, hasTables) {
  const c = new Chance(own);
  const { page, devtools } = await open(browser, script, own, c, hasTables);
  await page.evaluate(() => globalThis.tests.simplify());
  const steps = [];
  const none = { text: '', from: 0, to: 0 };
  let [last, texts] = [none, TEXTS];
  for (let i = 0; i < STEPS; i++) {
    const step = await page.evaluate(() => globalThis.tests.look());
    steps.push(step);
    const leaves = !last.text && (isOddOver(step) || c.is(0.25));
    const key = !last.text && !leaves && c.is(0.4) && c.pick(KEYS);
    if (leaves || (key && isOdd(key, step)))
      step.set = await page.evaluate(
        (own) => globalThis.tests.select(own, true),
        c.below(2 ** 32)
      );
    else if (key) {
      step.key = keyOf(keyHere(key));
      await press(page, devtools, step.key);
    } else {
      if (!last.text)
        texts = isAlone(step) ? TEXTS.filter((t) => !t.includes(' ')) : TEXTS;
      step.composed = randomText(c, step, texts, last);
      await compose(devtools, step.composed);
      last = step.composed.done ? none : step.composed;
    }
  }
  steps.push(await page.evaluate(() => globalThis.tests.look()));
  await page.close();
  return steps;
}

for (const where of ['', ' in tables'])
  test(`an input method at random${where}`, { timeout: 600_000 }, async () => {
    const [script, browser] = await Promise.all([
      bundle('person.mjs'),
      start('chrome'),
    ]);
    playAgain(
      await sessionsOf((own) => record(browser, script, own, Boolean(where)))
    );
  });
