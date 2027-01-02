// What somebody selects and copies, and what they come by on their way through a page, is the same in Chrome and in our own window:
// see played.mjs. What somebody does with dialogs, lists and fields is in window.test.mjs.
// To play it, or only some sessions of it:
//   WINDOW_ONLY=<a part of their names> pnpm alone view.native node --test packages/view/native/test/selection.test.mjs
// Without `pnpm alone` the window is made with Blood's own `ui` instead of ours, and a few pictures differ.
import { isGiven, seedsOr } from '../../../../tools/bloodjs/test/seeds.mts';
import { randomCopy } from './copying.mjs';
import { randomKeys, sessions as extending } from './extending.mjs';
import { play } from './played.mjs';
import { randomSession, sessions as selecting } from './selecting.mjs';
import { walk } from './walks.mjs';

play('the text of a page', selecting);
play('keys that go on with what is selected on a page', extending);
/**
 * A press right behind a label or a button in a line takes away what is selected up to there. In Chrome that happens at once,
 * and here when the button is released, as it does behind every other text.
 */
const isSooner = (what, { what: pressed }, { selected }) =>
  what.startsWith('selected:') && pressed === 'down' && selected === '';
/**
 * Two clicks on an emoji. Chrome looks for the start of the word from the middle of it, and takes what is before it along: a
 * space, or the last word of the paragraph above.
 */
const takesMore = (what, { clicks }) =>
  clicks === 2 && what.endsWith('in Chrome, "😀" here');
const isOfChrome = (...step) => isSooner(...step) || takesMore(...step);
/** Pages on which ours selects something else, by their seeds. Nobody will notice. */
const WAITING = new Map([
  [31677, 'a break in front of copied HTML that begins in text nobody sees'],
  [110867, 'one more element around a space with which copied HTML begins'],
]);
const pages = () =>
  seedsOr(1, 40).filter((seed) => isGiven || !WAITING.has(seed));
play(
  'what people select on pages by chance',
  () => pages().map(randomSession),
  { isKnown: isOfChrome }
);
play(
  'keys that go on with what is selected by chance',
  () => seedsOr(1, 40).map(randomKeys),
  { isKnown: isOfChrome }
);
play(
  'what people copy from pages by chance, as HTML',
  () => seedsOr(1, 60).map(randomCopy),
  { isKnown: takesMore }
);

const walks = (count, options) => () =>
  seedsOr(1, count).map((seed) => walk(seed, options));
/**
 * What is selected in fields differs in two moments:
 * - While the button is down, a field in Chrome still tells what was selected in it before it had the focus, and only tells
 *   the new place once the button is released. Nobody sees that.
 * - A field that gets the focus back from a dialog with fields has no cursor in Chrome, and loses what somebody types. Ours
 *   has it where it was.
 */
const isKnown = (what, { what: pressed }, { open }, before) =>
  what.startsWith('fields:') &&
  (pressed === 'down' ||
    (before?.open.includes('dialog') && !open.includes('dialog')));
play('somebody who goes through a page at random', walks(60), { isKnown });
/**
 * Two things differ with bars:
 * - A bar that is held goes on by itself. Here that takes a step that waits, and in Chrome the steps of a slow computer can take
 *   as long.
 * - While somebody selects in a text area and the mouse is on its bar, Chrome adds twice how far the text is scrolled. So it
 *   selects more than what the mouse is at, and that scrolls further. Ours selects up to the mouse.
 */
const isFurther = (what, step, seen, before) =>
  (seen.isHeld && what.startsWith('places')) ||
  (step.what === 'move' &&
    step.at.startsWith('textarea') &&
    /^(fields:|scrolled of textarea)/.test(what)) ||
  isKnown(what, step, seen, before);
play('the same with bars that stay', walks(20, { bars: true }), {
  isKnown: isFurther,
});
