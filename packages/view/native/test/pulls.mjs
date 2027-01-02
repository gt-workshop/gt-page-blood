// What a finger pulls on a touch screen, as sessions with a name: the handle of a slider, the corner of a long field and the
// piece of a bar.
import { hold, named, pull, session, show, tap, touch } from './pages.mjs';

const CSS = `
  input { appearance: none; margin: 20px; padding: 0; border: 0; width: 196px; height: 36px; background: #eee }
  input::-webkit-slider-thumb { appearance: none; box-sizing: border-box; width: 16px; height: 16px; background: #888 }
  textarea { box-sizing: border-box; margin: 40px; resize: vertical }
  .page { height: 300px; overflow: auto }
  .list { height: 160px; overflow: auto }
  .long { height: 900px }
  .wide { width: 2000px }
`;
const HEARD = [
  ...['PointerDown', 'PointerMove', 'PointerUp', 'PointerCancel'],
  ...['LostCapture', 'MouseMove', 'MouseDown', 'Click', 'ContextMenu'],
  ...['Focus', 'Blur', 'Input', 'Change'],
];
const play = (name, lines, ...steps) =>
  session([show(lines), ...steps.flat()], {
    ...{ css: CSS, name, fingers: true, bars: true },
  });

/**
 * For so many milliseconds a finger rests before it leaves what it scrolled. In Chrome a page slides on after a finger that
 * rested for less than 40, so with exactly 40 that is up to chance.
 */
const RESTS = 200;

/** A slider on a page that a finger can scroll up and down. */
const slider = (value, given = []) => [
  named(0, 'div', 'page', { class: 'page' }),
  named(1, 'input', 'slider', {
    hears: HEARD,
    given: [
      ...[
        ['type', 'range'],
        ['min', '1'],
        ['max', '13'],
        ['value', value],
      ],
      ...given,
    ],
  }),
  named(1, 'div', 'rest', { class: 'long' }),
];
/** The middle of the handle for a number, counted from the corner of the slider. */
const at = (number) => 8 + ((196 - 16) * (number - 1)) / 12;

const sliders = () => [
  play(
    'a tap beside the handle of a slider',
    slider('5'),
    tap('slider', at(9), 18),
    tap('slider', at(9) + 4, 18),
    tap('slider', at(2), 2)
  ),
  play(
    'the handle of a slider follows a finger',
    slider('5'),
    // No place is in the middle between two numbers.
    pull('slider', [at(5), 18], [at(11) + 3, 20]),
    pull('slider', [at(2), 18], [at(4), 60]),
    pull('slider', [at(8), 18], [at(2) + 4, -10])
  ),
  play(
    'a finger that goes up on a slider scrolls the page',
    slider('5'),
    // The slider moves along with the page, so this counts from there. The first one comes down just below it.
    pull('page', [20 + at(7), 60], [20 + at(8), 22]),
    pull('page', [20 + at(10), 30], [20 + at(12), 82])
  ),
  play('a slider that is off', slider('5', [['disabled', '']]), [
    ...tap('slider', at(9), 18),
    ...pull('slider', [at(5), 18], [at(11), 20]),
  ]),
  play(
    'a finger that stays on a slider',
    slider('5'),
    hold('slider', at(9), 18)
  ),
  play(
    'the program takes the number of a slider',
    slider('5'),
    touch('down', 'slider', at(9), 18, { ms: 600 }),
    show(slider('9')),
    touch('up', 'slider', at(9), 18, { ms: 40 }),
    touch('down', 'slider', at(9), 18, { ms: 600 }),
    touch('move', 'slider', at(11), 18, { ms: 40 }),
    show(slider('11')),
    touch('up', 'slider', at(11), 18, { ms: 40 }),
    touch('down', 'slider', at(3), 18, { ms: 600 }),
    show(slider('3')),
    touch('move', 'slider', at(3), -20, { ms: 40 }),
    touch('up', 'slider', at(3), -20, { ms: RESTS })
  ),
];

const area = (value) =>
  named(0, 'textarea', 'notes', { hears: HEARD, given: [['value', value]] });
/** One finger that goes from point to point, and rests before it leaves. */
const trail = (on, from, ...to) => [
  touch('down', on, ...from, { ms: 600 }),
  ...to.map((place) => touch('move', on, ...place, { ms: 40 })),
  touch('up', on, ...to.at(-1), { ms: RESTS }),
];
const corners = () => [
  play(
    'the corner of a long field follows a finger',
    [area('One.')],
    pull('notes', [192, 56], [192, 106]),
    pull('notes', [192, 106], [150, 46])
  ),
  play(
    'a tap on the corner of a long field',
    [area('One.')],
    tap('notes', 192, 56),
    tap('notes', 100, 12)
  ),
  // It counts 30 points from the inside of the border, to the left and to the top. None comes down just beside the field.
  ...[
    [170, 56],
    [192, 34],
    [167, 56],
    [192, 31],
  ].map(([x, y]) =>
    play(
      `around the corner, from ${x} ${y}`,
      [area('One.')],
      [trail('notes', [x, y], [x, y + 14], [x, y + 34])]
    )
  ),
  play(
    'holding the corner',
    [area('One.')],
    [hold('notes', 192, 56), ...trail('notes', [192, 56], [192, 90])]
  ),
];

const list = (hears = HEARD) => [
  named(0, 'div', 'list', { class: 'list', hears }),
  named(1, 'div', 'inList', { class: 'long' }),
  named(0, 'button', 'other', { text: 'Other', hears: HEARD }),
];
const pieces = () => [
  play(
    'the piece of a bar follows a finger',
    list(),
    pull('list', [592, 10], [592, 40])
  ),
  // Nobody listens there, because Chrome's page hears of a finger that has left the bar.
  play(
    'the piece of a bar stays when the finger leaves the bar',
    list([]),
    trail('list', [592, 10], [592, 20], [592, 40], [400, 60], [100, 80])
  ),
  play(
    'taps on the piece of a bar and beside it',
    list(),
    tap('list', 592, 10),
    tap('list', 592, 130),
    tap('list', 592, 10)
  ),
  play(
    'a finger beside the piece of a bar',
    list(),
    trail('list', [592, 130], [592, 120], [592, 90], [592, 60])
  ),
];

export const sessions = () => [...sliders(), ...corners(), ...pieces()];
