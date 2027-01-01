// Writes at random with an input method in the original's view, in Chrome, and plays the same once more with our rules. After
// each step everything has to be the same: the document, what the page shows as selected, and the marks of the next text.
import { test } from 'node:test';
import { keyOf, press } from '../../../typing/test/keys.mjs';
import { schema, state } from '../../test/original.mjs';
import { Chance } from '../../test/random.mjs';
import { start } from '../../web/test/browsers.mjs';
import { bundle } from './build.mjs';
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

/**
 * Whether ours does on purpose what Chrome doesn't when a text takes the place of what is selected. With a node selected,
 * Chrome writes behind the text before it, and it drops the first of several blocks that is selected from its start if the
 * last one stands farther to the right. Ours does the same as for a letter that somebody types.
 */
function isOdd({ doc, selection }) {
  if (selection.type !== 'text') return true;
  const { $from, $to } = state.Selection.fromJSON(
    schema.nodeFromJSON(doc),
    selection
  );
  return $from.parentOffset === 0 && !$from.sameParent($to);
}

/**
 * What an input method could do next after its last text, which is empty when there is none. Nothing is left of a text that
 * somebody gives up, which the original leaves partly there if a part of it is selected. When a text has changed, the cursor
 * is at its end, or a part is selected: ProseMirror thinks that Chrome is wrong about some other places and puts it at the
 * end, and so it does for the first text with marks that somebody has chosen for it. Ours goes where the input method says.
 */
function randomText(c, last, hasMarks) {
  const done = c.is(last.text ? 0.35 : 0.1);
  const isSame = last.text && c.is(0.2);
  const isGivenUp = last.text && !done && !isSame && c.is(0.2);
  if (isGivenUp && last.from === last.to)
    return { text: '', from: 0, to: 0, done };
  const text = isSame ? last.text : c.pick(TEXTS);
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
  let last = none;
  for (let i = 0; i < STEPS; i++) {
    const step = await page.evaluate(() => globalThis.tests.look());
    steps.push(step);
    if (!last.text && (isOdd(step) || c.is(0.25)))
      step.set = await page.evaluate(
        (own) => globalThis.tests.select(own, true),
        c.below(2 ** 32)
      );
    else if (!last.text && c.is(0.4)) {
      const key = c.pick(KEYS);
      step.key = keyOf(key);
      await press(page, devtools, step.key);
    } else {
      step.composed = randomText(c, last, step.marks !== null);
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
