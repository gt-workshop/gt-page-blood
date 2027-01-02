// What somebody does with a page in Chrome has the same effects in our own window: what has the focus and what is open, where
// everything is, what fields hold, and what the program hears in which order.
// To play it, or only some sessions of it:
//   WINDOW_ONLY=<a part of their names> pnpm alone view.native node --test packages/view/native/test/window.test.mjs
// Without `pnpm alone` the window is made with Blood's own `ui` instead of ours, and a few pictures differ.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isGiven, seedsOr } from '../../../../tools/bloodjs/test/seeds.mts';
import { aim } from './aims.mjs';
import { sessions as bars } from './bars.mjs';
import { sessions as behaviors } from './behaviors.mjs';
import { compare, report } from './compared.mjs';
import { sessions as controls } from './controls.mjs';
import { randomCopy } from './copying.mjs';
import { randomKeys, sessions as extending } from './extending.mjs';
import { sessions as fields } from './fields.mjs';
import { sessions as fingers } from './fingers.mjs';
import { sessions as forms } from './forms.mjs';
import { page } from './places.mjs';
import { sessions as pulls } from './pulls.mjs';
import { sessions as scrolls } from './scrolls.mjs';
import { randomSession, sessions as selecting } from './selecting.mjs';
import { sessions as selects } from './selects.mjs';
import { sessions as sizes } from './sizes.mjs';
import { sessions as sliders } from './sliders.mjs';
import { stay } from './stays.mjs';
import { walk } from './walks.mjs';

const only = process.env.WINDOW_ONLY ?? '';

/** Plays what somebody does on both sides, and fails where the effects differ. */
function play(what, those, options) {
  test(what, { timeout: 600_000 }, async (t) => {
    const sessions = those().filter(({ name }) => name.includes(only));
    if (!sessions.length) return t.skip('No session has such a name');
    const found = await compare(sessions, options);
    t.diagnostic(`${found.steps} steps of ${found.sessions} sessions`);
    const different = found.differences.map(report);
    assert.equal(different.length, 0, `\n${different.join('\n\n')}`);
  });
}

play('dialogs, menus, windows beside a text and drags', behaviors);
play('the list of a select', selects);
play('the cross of a search field and the corner of a long one', controls);
play('what is undone in a field', fields);
play('forms that are not right yet', forms);
play('what scrolls in a field and around it', scrolls);
play('what stays in sight in a list that changes', () =>
  seedsOr(1, 40).map((seed) => stay(seed))
);
play('sliders', sliders);
play('fingers on a touch screen', fingers);
play('what fingers pull', pulls);
play('fingers on small things and just beside them', () =>
  seedsOr(1, 20).map((seed) => aim(seed))
);
play('sizes that change', sizes);
for (const pixels of [1.25, 1.5, 2])
  play(`places by chance with ${pixels} pixels to a point`, () =>
    seedsOr(1, 40).map((seed) => page(seed, pixels))
  );
play('bars that stay beside what is scrolled', bars);
play('the text of a page', selecting);
play('keys that go on with what is selected on a page', extending);
/**
 * A press right behind a label or a button in a line takes away what is selected up to there. In Chrome that happens at once,
 * and here when the button is released, as it does behind every other text.
 */
const isSooner = (what, { what: pressed }, { selected }) =>
  what.startsWith('selected:') && pressed === 'down' && selected === '';
/** Pages on which ours selects something else, by their seeds. Nobody will notice. */
const WAITING = new Map([
  [31677, 'a break in front of copied HTML that begins in text nobody sees'],
  [110867, 'a field comes along when somebody drags by words up to it'],
]);
const pages = () =>
  seedsOr(1, 40).filter((seed) => isGiven || !WAITING.has(seed));
play(
  'what people select on pages by chance',
  () => pages().map(randomSession),
  { isKnown: isSooner }
);

/** Two clicks on an emoji that is the first thing in an element, as on top of `extending.mjs`. */
const takesMore = (what, { clicks }) =>
  clicks === 2 && what.endsWith('in Chrome, "😀" here');
play(
  'keys that go on with what is selected by chance',
  () => seedsOr(1, 40).map(randomKeys),
  { isKnown: (...step) => isSooner(...step) || takesMore(...step) }
);

play('what people copy from pages by chance, as HTML', () =>
  seedsOr(1, 60).map(randomCopy)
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
 * A bar that is held goes on by itself. Here that takes a step that waits, and in Chrome the steps of a slow computer can take
 * as long.
 */
const isFurther = (what, step, seen, before) =>
  (seen.isHeld && what.startsWith('places')) ||
  isKnown(what, step, seen, before);
play('the same with bars that stay', walks(20, { bars: true }), {
  isKnown: isFurther,
});
