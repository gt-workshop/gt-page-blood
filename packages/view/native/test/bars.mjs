// Bars that stay beside what is scrolled, as sessions with a name: what room they take, what the mouse does with them, and how
// they look.
import {
  ask,
  key,
  line,
  mouse,
  named,
  picture,
  resize,
  session,
  show,
  wait,
  wheel,
} from './pages.mjs';

const CSS = `
  .wide { width: 900px; height: 20px }
  .exact { width: 300px; height: 90px }
  .low { height: 30px }
  .long { height: 900px }
  .across { overflow-x: auto; overflow-y: hidden }
  .both { width: 300px }
  .hugs { width: fit-content; max-height: 80px; overflow: auto; border: 1px solid; padding: 6px 10px }
  .framed { width: 200px; height: 90px; overflow: auto; border: 3px solid; padding: 8px }
  .sized { box-sizing: border-box }
  .line { display: flex; gap: 10px; align-items: flex-start }
  .grows { flex: 1; max-height: 90px; overflow: auto }
  .column { display: flex; flex-direction: column; gap: 4px }
  .still { flex: none; height: 50px }
  .holds { position: relative }
  .corner { position: absolute; right: 0; bottom: 0; width: 30px; height: 20px }
  .half { width: 50%; height: 10px }
  .bare { scrollbar-width: none }
  .free { width: auto; height: auto; font-family: 'Katagami Mono' }
`;
const box = (name, classes, ...inside) => [
  named(0, 'div', name, { class: classes }),
  ...inside.flat(),
];
const part = (name, classes, more) =>
  named(1, 'div', name, { class: classes, ...more });
const words = (name, count) =>
  part(name, '', { text: 'some words '.repeat(count).trim() });
const play = (name, ...steps) => session(steps, { css: CSS, name, bars: true });

/** What is in a list, which can be more than what is seen of it. */
const lists = (rows) =>
  [
    ['plain', 'scroll'],
    ['hugging', 'hugs'],
    ['framed', 'framed'],
    ['sized', 'framed sized'],
  ].flatMap(([name, classes]) =>
    box(
      name,
      classes,
      Array.from({ length: rows }, (_, i) => words(`${name}${i}`, 2)),
      part(`${name}Half`, 'half')
    )
  );
const HEARS = [
  ...['PointerDown', 'MouseDown', 'PointerUp', 'Click', 'Focus', 'Blur'],
  'Scroll',
];
/** A list next to something else, both of which hear what somebody does. */
const list = [
  named(0, 'div', 'list', {
    class: 'scroll',
    hears: HEARS,
    given: [['tabindex', '0']],
  }),
  part('inList', 'long', { hears: HEARS }),
  named(0, 'button', 'other', { text: 'Other', hears: HEARS }),
];
const wideList = [
  ...box('list', 'scroll both', part('inList', 'wide long')),
  named(0, 'button', 'other', { text: 'Other' }),
];
/** Presses a bar at some point of its list, and lets go of it. */
const press = (x, y, more) => [
  mouse('down', 'list', x, y, more),
  mouse('up', 'list', x, y, more),
  wait(400),
];
/** Takes the piece of a bar at one point, and pulls it to others. */
const pull = (from, ...to) => [
  mouse('down', 'list', ...from),
  ...to.map((at) => mouse('move', 'list', ...at)),
  mouse('up', 'list', ...to.at(-1)),
];
const field = (rows, classes) => [
  named(0, 'textarea', 'notes', {
    class: classes,
    given: [
      ['value', Array.from({ length: rows }, (_, i) => `Line ${i}`).join('\n')],
    ],
  }),
  named(0, 'button', 'after', { text: 'After' }),
];

const rooms = () => [
  play(
    'lists with more and less in them',
    ...[1, 6, 4, 5, 3, 9, 2].map((rows) => show(lists(rows)))
  ),
  play(
    'the window gets another size',
    show(
      box('one', 'scroll', words('a', 60)),
      box('two', 'hugs', words('b', 40)),
      box(
        'three',
        'line',
        part('left', 'grows', { text: 'a b c '.repeat(60) }),
        part('right', 'grows', { text: 'some' })
      )
    ),
    ...[900, 420, 380, 340, 300, 460, 600].map((width) => resize(width, 500))
  ),
  play(
    'bars on both sides',
    ...['exact', 'exact low', 'wide', 'long', 'wide long', 'low', 'exact'].map(
      (classes) => show(box('list', 'scroll both', part('inList', classes)))
    )
  ),
  play(
    'a bar below',
    show(
      box('code', 'across', part('line', 'wide')),
      box('next', '', words('under', 1)),
      box('hidden', 'across bare', part('other', 'wide'))
    ),
    show(box('code', 'across', part('line', 'exact')))
  ),
  play(
    'boxes in rows, columns and corners',
    show(
      box(
        'line',
        'line',
        part('left', 'grows', { text: 'a b '.repeat(200) }),
        part('right', 'framed')
      ),
      box(
        'column',
        'column scroll',
        ...[1, 2, 3].map((n) => part(`still${n}`, 'still'))
      ),
      box(
        'held',
        'scroll holds',
        part('tall', 'high'),
        part('corner', 'corner')
      )
    )
  ),
  play(
    'a field with several lines',
    show(field(1)),
    ...[3, 4, 2, 9].map((rows) => show(field(rows))),
    ask('Focus', 'notes'),
    ...['Meta+a', 'x', 'Enter', 'Enter', 'Enter', 'y', 'Backspace'].map(
      (name) => key(name)
    ),
    show(field(9, 'free')),
    show(field(1, 'free'))
  ),
];

const presses = () => [
  play(
    'the track and the piece with the mouse',
    show(list),
    press(590, 90),
    press(590, 90),
    press(590, 5),
    press(590, 90, { shift: true }),
    pull([590, 30], [590, 50], [590, 200], [560, 60], [590, 10]),
    press(590, 98, { clicks: 1 }),
    key('ArrowDown')
  ),
  play(
    'with Option, and with other buttons',
    show(list),
    press(590, 70, { alt: true }),
    pull([590, 70], [590, 40]),
    press(590, 20, { alt: true }),
    press(590, 95, { button: 1 }),
    press(590, 95, { button: 2 })
  ),
  play(
    'bars on both sides',
    show(wideList),
    press(200, 92),
    press(292, 60),
    pull([60, 92], [100, 92], [200, 50]),
    press(292, 92),
    mouse('move', 'list', 292, 40),
    wheel(0, 40),
    mouse('move', 'list', 100, 92),
    wheel(0, 40),
    wheel(30, 0)
  ),
  play(
    'the bar of a field',
    show(field(20)),
    mouse('down', 'notes', 192, 50),
    mouse('up', 'notes', 192, 50),
    wait(400),
    mouse('down', 'notes', 192, 20),
    mouse('move', 'notes', 192, 60),
    mouse('up', 'notes', 192, 60),
    ask('Focus', 'notes'),
    key('Meta+ArrowDown'),
    key('x')
  ),
];

/** Pages without a text, whose pictures are the same. */
const LOOKS = `
  body { background: #fff }
  .list { flex: none; width: 100px; height: 100px; overflow: auto; border: 1px solid #888; margin: 10px }
  .dark { color-scheme: dark; background: #222 }
  .in { height: 300px; background: #cde }
  .dark .in { background: #333 }
  .broad { width: 400px }
  .round { border-radius: 12px }
  .tiny { height: 30px }
  .endless { height: 40000px }
`;
const shown = (name, ...steps) =>
  session(steps, { css: LOOKS, name, bars: true, width: 700, height: 140 });
const kinds = (theme) => [
  ...[
    ['down', '', ''],
    ['two', '', 'broad'],
    ['round', 'round', ''],
    ['tiny', 'tiny', ''],
    ['endless', '', 'endless'],
  ].flatMap(([name, own, inside]) => [
    line(1, 'div', {
      name,
      key: name,
      given: [['id', name]],
      class: `list ${theme} ${own}`,
    }),
    line(2, 'div', { class: `in ${inside}` }),
  ]),
];
const looks = () =>
  ['', 'dark'].map((theme) =>
    shown(
      `how bars look${theme && ' in the dark'}`,
      show(named(0, 'div', 'row', { class: 'row' }), kinds(theme)),
      picture,
      mouse('move', 'down', 94, 20),
      picture,
      mouse('down', 'down', 94, 20),
      mouse('move', 'down', 94, 40),
      picture,
      mouse('move', 'down', 60, 60),
      picture,
      mouse('up', 'down', 60, 60),
      picture,
      // From the piece over its bar into the list, and only over the bar.
      ...[
        [94, 60],
        [94, 90],
        [50, 90],
        [94, 4],
        [50, 4],
      ].flatMap(([x, y]) => [mouse('move', 'down', x, y), picture]),
      mouse('move', 'two', 50, 94),
      wheel(33, 0),
      picture,
      mouse('move', 'two', 94, 94),
      picture,
      mouse('move', 'endless', 50, 50),
      wheel(0, 25),
      picture,
      wheel(0, 50000),
      picture
    )
  );

export const sessions = () => [...rooms(), ...presses(), ...looks()];
