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

/** What an input method could do next. Nothing is left of a text that somebody gives up. */
function randomText(c, isComposing) {
  const done = isComposing ? c.is(0.35) : c.is(0.1);
  const text = isComposing && !done && c.is(0.15) ? '' : c.pick(TEXTS);
  const edges = [...new Intl.Segmenter().segment(text)].map((s) => s.index);
  edges.push(text.length);
  const ends = c.is(0.6) ? [text.length] : [c.pick(edges), c.pick(edges)];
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
  const steps = [];
  let isComposing = false;
  for (let i = 0; i < STEPS; i++) {
    const step = await page.evaluate(() => globalThis.tests.look());
    steps.push(step);
    // With a node selected, Chrome writes behind the text before it. Ours takes its place, as typing does.
    if (!isComposing && (step.selection.type === 'node' || c.is(0.25)))
      step.set = await page.evaluate(
        (own) => globalThis.tests.select(own, true),
        c.below(2 ** 32)
      );
    else if (!isComposing && c.is(0.4)) {
      const key = c.pick(KEYS);
      step.key = press(key);
      await pressIn(page, devtools, key);
    } else {
      step.composed = randomText(c, isComposing);
      await compose(devtools, step.composed);
      isComposing = !step.composed.done && step.composed.text !== '';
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
