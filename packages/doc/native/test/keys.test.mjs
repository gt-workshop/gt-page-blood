// Presses keys at random in the original's view, in Chrome, and plays the same once more with our rules, which are told
// where Chrome has the text. Everything has to be the same after every key: the document, the selection and the marks.
import { test } from 'node:test';
import { schema, state } from '../../test/original.mjs';
import { keyOf, press } from '../../../typing/test/keys.mjs';
import { Chance } from '../../test/random.mjs';
import { start } from '../../web/test/browsers.mjs';
import { bundle } from './build.mjs';
import { randomKey } from './keys.mjs';
import { open, playAgain, sessionsOf } from './sessions.mjs';

/** The only keys to press, if KEYS says so. */
const only = process.env.KEYS?.split(',');
const STEPS = 30;

/**
 * Whether ours does on purpose what Chrome doesn't for a key. Where Control-K joins two blocks, Chrome loses pictures, gives the
 * text that comes along the size that it had, and makes a space of each end of a line in it. It also has rules of its own for
 * what is left of several blocks that are selected. Ours joins them as Backspace does.
 */
function isOdd(key, { doc, selection }) {
  if (key !== 'Control+k') return false;
  if (selection.type !== 'text') return true;
  const all = schema.nodeFromJSON(doc);
  const { $from, $to } = state.Selection.fromJSON(all, selection);
  if (!$from.sameParent($to)) return true;
  if ($from.pos < $to.pos || $to.parentOffset < $to.parent.content.size)
    return false;
  let next;
  all.nodesBetween($to.after(), all.content.size, (node, pos) => {
    if (pos >= $to.after() && (node.isTextblock || node.isLeaf)) next ??= node;
    return !next;
  });
  if (!next || next.type.name === 'horizontal_rule') return false;
  return !next.sameMarkup($to.parent) || /[\n\ufffc]/.test(textOf(next));
}
const textOf = (node) =>
  node.textBetween(0, node.content.size, '\ufffc', '\ufffc');

/** What somebody did to a document, and what Chrome had before each step. */
async function record(browser, script, own) {
  const c = new Chance(own);
  const { page, devtools } = await open(browser, script, own, c);
  const steps = [];
  for (let i = 0; i < STEPS; i++) {
    const step = await page.evaluate(() => globalThis.tests.look());
    steps.push(step);
    if (c.is(0.15))
      step.set = await page.evaluate(
        (own) => globalThis.tests.select(own),
        c.below(2 ** 32)
      );
    else {
      let key = only ? c.pick(only) : randomKey(c);
      if (isOdd(key, step)) key = 'ArrowRight';
      step.key = keyOf(key);
      await press(page, devtools, step.key);
    }
  }
  steps.push(await page.evaluate(() => globalThis.tests.look()));
  await page.close();
  return steps;
}

test('keys at random', { timeout: 600_000 }, async () => {
  const [script, browser] = await Promise.all([
    bundle('person.mjs'),
    start('chrome'),
  ]);
  playAgain(await sessionsOf((own) => record(browser, script, own)));
});
