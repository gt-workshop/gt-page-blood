// What somebody selects with the mouse of what the program says, as sessions with a name, and by chance.
//
// Nobody will notice these differences from Chrome, so no page here shows them:
// - Chrome ends a paragraph at a part of its text that nobody can select. GT Page has only whole blocks of that kind.
// - Two clicks in a line whose text nobody sees select the end of that line in Chrome, and the word before it in ours.
// - Two clicks beside a picture or a field that is the first thing in its block also take the end of the line before it in
//   Chrome. Below a field that is the last thing on a page they take it along with the word before it, and dragging from there
//   goes on from the end of that word in Chrome, and from behind the field in ours.
// - Three clicks in an empty line at the end of a text take the line before it in Chrome.
// - What can only be taken as a whole is in Chrome only so after each second move of a mouse that goes back over it.
// - After two clicks on the last word, a press below it changes nothing, and Chrome still goes on by words from the next one.
// - Behind a picture right inside of something with `display: contents` is no place for Chrome, and nothing is in a button
//   without any text or icon.
// - Two clicks on a word that touches a label take the nearest word of the label along in Chrome.
import { randomFrom } from '../../../lines/native/test/paragraphs.mjs';
import {
  click,
  edit,
  key,
  line,
  mouse,
  named,
  session,
  show,
  wait,
} from './pages.mjs';

const CSS = `
  div, h3, pre, button { margin: 0 0 8px }
  h3 { font: inherit; margin: 0 0 12px }
  h4 { font: 12px/20px 'Katagami Text'; margin: 0 0 4px }
  pre { font: 14px/20px 'Katagami Mono'; white-space: pre-wrap }
  code { font: 14px/20px 'Katagami Mono' }
  a { color: inherit }
  button { display: inline-block }
  .none { user-select: none }
  .all { user-select: all }
  .row { display: flex; gap: 12px; padding: 0 }
  .column { display: flex; flex-direction: column }
  .letter { display: inline-block; border: 1px solid #888; padding: 3px; white-space: nowrap }
  .contents { display: contents }
  .roomy { padding: 20px }
  .gone { display: none }
  .hidden { visibility: hidden }
  .free { position: absolute; right: 10px; top: 200px }
  .narrow { width: 150px }
  .centered { text-align: center }
  .inner { margin: 0 }
  .line { display: inline-block }
  .block { display: block }
  .some { user-select: text }
  .message { position: fixed; left: 50%; bottom: 20px; padding: 10px 16px; transform: translateX(-50%) }
  img { width: 10px; height: 10px }
  select, select::picker(select) { appearance: base-select }
  select::picker-icon { display: none }
  dialog { position: fixed; inset: 0; width: 320px; height: fit-content; max-width: none; max-height: 400px; box-sizing: border-box;
    margin: auto; margin-top: var(--dialog-top, auto); padding: 0; border: 1px solid #888; background: #fff; overflow: hidden }
  dialog:not(:open) { display: none }
  fieldset { margin: 0; padding: 0; border: 0; min-width: 0 }
  fieldset > div { margin: 0 }
`;
/** Something with a name, by which the mouse finds it. */
export const block = (depth, tag, name, text, more = {}) =>
  named(depth, tag, name, { text, ...more });
/** A part of a text. */
export const part = (depth, tag, text, more = {}) =>
  line(depth, tag, { text, ...more });
export const play = (name, lines, ...steps) =>
  session([show(lines.flat(2)), ...steps], { css: CSS, name });
/** Presses the button at the first point and moves the mouse over all others. */
export const drag = (points, more = {}) => [
  mouse('down', ...points[0], more),
  ...points.slice(1).map((at) => mouse('move', ...at)),
  mouse('up', ...points.at(-1), more),
];
/** The mouse goes somewhere from where everything scrolls on by itself. */
const pull = (...at) => [mouse('move', ...at, { goesOn: true }), wait(1500)];
export const twice = (at, x, y) => [
  ...click(at, x, y),
  ...click(at, x, y, { clicks: 2 }),
];
export const three = (at, x, y) => [
  ...twice(at, x, y),
  ...click(at, x, y, { clicks: 3 }),
];

const PAGE = [
  block(0, 'h3', 'first', 'The first words '),
  part(1, 'b', 'are bold'),
  part(1, 'span', ' and more.'),
  block(0, 'h3', 'second', 'Second text with '),
  part(1, 'a', 'a link', { given: [['href', '#x']] }),
  part(1, 'span', ' in it.'),
  block(0, 'div', 'nobody', 'Nobody selects this.', { class: 'none' }),
  block(0, 'div', 'row', '', { class: 'row' }),
  part(1, 'span', 'Left'),
  block(1, 'button', 'button', 'Press me'),
  part(1, 'span', 'Right'),
  block(0, 'h3', 'code', 'Code: '),
  block(1, 'code', 'whole', 'ABCD-EFGH', { class: 'all' }),
  part(1, 'span', ' is here.'),
  block(0, 'div', 'roomy', 'Inside of a padding', { class: 'roomy' }),
  block(0, 'pre', 'lines', '- old line\n+ new line\n\n  same'),
  block(
    0,
    'h3',
    'long',
    'A long text that goes on and on, so that it takes more than one line here.',
    { class: 'narrow' }
  ),
  named(0, 'input', 'field', { given: [['value', 'In a field']] }),
];
const known = (name, ...steps) => play(name, PAGE, ...steps);

/** A box to tick in its label, whose text people can select or not. */
const box = (name, text, hears, more) => [
  block(0, 'label', `label of ${name}`, text, more),
  part(1, 'b', 'all of it'),
  named(1, 'input', name, { given: [['type', 'checkbox']], hears }),
];
const LABELS = [
  ...box('agrees', 'Agree to ', ['Click']),
  ...box('quiet', 'Nobody selects ', ['Click'], { class: 'none' }),
  ...box('once', 'Just once, and ', ['Click', 'Change']),
];

/** A control or a picture, which goes by no name. */
const given = (depth, tag, look, ...attributes) =>
  line(depth, tag, { class: look, given: attributes });
const tick = (depth, look = '') =>
  given(depth, 'input', look, ['type', 'checkbox']);
const field = (depth, look = '', ...more) =>
  given(depth, 'input', look, ...more);
const long = (depth, text) => given(depth, 'textarea', '', ['value', text]);
/** It looks as it does by itself in a browser, where it is neither a block nor an inline block. */
const choice = (depth) => [
  given(depth, 'select', ''),
  part(depth + 1, 'option', 'One'),
  part(depth + 1, 'option', 'Two'),
];
const DOT =
  'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
const picture = (depth, look = '', says = '') =>
  given(depth, 'img', look, ['alt', says], ['src', DOT]);
const IN_A_FIELD = ['value', 'In a field'];

/** What something looks like between two other blocks, by itself, in a block and in a text. */
const around = (make) => [
  [make(0)],
  [line(0, 'div'), make(1)],
  [part(0, 'div', 'one '), make(1), part(1, 'span', ' two')],
];
/** What can be between two texts that somebody copies. */
const BETWEEN = [
  ...around((depth) => tick(depth)),
  ...around((depth) => tick(depth, 'line')),
  ...around((depth) => tick(depth, 'line none')),
  ...around((depth) => field(depth, '', IN_A_FIELD)),
  ...around((depth) => field(depth, 'line', IN_A_FIELD)),
  ...around((depth) => field(depth, 'line none', IN_A_FIELD)),
  ...around((depth) => field(depth, 'line hidden', IN_A_FIELD)),
  ...around((depth) => field(depth, 'line')),
  ...around((depth) => field(depth, 'line', ['placeholder', 'Type here'])),
  ...around((depth) => long(depth, 'a\nb')),
  ...around((depth) => long(depth, 'a\nb\n')),
  ...around((depth) => long(depth, '')),
  ...around((depth) => choice(depth)),
  ...around((depth) => part(depth, 'button', 'Press')),
  ...around((depth) => part(depth, 'button', 'Press', { class: 'line' })),
  ...around((depth) => part(depth, 'button', 'Press', { class: 'none' })),
  ...around((depth) => part(depth, 'button', '', { class: 'line' })),
  ...around((depth) => [
    part(depth, 'button', '', { class: 'line' }),
    part(depth + 1, 'span', 'one', { class: 'block' }),
    part(depth + 1, 'span', 'two', { class: 'block' }),
  ]),
  ...around((depth) => picture(depth)),
  ...around((depth) => picture(depth, '', 'A house')),
  ...around((depth) => picture(depth, 'block', 'A house')),
  ...around((depth) => picture(depth, 'none', 'A house')),
  ...around((depth) => line(depth, 'hr')),
  ...around((depth) => line(depth, 'br')),
  ...around((depth) => part(depth, 'p', 'three')),
  ...around((depth) => part(depth, 'output', 'three')),
  ...around((depth) => part(depth, 'output', 'three', { class: 'block' })),
  ...around((depth) => [
    line(depth, 'fieldset'),
    part(depth + 1, 'div', 'three'),
  ]),
  ...around((depth) => part(depth, 'div', 'free', { class: 'free' })),
  ...around((depth) => part(depth, 'div', 'nobody', { class: 'none' })),
  ...around((depth) => part(depth, 'span', 'nobody', { class: 'none' })),
  ...around((depth) => [
    part(depth, 'div', 'nobody', { class: 'none' }),
    part(depth + 1, 'span', 'some', { class: 'some' }),
  ]),
  ...around((depth) => [
    part(depth, 'span', '', { class: 'letter' }),
    part(depth + 1, 'div', 'three'),
    part(depth + 1, 'div', 'four'),
  ]),
  ...around((depth) => [
    line(depth, 'div', { class: 'row' }),
    tick(depth + 1),
    part(depth + 1, 'span', 'three'),
    part(depth + 1, 'button', ''),
    part(depth + 1, 'span', 'four'),
  ]),
  [part(0, 'p', 'three'), part(1, 'br', '')],
  [part(0, 'pre', 'three\nfour\n')],
  [part(0, 'div', 'two\u00a0words')],
];
/** Each of these pages is in one block, as a program's is. */
const inBlock = (lines) => [
  line(0, 'div', { class: 'inner' }),
  ...lines.flat(2).map((one) => ({ ...one, depth: one.depth + 1 })),
];

/** What nobody can select or see, and what stands there like a letter. */
const EDGES = [
  block(0, 'div', 'above', 'one two'),
  block(0, 'div', 'nobody', '', { class: 'none' }),
  part(1, 'div', 'nobody selects this'),
  block(0, 'div', 'unseen', 'nobody sees this', { class: 'hidden' }),
  block(0, 'div', 'next', 'next words'),
  block(0, 'button', 'press', 'Press'),
  block(0, 'div', 'labelled', 'text with a '),
  part(1, 'span', 'small label', { class: 'letter' }),
  block(0, 'div', 'pictured', 'A house '),
  picture(1, 'line'),
];

/** What can be the last thing on a page, with the mouse below it. */
const LAST = [
  [block(0, 'div', 'last', 'one two')],
  [block(0, 'div', 'last', 'one two ')],
  [block(0, 'div', 'last', 'one two '), line(1, 'br')],
  [
    block(0, 'div', 'last', 'one two '),
    part(1, 'span', ' small label ', { class: 'letter' }),
  ],
  [
    block(0, 'div', 'last', 'one two '),
    part(1, 'span', ' small label ', { class: 'letter' }),
    line(1, 'br'),
  ],
  [block(0, 'div', 'last', ''), part(1, 'button', 'Press me')],
  [block(0, 'div', 'last', 'one two '), picture(1, 'line')],
  [
    block(0, 'div', 'last', 'one two'),
    block(0, 'div', 'nobody', 'nobody selects this', { class: 'none' }),
  ],
  [
    block(0, 'div', 'last', 'one two'),
    block(0, 'div', 'unseen', 'nobody sees this', { class: 'hidden' }),
  ],
];
/** Controls that can't be used now. */
const OFF = [
  block(0, 'h3', 'first', 'The first words '),
  ...[
    ['tick', ['type', 'checkbox']],
    ['field', ['value', 'In a field']],
  ].map(([name, more]) =>
    named(0, 'input', name, { given: [['disabled', ''], more] })
  ),
  block(0, 'button', 'press', 'Press', { given: [['disabled', '']] }),
  named(0, 'textarea', 'long', { given: [['disabled', '']] }),
];

export const DIALOG = [
  block(0, 'div', 'behind', 'What is behind it'),
  named(0, 'dialog', 'dialog', {
    given: [['closedby', 'none']],
    behavior: {
      $: 'Dialog',
      _0: {
        ...{ loading: false, asking: false, dirty: true, busy: false },
        ...{ disabled: false, destructive: false, invalid: '', reports: false },
      },
    },
  }),
  block(1, 'h3', 'title', 'The title of it'),
  block(1, 'div', 'words', 'Some words in it'),
  named(1, 'input', 'name', { given: [['value', 'In a field']] }),
];

/** A page with a message in the middle of its lower edge. */
const MESSAGE = [
  block(0, 'h3', 'first', 'The first words'),
  block(0, 'div', 'message', 'Copied as MDX', { class: 'message' }),
];

export const LIST = [
  named(0, 'div', 'list', { class: 'scroll' }),
  ...Array.from({ length: 12 }, (_, i) =>
    block(1, 'div', `row ${i}`, `Row number ${i}`)
  ),
  block(0, 'h3', 'after', 'After the list'),
];

export const sessions = () => [
  known(
    'from one word to another, and back',
    drag([
      ['first', 30, 10],
      ['first', 90, 10],
      ['second', 50, 10],
      ['first', 60, 10],
    ]),
    drag([
      ['second', 50, 10],
      ['first', 60, 10],
    ]),
    click('first', 200, 10)
  ),
  known(
    'two clicks and three',
    twice('first', 40, 10),
    three('first', 130, 10),
    three('code', 20, 10),
    three('lines', 30, 30),
    three('lines', 30, 50),
    twice('first', 400, 10),
    twice('long', 149, 10),
    twice('long', 149, 50),
    three('long', 20, 30)
  ),
  play(
    'two clicks behind a line that ends without a space',
    [
      block(0, 'pre', 'hyphen', 'something well-known', { class: 'narrow' }),
      block(0, 'pre', 'spaces', 'one two three   four', { class: 'narrow' }),
      block(0, 'div', 'chinese', '漢字'.repeat(7), { class: 'narrow' }),
      block(0, 'div', 'label', 'a label in', { class: 'narrow' }),
      part(1, 'span', '漢字 and more', { class: 'letter' }),
    ],
    twice('hyphen', 149, 10),
    twice('spaces', 149, 10),
    twice('chinese', 149, 10),
    twice('label', 149, 10)
  ),
  play(
    'from one side of a line that ends without a space to the other',
    [
      block(0, 'div', 'chinese', '我们在学校学习'.repeat(2), {
        class: 'narrow',
      }),
      block(0, 'div', 'thai', 'ภาษาไทยเป็นภาษา'.repeat(2), { class: 'narrow' }),
      block(0, 'div', 'hyphens', 'one-two-three-four-five-six', {
        class: 'narrow',
      }),
    ],
    // A mouse that selects up to there takes the word before it, and a button that is pressed there the one behind it.
    ...['chinese', 'thai', 'hyphens'].flatMap((name) => [
      ...drag(
        [
          [name, 10, 10],
          [name, 149, 10],
        ],
        { clicks: 2 }
      ),
      ...click(name, 149, 10, { button: 2 }),
      ...click(name, 10, 10),
      ...twice(name, 10, 10),
      ...click(name, 149, 10, { shift: true }),
    ])
  ),
  play(
    'two clicks beside a label and a button',
    [
      block(0, 'div', 'text', 'A '),
      block(1, 'span', 'label', 'small label', { class: 'letter' }),
      block(1, 'span', 'behind it', ' and '),
      block(1, 'button', 'press', 'Press me'),
      block(1, 'span', 'behind that', ' too.'),
    ],
    twice('label', -1, 10),
    twice('behind that', 1, 10),
    twice('press', -1, 10),
    twice('behind it', 1, 10)
  ),
  known(
    'two clicks, held and moved',
    click('first', 40, 10),
    drag(
      [
        ['first', 40, 10],
        ['first', 130, 10],
        ['second', 90, 10],
        ['first', 5, 10],
      ],
      { clicks: 2 }
    ),
    twice('second', 40, 10),
    drag(
      [
        ['second', 40, 10],
        ['lines', 40, 10],
        ['first', 40, 10],
      ],
      { clicks: 3 }
    )
  ),
  known(
    'where nobody selects, and over it',
    drag([
      ['first', 30, 10],
      ['first', 90, 10],
    ]),
    click('nobody', 40, 10),
    drag([
      ['nobody', 40, 10],
      ['second', 60, 10],
    ]),
    drag([
      ['second', 30, 10],
      ['row', 20, 10],
    ]),
    drag([
      ['second', 30, 10],
      ['nobody', 60, 10],
    ])
  ),
  known(
    'over a button and from one',
    drag([
      ['row', 10, 10],
      ['row', 140, 10],
    ]),
    drag([
      ['button', 20, 10],
      ['row', 140, 10],
    ]),
    click('button', 20, 10)
  ),
  known(
    'what is taken as a whole',
    click('whole', 40, 10),
    click('code', 170, 10),
    drag([
      ['code', 10, 10],
      ['whole', 40, 10],
    ]),
    twice('whole', 40, 10),
    three('whole', 40, 10)
  ),
  known(
    'from a padding',
    drag([
      ['roomy', 5, 5],
      ['roomy', 80, 30],
    ]),
    drag([
      ['roomy', 5, 55],
      ['roomy', 200, 56],
    ]),
    drag([
      ['roomy', 200, 55],
      ['roomy', 60, 30],
    ])
  ),
  known(
    'with Shift',
    click('second', 40, 10),
    click('first', 60, 10, { shift: true }),
    click('code', 20, 10, { shift: true }),
    click('second', 60, 10, { shift: true }),
    click('first', 20, 10, { shift: true }),
    twice('second', 40, 10),
    click('lines', 40, 30, { shift: true }),
    click('first', 30, 10, { shift: true })
  ),
  known(
    'a press on what is selected',
    drag([
      ['first', 30, 10],
      ['second', 90, 10],
    ]),
    click('second', 40, 10),
    click('first', 30, 10, { shift: true }),
    drag([
      ['first', 30, 10],
      ['second', 90, 10],
    ]),
    click('lines', 40, 10)
  ),
  known(
    'a press on what is selected, and a quick move from there',
    drag([
      ['first', 30, 10],
      ['second', 90, 10],
    ]),
    drag([
      ['second', 40, 10],
      ['second', 80, 10],
      ['first', 60, 10],
    ]),
    twice('whole', 40, 10),
    click('first', 30, 10, { shift: true }),
    click('whole', 40, 10)
  ),
  play(
    'quick moves from a press in and beside what is selected',
    [
      block(0, 'div', 'first', 'The first line'),
      block(0, 'div', 'last', 'The last line'),
    ],
    ...[
      // What is nearest below everything is the last letter. Once that is so again, the mouse selects from there.
      [
        ['last', 30, 100],
        ['last', 60, 90],
        ['first', 60, 10],
        ['last', 40, 10],
      ],
      [
        ['last', 30, 100],
        ['first', 60, 10],
        ['last', 40, 10],
        ['last', 60, 90],
        ['first', 30, 10],
      ],
      [
        ['first', 200, 10],
        ['first', 190, 10],
        ['last', 40, 10],
      ],
      // Somebody's hand begins with a pixel, which is mostly the same place.
      [
        ['last', 32, 10],
        ['last', 33, 10],
        ['first', 60, 10],
        ['last', 60, 10],
      ],
      [
        ['last', 30, 10],
        ['first', 60, 10],
        ['last', 30, 10],
        ['first', 40, 10],
      ],
    ].flatMap((points) => [
      ...drag([
        ['first', 0, 10],
        ['last', 200, 10],
      ]),
      ...drag(points),
    ]),
    // By whole words or paragraphs, if several clicks have selected it.
    twice('last', 45, 10),
    drag([
      ['last', 45, 10],
      ['last', 46, 10],
      ['last', 10, 10],
      ['first', 45, 10],
      ['last', 80, 10],
    ]),
    three('first', 45, 10),
    drag([
      ['first', 45, 10],
      ['first', 46, 10],
      ['last', 45, 10],
      ['first', 20, 10],
      ['last', 45, 10],
    ]),
    twice('last', 200, 10),
    drag([
      ['last', 30, 100],
      ['last', 60, 90],
      ['first', 45, 10],
      ['last', 60, 90],
    ])
  ),
  known(
    'words with Shift, and a turn from there',
    twice('second', 60, 10),
    mouse('down', 'lines', 40, 30, { shift: true }),
    mouse('move', 'lines', 40, 10),
    mouse('move', 'first', 60, 10),
    mouse('move', 'lines', 40, 10),
    mouse('up', 'lines', 40, 10, { shift: true })
  ),
  known(
    'the focus in a field takes it away',
    drag([
      ['first', 30, 10],
      ['second', 90, 10],
    ]),
    key('Escape'),
    key('ArrowRight'),
    click('field', 20, 10),
    drag([
      ['first', 30, 10],
      ['second', 90, 10],
    ]),
    key('Tab'),
    key('Tab')
  ),
  known(
    'the other button',
    click('first', 40, 10, { button: 2 }),
    click('first', 50, 10, { button: 2 }),
    click('second', 50, 10, { button: 2 }),
    click('second', 140, 10, { button: 2 }),
    click('second', 400, 10, { button: 2 }),
    click('nobody', 40, 10, { button: 2 })
  ),
  play(
    'the text of a label',
    LABELS,
    click('label of agrees', 30, 10),
    drag([
      ['label of agrees', 30, 10],
      ['label of agrees', 90, 10],
    ]),
    click('agrees', 5, 5),
    click('label of agrees', 60, 10),
    twice('label of agrees', 30, 10),
    three('label of agrees', 30, 10),
    drag([
      ['label of quiet', 30, 10],
      ['label of quiet', 90, 10],
    ]),
    twice('label of quiet', 30, 10),
    click('label of once', 30, 10)
  ),
  play(
    'on and on in a list that scrolls',
    LIST,
    mouse('down', 'row 1', 30, 10),
    mouse('move', 'row 2', 60, 10),
    wait(200),
    pull('after', 60, 10),
    mouse('up', 'after', 60, 10),
    mouse('down', 'row 10', 30, 10),
    pull('list', 60, 5),
    mouse('up', 'list', 60, 5)
  ),
  play(
    'what the program changes meanwhile',
    PAGE,
    drag([
      ['first', 30, 10],
      ['second', 90, 10],
    ]),
    show([
      block(0, 'h3', 'first', 'The first words '),
      part(1, 'b', 'are fat'),
      part(1, 'span', ' and more.'),
      block(0, 'h3', 'second', 'Second text with '),
      part(1, 'a', 'a link', { given: [['href', '#x']] }),
    ]),
    show([
      block(0, 'h3', 'first', 'The first words '),
      block(0, 'h3', 'second', 'Another text with '),
    ])
  ),
  play(
    'over what nobody can select or see',
    EDGES,
    drag([
      ['above', 10, 10],
      ['nobody', 20, 10],
      ['unseen', 20, 10],
    ]),
    drag([
      ['next', 30, 10],
      ['unseen', 20, 10],
      ['nobody', 20, 10],
      ['above', 10, 10],
    ]),
    three('above', 10, 10),
    three('unseen', 20, 10),
    edit('Copy')
  ),
  play(
    'beside a button, a label and a picture',
    EDGES,
    three('next', 10, 10),
    twice('next', 300, 10),
    drag([
      ['next', 10, 10],
      ['press', 5, 10],
    ]),
    twice('labelled', 300, 10),
    twice('pictured', 300, 10),
    three('pictured', 300, 10),
    click('above', 300, 10, { button: 2 }),
    click('next', 30, 10, { shift: true }),
    click('above', 20, 10, { button: 2 }),
    click('next', 10, 10, { shift: true }),
    edit('Copy')
  ),
  play(
    'beside a button and a label, as high as their edges',
    EDGES,
    twice('press', 300, 2),
    twice('press', 300, 24),
    twice('labelled', 300, 2),
    twice('labelled', 300, 26)
  ),
  play(
    'a message that is moved into the middle',
    MESSAGE,
    drag([
      ['message', 18, 20],
      ['message', 90, 20],
    ]),
    twice('message', 70, 20),
    click('message', 70, 20),
    drag([
      ['message', 60, 20],
      ['first', 40, 10],
      ['message', 2, 2],
      ['', 300, 590],
    ]),
    edit('Copy')
  ),
  play(
    'in a dialog and beside it',
    DIALOG,
    drag([
      ['title', 20, 10],
      ['words', 40, 10],
      ['', 20, 480],
      ['', 10, 200],
    ]),
    click('words', 40, 10, { shift: true }),
    three('', 20, 480),
    drag([
      ['', 590, 5],
      ['words', 40, 10],
      ['name', 20, 10],
      ['title', 20, 10],
    ]),
    edit('SelectAll'),
    edit('Copy')
  ),
  play(
    'controls that are disabled',
    OFF,
    ...['tick', 'press', 'field', 'long'].flatMap((name) => [
      twice('first', 40, 10),
      click(name, 5, 5),
    ])
  ),
  play(
    'all but what nobody can select or see',
    [
      part(0, 'div', 'nobody sees this', { class: 'hidden' }),
      part(0, 'div', 'nobody selects this', { class: 'none' }),
      block(0, 'div', 'first', 'First'),
      block(0, 'div', 'last', 'Last'),
      part(0, 'div', 'nobody selects this', { class: 'none' }),
      field(0, 'hidden', IN_A_FIELD),
    ],
    edit('SelectAll'),
    edit('Copy')
  ),
  ...LAST.map((lines, i) =>
    play(
      `below the last thing, ${i}`,
      [block(0, 'div', 'first', 'First'), ...lines],
      three('', 300, 400),
      click('first', 300, 10),
      drag([
        ['', 300, 400],
        ['last', 2, 2],
      ]),
      drag([
        ['first', 2, 2],
        ['', 300, 400],
      ])
    )
  ),
  ...BETWEEN.map((lines, i) =>
    play(
      `a copy with ${i} in between`,
      inBlock([
        block(0, 'div', 'first', 'First'),
        lines,
        block(0, 'div', 'last', 'Last'),
      ]),
      edit('SelectAll'),
      edit('Copy')
    )
  ),
  ...keeping(),
];

/** Lines with these names, and what is in one of them. */
const linesOf = (names) =>
  [...names].flatMap((name) => [
    block(0, 'div', name, `Line ${name}`),
    part(1, 'b', ` is ${name}.`),
  ]);
/** What the program shows after somebody has selected something in the lines from a to e. */
const NEXT = [
  ...['abcde', 'abcd', 'abce', 'acde', 'ace', 'ae', 'a', 'xabcde', 'xabce'],
  ...['axcde', 'abcxe', 'dabce', 'bcdea', 'edcba', 'acbde', 'xyz', 'xbydz'],
];
const keeping = () =>
  NEXT.map((names) =>
    play(
      `what stays selected when ${names} take the place of abcde, and back`,
      linesOf('abcde'),
      drag([
        ['b', 20, 10],
        ['d', 60, 10],
      ]),
      show(linesOf(names)),
      show(linesOf('abcde')),
      edit('Copy'),
      edit('SelectAll'),
      show(linesOf(names))
    )
  );

/**
 * The Khmer and the Burmese one have no letters that Chrome finds places inside of, as it does in many others of these
 * languages. Ours has only the places between whole characters.
 */
const WORDS = [
  ...['a', 'in', 'word', 'longer', "don't", '3.5', 'example.com', 'x-ray'],
  ...['(both)', 'end.', 'two\u00a0words', 'é', '漢字', '😀', '“so”', '—'],
  ...['我们在学校学习', 'コンピューターゲーム', 'ภาษาไทยเป็นภาษา'],
  ...['ຂ້ອຍຮຽນພາສາລາວ', 'យើងរៀនភាសានៅសាលា', 'မြန်မာစာကိုသင်ယူ'],
];
export const textOf = (r, most = 8) =>
  Array.from({ length: 1 + r.below(most) }, () => r.of(WORDS)).join(
    r.chance(0.1) ? '  ' : ' '
  );
const INLINE = ['b', 'span', 'code', 'a', 'em'];
const BLOCKS = ['div', 'div', 'h3', 'h4', 'pre', 'section'];
const LOOKS = [
  ...['', '', '', '', 'narrow', 'roomy', 'centered', 'none', 'inner'],
];

/** A control or a picture. */
const thing = (r, depth, look) =>
  r.of([
    () => tick(depth, look),
    () => field(depth, look, IN_A_FIELD),
    () => picture(depth, look, r.of(['', 'A house'])),
    () => choice(depth),
    () => part(depth, 'button', r.of(['Press', 'Press me']), { class: look }),
  ])();

/** What is in a line of text, after some text. */
function parts(r, depth) {
  const out = [];
  let isBehindLabel = false;
  for (let n = r.below(4); n > 0; n--) {
    if (r.chance(0.1)) out.push(part(depth, 'br', ''));
    const tag = r.of(INLINE);
    const given = tag === 'a' && r.chance(0.7) ? [['href', '#x']] : [];
    let look = r.of(['', '', '', '', 'letter', 'letter', 'hidden', 'gone']);
    if (look === 'hidden' && out.at(-1)?.tag === 'br') look = '';
    const text = `${r.of(['', ' '])}${textOf(r, 3)}${r.of(['', ' '])}`;
    // No word touches a label.
    if (look === 'letter' || isBehindLabel) out.push(part(depth, 'span', ' '));
    isBehindLabel = look === 'letter';
    out.push(part(depth, tag, text, { class: look, given }));
    if (r.chance(0.15)) out.push(part(depth + 1, 'b', textOf(r, 2)));
    if (r.chance(0.1)) out.push(...[thing(r, depth, 'line')].flat());
  }
  return out;
}
/** Blocks with names, below each other or in a row. */
function blocks(r, depth, names) {
  const out = [];
  for (let n = 1 + r.below(depth ? 3 : 5); n > 0; n--) {
    const name = `e${names.length}`;
    names.push(name);
    const tag = r.of(BLOCKS);
    if (depth < 3 && r.chance(0.35)) {
      const look = r.of(['', '', 'row', 'column', 'roomy', 'contents', 'none']);
      const inside = blocks(r, depth + 1, names);
      if (look === 'contents' && inside.some(({ tag }) => tag === 'img'))
        inside.push(part(depth + 1, 'span', 'Not last.'));
      out.push(block(depth, 'div', name, '', { class: look }), ...inside);
    } else if (r.chance(0.1)) {
      out.push(block(depth, 'button', name, textOf(r, 2)));
    } else if (r.chance(0.1)) {
      out.push(
        block(depth, 'div', name, 'Beside: '),
        ...[thing(r, depth + 1, 'line')].flat()
      );
    } else {
      const text =
        tag === 'pre'
          ? `${textOf(r, 3)}\n${r.of(['', '\n'])}${textOf(r, 3)}${r.of(['', '\n'])}`
          : r.chance(0.05)
            ? ''
            : textOf(r);
      const look = r.chance(0.05)
        ? r.of(['gone', 'hidden', 'free'])
        : r.of(LOOKS);
      out.push(block(depth, tag, name, text, { class: look }));
      out.push(...parts(r, depth + 1));
    }
  }
  return out;
}

/** What somebody does with the mouse on such a page. */
function deed(r) {
  const at = () => ['', r.below(600), r.below(420)];
  const clicks = r.of([1, 1, 1, 2, 3]);
  const shift = clicks === 1 && r.chance(0.25);
  const [first, ...rest] = [at(), at(), at()];
  if (r.chance(0.15)) return click(...first, { button: 2 });
  return [
    ...Array.from({ length: clicks - 1 }, (_, i) =>
      click(...first, { clicks: i + 1 })
    ),
    r.chance(0.4)
      ? click(...first, { clicks, shift })
      : drag([first, ...rest.slice(r.below(2))], { clicks, shift }),
  ].flat();
}
/** A page by chance, and presses, clicks and drags all over it. */
export function randomSession(seed) {
  const r = randomFrom(seed);
  const page = blocks(r, 0, []);
  if (page.at(-1).tag === 'input') page.push(part(0, 'div', 'The end.'));
  return play(
    `seed ${seed}`,
    page,
    ...Array.from({ length: 12 }, () => deed(r)).flat(),
    edit('Copy')
  );
}
