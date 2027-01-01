// What fingers do on a touch screen, as sessions with a name. None comes down less than ten points beside something else that
// could be meant, because Chrome takes that for a tap on it. `aims.mjs` has such taps.
import {
  flick,
  hold,
  key,
  mouse,
  named,
  pull,
  session,
  show,
  tap,
  touch,
  wait,
  wheel,
} from './pages.mjs';

const CSS = `
  button, input, textarea, a, p, label, summary { display: block; box-sizing: border-box; width: 300px; height: 40px; margin: 0 0 20px }
  input[type='checkbox'] { width: 40px; height: 40px }
  textarea { height: 100px }
  .low { height: 120px; overflow: auto }
  .high { height: 600px }
  .none { touch-action: none }
  .across { touch-action: pan-x }
  .along { touch-action: pan-y }
  .wide { width: 2000px }
  .row { margin: 0; touch-action: none }
  details, summary { display: block }
  summary { margin: 0 }
  summary::before { display: none }
  details:not([open]) > :not(summary) { display: none }
  [popover] { position: fixed; inset: auto; margin: 0; padding: 0; border: 0; background: #fff }
  [popover]:not(:popover-open) { display: none }
  :focus-visible { outline: 2px solid #00f }
`;
const HEARS = [
  ...['PointerEnter', 'PointerDown', 'PointerMove', 'PointerUp'],
  ...['PointerCancel', 'LostCapture', 'MouseMove', 'MouseDown'],
  ...['Click', 'DoubleClick', 'ContextMenu', 'Focus', 'Blur'],
];
const play = (name, lines, ...steps) =>
  session([show(lines), ...steps.flat()], { css: CSS, name, fingers: true });
/**
 * So many points too soon something can stop that slides for about 750. What is left of its way after the last picture gets
 * lost, and on a busy Mac of GitHub's, Chrome's last one comes up to a quarter of a second before the end. And our window leaves
 * out the last 5 ms of a finger, as Chromium does elsewhere. `packages/fingers/test` compares how fast something slides.
 */
const LOST = 50;
/** A tap that belongs to the one before it. */
const again = (at, x, y) => tap(at, x, y, { ms: 100 });

const button = (name, { depth = 0, ...more } = {}) =>
  named(depth, 'button', name, { text: name, hears: HEARS, ...more });
/** Chrome also says that the second tap in a field asks for a menu, and then opens none. */
const field = (name, value, { tag = 'input', depth = 0, hears = [] } = {}) =>
  named(depth, tag, name, {
    hears: [
      ...HEARS.filter((kind) => kind !== 'ContextMenu'),
      ...['Input', 'Change', ...hears],
    ],
    given: [['value', value]],
  });
const link = (name) =>
  named(0, 'a', name, {
    text: 'A link',
    given: [['href', '#nowhere']],
    hears: HEARS,
  });
const block = (depth, name, className, more = {}) =>
  named(depth, 'div', name, { class: className, ...more });

const WORDS = 'one two three four';
const taps = () => [
  play(
    'taps on buttons',
    [
      button('first'),
      button('second'),
      button('off', { given: [['disabled', '']] }),
      button('kept', { class: 'prevents' }),
    ],
    ...tap('first', 100, 20),
    ...tap('second', 100, 20),
    ...again('second', 104, 22),
    ...again('second', 100, 20),
    ...tap('off', 100, 20),
    ...tap('kept', 100, 20),
    ...tap('', 500, 400),
    // And then somebody takes the mouse.
    mouse('move', 'first', 100, 20),
    mouse('down', 'first', 100, 20),
    mouse('up', 'first', 100, 20)
  ),
  play(
    'taps on what has a use of its own',
    [
      link('link'),
      named(0, 'input', 'box', {
        given: [['type', 'checkbox']],
        hears: ['Change', 'Click', 'Focus'],
      }),
      named(0, 'label', 'label', {
        text: 'A label for it',
        given: [['for', 'box']],
        hears: HEARS,
      }),
      named(0, 'details', 'details', { hears: ['Toggle'] }),
      named(1, 'summary', 'summary', { text: 'More', hears: HEARS }),
      named(1, 'p', 'more', { text: 'What was hidden' }),
    ],
    ...['link', 'box', 'label', 'summary', 'summary'].flatMap((name) =>
      tap(name, 20, 20)
    )
  ),
  play(
    'taps in fields',
    [
      field('short', WORDS),
      field('long', `${WORDS}\nfive six\nseven`, { tag: 'textarea' }),
      button('other'),
    ],
    ...tap('short', 46, 20),
    ...again('short', 46, 20),
    ...again('short', 46, 20),
    ...again('short', 46, 20),
    ...tap('long', 46, 14),
    ...again('long', 46, 14),
    ...again('long', 46, 14),
    key('x'),
    ...tap('other', 100, 20),
    ...tap('short', 290, 20)
  ),
  play(
    'taps in a text select nothing',
    [
      named(0, 'p', 'text', { text: WORDS, hears: HEARS }),
      named(0, 'p', 'other', { text: WORDS }),
      field('short', WORDS),
    ],
    ...tap('text', 46, 10),
    ...again('text', 46, 10),
    ...again('text', 46, 10),
    ...tap('short', 46, 20),
    ...again('short', 46, 20),
    ...tap('other', 46, 10)
  ),
  play(
    'a tap beside a menu closes it',
    [
      button('opener'),
      named(0, 'div', 'menu', {
        behavior: { $: 'Floating', _0: { x: 320, y: 100, keyboard: false } },
        given: [
          ['popover', 'manual'],
          ['tabindex', '-1'],
        ],
        hears: ['Dismiss'],
      }),
      button('choice', { depth: 1 }),
    ],
    ...tap('choice', 100, 20),
    ...tap('opener', 100, 20)
  ),
];

/** A list in a page that both have more to show. */
const lists = [
  block(0, 'outer', 'low', {
    hears: ['Scroll'],
    style: [['height', '300px']],
  }),
  block(1, 'inner', 'low', { hears: ['Scroll'] }),
  button('inside', { depth: 2 }),
  block(2, 'high', 'high', { hears: HEARS }),
  block(1, 'rest', 'high', { hears: HEARS }),
];
const scrolling = () => [
  play(
    'the innermost part that can go on scrolls, and presses nothing',
    lists,
    ...pull('', [100, 20], [100, -30]),
    ...pull('', [100, 90], [100, 20]),
    ...pull('', [100, 20], [100, 95]),
    ...pull('', [100, 100], [100, -900]),
    ...pull('', [100, 100], [100, 30]),
    ...pull('', [100, 200], [100, 120]),
    ...tap('', 100, 250)
  ),
  play(
    'a finger that moves less than fifteen points still taps',
    lists,
    ...[14, 15, 16].flatMap((way) => [
      touch('down', '', 100, 20, { ms: 600 }),
      touch('move', '', 100, 20 + way),
      touch('up', '', 100, 20 + way),
    ])
  ),
  ...['none', 'across', 'along', 'auto'].map((name) =>
    play(
      `a part of a page that lets a finger scroll: ${name}`,
      [
        block(0, 'outer', 'low'),
        block(1, 'part', `${name} wide high`, { hears: HEARS }),
      ],
      ...pull('', [300, 100], [300, 60]),
      ...pull('', [300, 100], [240, 96]),
      ...pull('', [300, 100], [250, 50]),
      ...tap('', 300, 60)
    )
  ),
  play(
    'a long field scrolls below a finger',
    [
      field('long', `${WORDS}\n`.repeat(12), { tag: 'textarea' }),
      button('other'),
    ],
    ...pull('long', [100, 80], [100, 20]),
    ...tap('long', 46, 50),
    ...pull('long', [100, 20], [100, 90])
  ),
  {
    ...play(
      'what a finger lets go of slides to the same place',
      [
        block(0, 'outer', 'low'),
        block(1, 'endless', '', { style: [['height', '20000px']] }),
      ],
      ...flick('', [100, 110], [100, 10]),
      wait(3000),
      // Back to where it began, which stops it.
      ...flick('', [100, 10], [100, 310]),
      wait(3000)
    ),
    near: LOST,
  },
  play(
    'the wheel goes on where a finger has scrolled to',
    lists,
    ...pull('', [100, 90], [100, 20]),
    mouse('move', '', 100, 60),
    wheel(0, 30)
  ),
];

/** Rows that are dragged, in a part of the page that scrolls. */
const rows = (...names) => [
  block(0, 'area', 'low', { style: [['height', '300px']] }),
  named(1, 'div', 'rows', { class: 'rows' }),
  ...names.map((name) =>
    button(name, {
      depth: 2,
      class: 'row',
      hears: ['Click', 'Drag'],
      behavior: { $: 'Draggable', _0: { area: 'rows', within: 'low' } },
    })
  ),
  block(1, 'rest', 'high'),
];
const dragging = () => [
  play(
    'a finger drags a row, and a tap on one is a click',
    rows('a', 'b', 'c'),
    ...pull('', [100, 20], [100, 70]),
    ...pull('', [100, 20], [100, 110]),
    ...tap('', 100, 60),
    ...pull('', [100, 200], [100, 150])
  ),
];

const holding = () => [
  play(
    'a finger that stays',
    [
      field('full', WORDS),
      field('short', WORDS, { hears: ['ContextMenu'] }),
      button('other'),
      named(0, 'p', 'text', { text: WORDS, hears: HEARS }),
      field('empty', '', { hears: ['ContextMenu'] }),
      link('link'),
    ],
    ...tap('full', 46, 20),
    ...again('full', 46, 20),
    ...again('full', 46, 20),
    ...hold('full', 46, 20),
    ...hold('short', 46, 20),
    ...hold('other', 100, 20),
    ...hold('text', 46, 10),
    ...hold('text', 31, 10),
    ...hold('text', 250, 10),
    ...hold('empty', 100, 20),
    ...hold('link', 20, 10),
    ...hold('short', 290, 20),
    ...hold('', 500, 400)
  ),
];

export const sessions = () =>
  [taps, scrolling, dragging, holding].flatMap((some) => some());
