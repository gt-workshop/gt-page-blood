// Writes at random with an input method in the original's view, in Chrome, and plays the same once more with our rules. After
// each step everything has to be the same: the document, what the page shows as selected, and the marks of the next text.
import { test } from 'node:test';
import { Chance } from '../../test/random.mjs';
import { start } from '../../web/test/browsers.mjs';
import { bundle } from './build.mjs';
import { press, pressIn } from './keys.mjs';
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
const STEPS = 30;
/**
 * In the original, the second version of a text takes these from everything that they are on, because the page can't say
 * them. Ours keeps them.
 */
const UNSAID = [
  'google_insert',
  'google_delete',
  'google_comment',
  'mdx_inline',
];

/**
 * What an input method could do next after its last text, which is empty when there is none. Nothing is left of a text that
 * somebody gives up. When a text has changed, the cursor is at its end, or a part is selected: ProseMirror thinks that Chrome
 * is wrong about some other places and puts it at the end, and so it does for the first text with marks that somebody has
 * chosen for it. Ours goes where the input method says.
 */
function randomText(c, last, hasMarks) {
  const done = c.is(last ? 0.35 : 0.1);
  const isSame = last && c.is(0.2);
  const isGivenUp = last && !done && !isSame && c.is(0.2);
  const text = isSame ? last : isGivenUp ? '' : c.pick(TEXTS);
  const edges = [...new Intl.Segmenter().segment(text)].map((s) => s.index);
  edges.push(text.length);
  let ends = c.is(0.6) ? [text.length] : [c.pick(edges), c.pick(edges)];
  if (!isSame && (ends[0] === ends[1] || (!last && hasMarks)))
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
async function record(browser, script, own) {
  const c = new Chance(own);
  const { page, devtools } = await open(browser, script, own, c);
  await page.evaluate((names) => globalThis.tests.forget(...names), UNSAID);
  const steps = [];
  let last = '';
  for (let i = 0; i < STEPS; i++) {
    const step = await page.evaluate(() => globalThis.tests.look());
    steps.push(step);
    // With a node selected, Chrome writes behind the text before it. Ours takes its place, as typing does.
    if (!last && (step.selection.type === 'node' || c.is(0.25)))
      step.set = await page.evaluate(
        (own) => globalThis.tests.select(own, true),
        c.below(2 ** 32)
      );
    else if (!last && c.is(0.4)) {
      const key = c.pick(KEYS);
      step.key = press(key);
      await pressIn(page, devtools, key);
    } else {
      step.composed = randomText(c, last, step.marks !== null);
      await compose(devtools, step.composed);
      last = step.composed.done ? '' : step.composed.text;
    }
  }
  steps.push(await page.evaluate(() => globalThis.tests.look()));
  await page.close();
  return steps;
}

test('an input method at random', { timeout: 600_000 }, async () => {
  const [script, browser] = await Promise.all([
    bundle('person.mjs'),
    start('chrome'),
  ]);
  playAgain(await sessionsOf((own) => record(browser, script, own)));
});
