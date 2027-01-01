// What the program shows, and what somebody does, in the form that both players take.

/** An element. Those that are deeper than the one before it are inside of it. */
export const line = (depth, tag, more = {}) => ({
  depth,
  tag,
  key: '',
  name: '',
  class: '',
  text: '',
  raw: false,
  given: [],
  style: [],
  hears: [],
  behavior: 'None',
  kept: false,
  tells: true,
  ...more,
});
/** An element that goes by a name everywhere. */
export const named = (depth, tag, name, { given = [], ...more } = {}) =>
  line(depth, tag, {
    key: name,
    name,
    given: [['id', name], ...given],
    ...more,
  });

const HELD = { shift: false, ctrl: false, alt: false, meta: false };
export const show = (...lines) => ({ kind: 'show', lines: lines.flat() });
/** The program shows something else and asks for something in the same moment. */
export const swap = (lines, want) => ({ kind: 'swap', lines, want });
export const ask = ($, _0) => ({
  kind: 'ask',
  want: typeof _0 === 'string' ? { $, _0 } : { $, ..._0 },
});
/** Presses a key such as `Shift+Tab`. */
export function key(name, phase = 'press') {
  const parts = name === '+' ? ['+'] : name.split('+');
  const step = { kind: 'key', key: parts.pop(), ...HELD, phase };
  for (const part of parts)
    step[{ Shift: 'shift', Control: 'ctrl', Alt: 'alt', Meta: 'meta' }[part]] =
      true;
  return step;
}
/**
 * What the mouse does at a point, counted from an element or, without one, from the window. A `press` is `down` and `up` at once,
 * for what goes on while a button is held: Chrome counts that time, and a busy computer takes too much of it between two steps.
 */
export const mouse = (what, at, x, y, more = {}) => ({
  kind: 'mouse',
  what,
  at,
  x,
  y,
  button: 0,
  clicks: 1,
  ...HELD,
  ...more,
});
export const click = (at, x = 5, y = 5, more = {}) => [
  mouse('down', at, x, y, more),
  mouse('up', at, x, y, more),
];
export const wheel = (x, y) => ({ kind: 'wheel', x, y });
/**
 * What a finger does at such a point, so many milliseconds after the step before it: it comes `down`, goes on with a `move`,
 * and leaves with `up`.
 */
export const touch = (what, at, x, y, { finger = 0, ms = 10 } = {}) => ({
  kind: 'touch',
  ...{ what, at, x, y, finger, ms },
});
/**
 * A finger that stays for so long and leaves again, all in one step. In Chrome that time really passes, and it has to notice after
 * 650 ms that the finger is still there. A busy computer can be late with that, so the finger stays much longer.
 */
export const hold = (at, x = 5, y = 5, ms = 1600) => [
  touch('hold', at, x, y, { ms }),
];
/** Each tap comes long enough after the one before it to be the first of its own. */
export const tap = (at, x = 5, y = 5, { ms = 600 } = {}) => [
  touch('down', at, x, y, { ms }),
  touch('up', at, x, y, { ms: 40 }),
];
/** The steps of a finger to these parts of the way from one point to another. Each takes 10 milliseconds. */
const moves = (at, from, to, parts) =>
  parts.map((part) => ({
    ...touch(
      'move',
      at,
      ...from.map((start, i) => start + (to[i] - start) * part)
    ),
    isMoving: true,
  }));
/**
 * A finger that goes from one point to another, and rests there before it leaves. What it scrolls is only compared after that,
 * because the app guesses ahead for each picture and Chrome on a Mac doesn't. So the last step is a quarter of a point.
 */
export const pull = (at, from, to) => {
  const far = Math.hypot(...from.map((start, i) => to[i] - start));
  const parts = [1, 2, 3, 4, 5, 6, 7].map((n) => n / 8);
  return [
    touch('down', at, ...from, { ms: 600 }),
    ...moves(at, from, to, [...parts, 1 - 0.25 / far, 1]),
    touch('up', at, ...to, { ms: 200 }),
  ];
};
/** A finger that leaves as fast as it was, so that what it scrolls slides on. */
export const flick = (at, from, to) => [
  touch('down', at, ...from, { ms: 600 }),
  ...moves(at, from, to, [0.2, 0.4, 0.6, 0.8, 1]),
  { ...touch('up', at, ...to), isMoving: true },
];
export const wait = (ms) => ({ kind: 'wait', ms });
/**
 * Something from the Edit menu: `SelectAll`, or `Copy` with what is selected on the page. The mouse is anywhere after that, and
 * nothing is selected any more in Chrome.
 */
export const edit = (action) => ({ kind: 'edit', action });
export const resize = (width, height) => ({ kind: 'resize', width, height });
/** Compares what both show, pixel by pixel. That is for pages without any text. */
export const picture = { kind: 'picture' };
/** Somebody works in another window, and comes back. Only our own window can play this. */
export const away = { kind: 'away' };
export const back = { kind: 'return' };

/** Our own fonts, and no looks of the system, as on the screens of the app. */
export const CSS = `
  html, body { margin: 0 }
  body { font: 16px/20px 'Katagami Text'; color: #000; background: #fff }
  button, input, textarea, select { font: inherit; color: inherit; border: 1px solid #888; padding: 2px 6px; margin: 0; background: #fff; border-radius: 0 }
  button, input { display: block }
  button { text-align: center }
  input { width: 150px }
  input[type='checkbox'], input[type='radio'] { appearance: none; width: 16px; height: 16px; padding: 0; margin: 0 }
  textarea { resize: none; display: block; width: 200px; height: 64px }
  label { display: block }
  .row { display: flex; gap: 8px; padding: 4px }
  .scroll { height: 100px; overflow: auto }
  .high { height: 300px }
`;
export const session = (steps, { css = '', ...more } = {}) => ({
  css: CSS + css,
  width: 600,
  height: 500,
  steps: steps.flat(),
  ...more,
});
