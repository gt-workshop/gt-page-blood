// Random lists that somebody scrolls while rows in them come and go, move or get another height. What people see there stays
// where it is, as far as Chrome does that (`overflow-anchor`).
import { randomFrom } from '../../../lines/native/test/paragraphs.mjs';
import { ask, mouse, named, session, show, wheel } from './pages.mjs';

const CSS = `
  #list { height: 160px; overflow: auto }
  #list div { flex: none }
  .low { height: 60px; overflow: auto }
  .flat { height: 7px }
  .usual { height: 24px }
  .odd { height: 33.3px }
  .tall { height: 70px }
  .huge { height: 250px }
  .over { margin: 9px 0 }
  .inset { padding: 6px }
  .narrow { width: 90px }
  .beside { display: flex; align-items: center; gap: 4px }
  .never { overflow-anchor: none }
  .small { display: inline-block; width: 200px; vertical-align: top }
  .holder { position: relative }
  .corner { position: absolute; right: 2px; top: 2px; width: 20px }
`;
const HEIGHTS = [
  [2, 'flat'],
  [6, 'usual'],
  [2, 'odd'],
  [3, 'tall'],
  [1, 'huge'],
];
const TEXTS = [
  'one',
  'two words',
  'some words that go on',
  'a text that needs quite a few lines in here',
];

/** How high a row is, and sometimes more. */
const lookOf = (r) =>
  [
    r.mostly(HEIGHTS),
    r.chance(0.08) ? 'over' : '',
    r.chance(0.05) ? 'inset' : '',
    r.chance(0.04) ? 'never' : '',
  ].join(' ');

/** A row with what is in it. */
function rowOf(r, list, depth) {
  const node = (kind, more) => ({ name: `${kind}${++list.count}`, ...more });
  const plain = (kind, type = '') => node(kind, { look: lookOf(r), type });
  const some = (most, one) =>
    Array.from({ length: 1 + r.below(most) }, () => one());
  const inside = () => rowOf(r, list, depth + 1);
  const kinds = [
    [10, () => plain('row')],
    [4, () => node('text', { type: 'narrow', text: r.of(TEXTS) })],
  ];
  if (depth < 3)
    kinds.push(
      [
        4,
        () =>
          node('group', {
            type: r.chance(0.2) ? 'inset' : '',
            inside: some(5, inside),
          }),
      ],
      [1, () => node('inner', { type: 'low', inside: some(5, inside) })],
      [
        2,
        () =>
          node('beside', {
            type: 'beside',
            inside: some(3, () => plain('part', 'narrow')),
          }),
      ],
      [
        2,
        () => node('line', { inside: some(7, () => plain('small', 'small')) }),
      ],
      [
        1,
        () =>
          node('holder', {
            type: 'holder',
            inside: [plain('corner', 'corner'), ...some(2, inside)],
          }),
      ]
    );
  return r.mostly(kinds)();
}

const linesOf = ({ name, look = '', type = '', text = '', inside }, depth) => [
  named(depth, 'div', name, { class: `${look} ${type}`, text }),
  ...(inside ?? []).flatMap((one) => linesOf(one, depth + 1)),
];
const draw = (list) =>
  show(
    named(0, 'div', 'above', { class: list.above }),
    named(0, 'div', 'list', { class: list.look, hears: ['Scroll'] }),
    list.rows.flatMap((one) => linesOf(one, 1))
  );

const everything = (rows) =>
  rows.flatMap((one) => [one, ...everything(one.inside ?? [])]);
/** What can hold any row. */
const holders = (rows) => [
  rows,
  ...everything(rows)
    .filter(({ name }) => /^(group|inner)/.test(name))
    .map(({ inside }) => inside),
];

/** The program changes one thing in a list. */
function change(r, list) {
  const rows = r.of(holders(list.rows));
  const at = r.below(rows.length);
  r.mostly([
    [5, () => rows.splice(at, 0, rowOf(r, list, 2))],
    [4, () => rows.length > 1 && rows.splice(at, 1)],
    [3, () => rows.splice(r.below(rows.length), 0, ...rows.splice(at, 1))],
    [
      6,
      () => {
        const one = r.of(everything(list.rows));
        if (one.text) one.text = r.of(TEXTS);
        if (one.look) one.look = lookOf(r);
      },
    ],
    [1, () => (list.above = r.mostly(HEIGHTS))],
    [0.5, () => (list.look = r.of(['', 'inset', 'never']))],
  ])();
}

/** A list, and `length` things that happen to it. */
export function stay(seed, length = 40) {
  const r = randomFrom(seed);
  const list = { count: 0, rows: [], above: 'usual', look: '' };
  const least = 8 + r.below(5);
  while (list.rows.length < least) list.rows.push(rowOf(r, list, 0));
  const turn = () => [
    mouse('move', 'list', r.of([40, 300]), r.of([10, 80, 150])),
    wheel(0, r.between(-260, 200)),
  ];
  const seek = () =>
    ask('Scroll', {
      name: r.of(everything(list.rows)).name,
      to: r.of(['start', 'center', 'end', 'nearest']),
    });
  const redraw = () => {
    const times = 1 + r.below(3);
    for (let i = 0; i < times; i++) change(r, list);
    return draw(list);
  };
  const steps = [draw(list)];
  while (steps.length < length)
    steps.push(
      ...[
        r.mostly([
          [9, turn],
          [1, seek],
          [14, redraw],
        ])(),
      ].flat()
    );
  return session(steps, { css: CSS, name: `list ${seed}` });
}
