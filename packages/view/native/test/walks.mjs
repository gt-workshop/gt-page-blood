// Random pages with everything that can have the focus, and somebody who goes through them with the keys and the mouse while
// the program changes what it shows. What we know to be different stays out:
// - Areas that scroll keep what is seen in place when something appears above it (`overflow-anchor`).
// - `details` that the program draws open stay closed once somebody has closed them.
// - No element asks Tab to come earlier (`tabindex` above 0). None of our pages does, and after a press beside everything or
//   in `details` Chrome has an order of its own for them.
// - `details` have no `tabindex`. With -1 Chrome goes past all that is in them.
// - A dialog that the program leaves there after Escape closes with the next Escape in Chrome, and stays in the window.
// - Where the program takes back what somebody writes, an element around the field hears that it is gone again.
import { randomFrom } from '../../../lines/native/test/paragraphs.mjs';
import {
  ask,
  click,
  key,
  mouse,
  named,
  session,
  show,
  wait,
} from './pages.mjs';

const CSS = `
  #page { height: 500px; overflow: auto }
  * { overflow-anchor: none }
  a { display: block }
  div, a, summary, label { min-height: 12px }
  fieldset { margin: 0; padding: 0; border: 0; min-width: 0 }
  details, summary { display: block }
  summary::before { display: none }
  details:not([open]) > :not(summary) { display: none }
  input, textarea { box-sizing: border-box }
  /* As in ours, where nobody can press its corners. */
  input[type='radio'] { border-radius: 50% }
  textarea { height: 90px }
  dialog { position: fixed; inset: 0; width: 320px; height: fit-content; max-width: none; max-height: 400px; box-sizing: border-box;
    margin: auto; margin-top: var(--dialog-top, auto); padding: 0; border: 1px solid #888; background: #fff; overflow: auto }
  dialog:not(:open) { display: none }
  [popover] { position: fixed; inset: auto; margin: 0; padding: 0; border: 0; background: #fff }
  [popover]:not(:popover-open) { display: none }
  [hidden] { display: none }
  .unseen { visibility: hidden }
  .low { height: 60px; overflow: auto }
  .fills { height: 200px }
  :focus-visible { outline: 2px solid #00f }
`;
const HEARS = ['Focus', 'Blur', 'Click', 'KeyDown', 'Input', 'Change'];

/** What can keep people from an element, or lead them there. */
const MARKS = [
  [6, ['tabindex', '-1']],
  [7, ['tabindex', '0']],
  [5, ['hidden', '']],
  [5, ['inert', '']],
  [5, ['class', 'unseen']],
  [3, ['class', 'prevents']],
];
const OFF = ['disabled', ''];
/** More than a text area shows at once. */
const LINES = 'one\ntwo\nthree\nfour\nfive\nsix\nseven';

/** An element with its name, what is in it, and what it was given. */
function element(r, page, depth) {
  const node = (tag, given = [], more = {}) => ({
    name: `${tag}${++page.count}`,
    ...{ tag, given, inside: [], hears: r.chance(0.5) ? HEARS : [] },
    marks: r.chance(0.3) ? [r.mostly(MARKS)] : [],
    ...more,
  });
  const some = (most) =>
    Array.from({ length: 1 + r.below(most) }, () =>
      element(r, page, depth + 1)
    );
  const off = () => (r.chance(0.15) ? [OFF] : []);
  const kinds = [
    [10, () => node('button', off(), { text: 'Button' })],
    [
      5,
      () =>
        node('a', r.chance(0.8) ? [['href', '#nowhere']] : [], {
          text: 'Link',
        }),
    ],
    [8, () => node('input', [['value', 'some words'], ...off()])],
    [2, () => node('textarea', [['value', LINES], ...off()])],
    [3, () => node('input', [['type', 'checkbox'], ...off()], { hears: [] })],
    [
      3,
      () => {
        const group = `group${++page.count}`;
        const chosen = r.below(3);
        return node('div', [], {
          inside: [0, 1, 2].map((i) =>
            node(
              'input',
              [
                ['type', 'radio'],
                ['name', group],
                ['checked', String(i === chosen)],
              ],
              { hears: [], marks: [] }
            )
          ),
        });
      },
    ],
    [3, () => node('div', [['tabindex', r.of(['0', '-1'])]], { text: 'Text' })],
    [2, () => node('div', [], { text: 'Only words' })],
    [2, () => node('div', [], { class: 'fills' })],
  ];
  if (depth < 4)
    kinds.push(
      [5, () => node('div', [], { inside: some(4) })],
      [3, () => node('div', [], { class: 'low', inside: some(4) })],
      [
        2,
        () => node('fieldset', r.chance(0.4) ? [OFF] : [], { inside: some(3) }),
      ],
      [
        2,
        () =>
          node('label', [], {
            marks: [],
            inside: [
              node('span', [], { text: 'Label', marks: [] }),
              node('input', [['value', 'labelled'], ...off()]),
            ],
          }),
      ],
      [
        2,
        () =>
          node('details', [], {
            marks: [],
            hears: [],
            inside: [node('summary', [], { text: 'More' }), ...some(2)],
          }),
      ]
    );
  return r.mostly(kinds)();
}

const linesOf = (one, depth) => {
  const marks = one.marks.filter(
    ([name]) => !one.given.some(([other]) => other === name)
  );
  const isMarked = ([name]) => name === 'class';
  const isAround = one.inside.length > 0;
  return [
    named(depth, one.tag, one.name, {
      text: one.text ?? '',
      class: [one.class, ...marks.filter(isMarked).map(([, name]) => name)]
        .filter(Boolean)
        .join(' '),
      given: [...one.given, ...marks.filter((mark) => !isMarked(mark))],
      hears: one.hears.filter((kind) => !(isAround && kind === 'Input')),
    }),
    ...one.inside.flatMap((child) => linesOf(child, depth + 1)),
  ];
};
const DIALOG = {
  $: 'Dialog',
  _0: {
    ...{ loading: false, asking: false, dirty: false, busy: false },
    ...{ disabled: false, destructive: false, invalid: '', reports: false },
  },
};
/** The page, and what stands in front of it. */
function draw(page) {
  const front = (tag, name, behavior, given, inside) => [
    named(0, tag, name, { behavior, given, hears: ['Dismiss'] }),
    ...inside.flatMap((one) => linesOf(one, 1)),
  ];
  return show(
    named(0, 'div', 'page'),
    page.all.flatMap((one) => linesOf(one, 1)),
    page.isAsking ? front('dialog', 'dialog', DIALOG, [], page.dialog) : [],
    page.menuAt
      ? front(
          'div',
          'menu',
          { $: 'Floating', _0: page.menuAt },
          [
            ['popover', 'manual'],
            ['tabindex', '-1'],
          ],
          page.menu
        )
      : []
  );
}

const everything = (all) =>
  all.flatMap((one) => [one, ...everything(one.inside)]);
/** Every list of elements in which something can come or go. Radio buttons stay together. */
const lists = (all) => [
  all,
  ...all
    .filter(
      ({ tag, inside }) =>
        /^(div|fieldset)$/.test(tag) &&
        !inside.some(({ given }) => given[0]?.[1] === 'radio')
    )
    .flatMap(({ inside }) => (inside.length > 0 ? lists(inside) : [])),
];

/** The program shows something else. */
function change(r, page) {
  const shown = [page.all, page.isAsking ? page.dialog : page.menu];
  const list = r.of(lists(r.of(shown)));
  r.mostly([
    [3, () => list.splice(r.below(list.length + 1), 0, element(r, page, 3))],
    [4, () => list.length > 1 && list.splice(r.below(list.length), 1)],
    [
      6,
      () => {
        const one = r.of(everything(shown.flat()));
        if (one.tag === 'label' || one.given[0]?.[1] === 'radio') return;
        const fits = ([, [name]]) =>
          one.tag !== 'details' || name !== 'tabindex';
        one.marks = one.marks.length > 0 ? [] : [r.mostly(MARKS.filter(fits))];
      },
    ],
    [2, () => (page.isAsking = !page.isAsking && !page.menuAt)],
    [
      2,
      () =>
        (page.menuAt =
          page.menuAt || page.isAsking
            ? undefined
            : {
                x: r.below(500),
                y: r.below(450),
                keyboard: r.chance(0.5),
              }),
    ],
  ])();
  return draw(page);
}

const KEYS = [
  [30, 'Tab'],
  [18, 'Shift+Tab'],
  [7, 'Enter'],
  [7, ' '],
  [3, 'Escape'],
  [3, 'x'],
  [2, 'Backspace'],
  ...['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight'].map((k) => [2, k]),
  ...['PageDown', 'PageUp', 'Home', 'End', 'Meta+a'].map((k) => [1, k]),
];

const WANTS = ['Focus', 'Focus', 'FocusStill', 'Press'];
/** Whether somebody can write there. */
const isField = ({ tag, given }) =>
  tag === 'textarea' || (tag === 'input' && given[0][0] === 'value');

/** A page in which more has to scroll. Where it has no bar, nothing comes of a press beside everything. */
const LOW = `
  #page { height: 300px }
  #page, dialog, [popover] { user-select: none }
`;
/** Where the bars that stay are of what scrolls: how far to the right, and how high they are at most. */
const BARS = {
  page: { x: 592, high: 300 },
  dialog: { x: 310, high: 400 },
  textarea: { x: 191, high: 90 },
};

/**
 * A page, and `length` things that happen to it. With `bars`, those of everything that scrolls stay, and somebody uses them.
 */
export function walk(seed, { length = 40, bars = false } = {}) {
  const r = randomFrom(seed);
  const page = { count: 0, all: [], dialog: [], menu: [] };
  const fill = (list, least, most) => {
    while (list.length < least + r.below(most)) list.push(element(r, page, 1));
  };
  fill(page.all, 4, 8);
  fill(page.dialog, 1, 4);
  fill(page.menu, 1, 4);
  const shown = () =>
    everything(
      [
        page.all,
        page.isAsking ? page.dialog : [],
        page.menuAt ? page.menu : [],
      ].flat()
    );
  const names = () => shown().map(({ name }) => name);
  const press = () =>
    click(
      r.of(names()),
      ...r.of([
        [2, 6],
        [5, 2],
        [5, 6],
        [5, 10],
        [40, 2],
        [40, 6],
      ])
    );
  const hit = () => {
    const name = r.mostly(KEYS);
    if (name !== 'Escape' || !page.isAsking) return key(name);
    page.isAsking = false;
    return [key(name), draw(page)];
  };
  /**
   * Presses a bar somewhere, and perhaps goes on to other places before letting go. A field has the focus by then, because in
   * Chrome it has no cursor after such a press. That also brings it into sight.
   */
  const pull = () => {
    const around = page.isAsking ? ['page', 'dialog'] : ['page'];
    const long = shown().filter(({ tag }) => tag === 'textarea');
    const name = r.of([...around, ...long.map((one) => one.name)]);
    const isField = !around.includes(name);
    const { x, high } = BARS[isField ? 'textarea' : name];
    const ys = Array.from({ length: r.of([1, 3]) }, () => r.below(high));
    return [
      isField ? [ask('Focus', name)] : [],
      mouse('down', name, x, ys[0]),
      ys.slice(1).map((y) => mouse('move', name, x, y)),
      mouse('up', name, x, ys.at(-1)),
      wait(400),
    ].flat();
  };
  const steps = [draw(page)];
  const act = () =>
    r.mostly([
      [60, hit],
      [16, press],
      [3, () => mouse('move', r.of(names()), 5, 5)],
      [8, () => ask(r.of(WANTS), r.of(names()))],
      [
        2,
        () => {
          const fields = shown().filter(isField);
          return fields.length > 0 ? ask('Select', r.of(fields).name) : [];
        },
      ],
      [
        2,
        () =>
          ask('Step', {
            name: r.of(['page', ...names()]),
            to: r.of(['First', 'Last', 'Next', 'Previous']),
          }),
      ],
      [12, () => change(r, page)],
      ...(bars ? [[20, pull]] : []),
    ])();
  while (steps.length < length) steps.push(...[act()].flat());
  return session(steps, {
    css: bars ? CSS + LOW : CSS,
    name: `seed ${seed}`,
    bars,
  });
}
