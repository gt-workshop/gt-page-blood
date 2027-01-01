// What dialogs, menus, windows beside a text and rows that somebody drags do, as sessions with a name. They go through what
// packages/view/dom/test/behaviors.test.mjs holds for the website.
import {
  ask,
  click,
  key,
  mouse,
  named,
  resize,
  session,
  show,
  swap,
  wheel,
} from './pages.mjs';

const CSS = `
  button { width: 100px; height: 26px }
  input { box-sizing: border-box; height: 30px }
  dialog { position: fixed; inset: 0; width: 320px; height: fit-content; max-width: none; max-height: 400px; box-sizing: border-box;
    margin: auto; margin-top: var(--dialog-top, auto); padding: 0; border: 1px solid #888; background: #fff; overflow: hidden }
  dialog:not(:open) { display: none }
  .dialog-body { overflow: auto }
  .area { height: 300px; overflow: auto; position: relative }
  .dropdown { position: relative; width: 100px }
  .menu { position: absolute; top: 100% }
  .menu[data-above] { top: auto; bottom: 100% }
  .menu[inert] { display: none }
  [popover] { position: fixed; inset: auto; margin: 0; padding: 0; border: 0; background: #fff }
  [popover]:not(:popover-open) { display: none }
  .row { display: block; gap: 0; width: 100px; height: 30px; padding: 0; border: 0 }
  :focus-visible { outline: 2px solid #00f }
`;
const play = (name, ...steps) => session(steps, { css: CSS, name });
const keys = (...names) => names.map((name) => key(name));
const block = (depth, name, height) =>
  named(depth, 'div', name, { style: [['height', `${height}px`]] });
const button = (depth, name, given = []) =>
  named(depth, 'button', name, {
    text: name,
    given,
    hears: ['Focus', 'Blur', 'Click'],
  });

const opener = button(0, 'opener');
/** What is behind a dialog. With two buttons, Tab stays in the page. */
const behind = [opener, button(0, 'other')];
const field = named(3, 'input', 'field', {
  given: [['value', 'name']],
  hears: ['Focus', 'Blur', 'Input', 'Change'],
});
const problem = named(2, 'p', 'problem', { class: 'dialog-error', raw: true });
/** Two buttons, and a dialog with a form in it. */
const dialog = (state = {}, ...inside) => [
  ...behind,
  named(0, 'dialog', 'dialog', {
    given: [['closedby', state.dirty || state.busy ? 'none' : 'any']],
    hears: ['Dismiss'],
    behavior: {
      $: 'Dialog',
      _0: {
        ...{ loading: false, asking: false, dirty: false, busy: false },
        ...{ disabled: false, destructive: false, invalid: '', reports: false },
        ...state,
      },
    },
  }),
  named(1, 'form', 'form', { hears: ['Submit'] }),
  named(2, 'div', 'body', { class: 'dialog-body' }),
  ...inside,
  button(2, state.asking ? 'keep' : 'cancel', [
    ['type', 'button'],
    ['data-dismiss', ''],
  ]),
  button(2, 'command', [
    ['type', 'submit'],
    ...(state.disabled || state.busy ? [['disabled', '']] : []),
  ]),
];

const dialogs = () => [
  play(
    'a dialog starts on its field and gives the focus back',
    show(behind),
    ask('Focus', 'opener'),
    show(dialog({}, field)),
    ...keys('b', 'Tab', 'Tab', 'Tab', 'Tab', 'Shift+Tab'),
    show(behind),
    ...keys('Enter')
  ),
  play(
    'who opened a dialog with the mouse gets no ring back',
    show(behind),
    click('opener'),
    show(dialog({}, field)),
    click('cancel'),
    show(behind),
    ...keys('Tab')
  ),
  play(
    'something new gets the focus while a dialog goes',
    show(button(0, 'old')),
    ask('Focus', 'old'),
    show(button(0, 'old'), dialog({}, field).slice(behind.length)),
    swap([button(0, 'new')], { $: 'Focus', _0: 'new' }),
    ...keys('Enter')
  ),
  play(
    'without a field it starts on its command, or on the way out',
    show(dialog()),
    show(behind),
    show(dialog({ destructive: true }, field)),
    ...keys('Enter'),
    show(behind),
    show(dialog({ disabled: true }))
  ),
  play(
    "a button that doesn't say what it does sends the form, but the dialog doesn't start on it",
    show(dialog({}, button(3, 'plain'), field)),
    ...keys('Enter')
  ),
  play(
    'a dialog waits for what it shows',
    show(dialog({ loading: true })),
    ...keys('Tab', 'Tab'),
    show(dialog({}, field)),
    ...keys('c')
  ),
  play(
    'Escape asks the program, unless a command is at work',
    show(dialog({}, field)),
    ...keys('Escape'),
    show(dialog({ busy: true }, field)),
    ...keys('Escape'),
    show(dialog({ dirty: true }, field)),
    ...keys('Escape', 'Meta+Enter', 'Enter')
  ),
  play(
    'a press beside a dialog asks the program, unless a command is at work',
    show(dialog({}, field)),
    mouse('down', 'field', 20, 10),
    mouse('move', '', 20, 400),
    mouse('up', '', 20, 400),
    mouse('down', '', 20, 400),
    mouse('move', 'field', 20, 10),
    mouse('up', 'field', 20, 10),
    click('', 20, 400),
    show(dialog({ busy: true }, field)),
    click('', 20, 400),
    show(dialog({ dirty: true }, field)),
    click('', 20, 400),
    show(dialog({}, field)),
    click('other'),
    show(behind),
    click('other')
  ),
  play(
    'a dialog at work that goes away stays away',
    show(behind),
    ask('Focus', 'opener'),
    show(dialog({ busy: true })),
    show(behind)
  ),
  play(
    'a command that fails gets the focus back, and so does its field',
    show(dialog()),
    show(dialog({ busy: true })),
    show(dialog()),
    show(dialog({ invalid: 'Too long' }, field, problem)),
    ...keys('Enter'),
    show(dialog({ busy: true }, field)),
    show(dialog({ invalid: 'Too wide' }, field, problem)),
    show(dialog({}, field))
  ),
  play(
    'a dialog that asks keeps its size',
    show(dialog({ dirty: true, reports: true }, field)),
    show(
      dialog(
        { dirty: true, reports: true, asking: true },
        field,
        block(3, 'more', 90)
      )
    ),
    resize(500, 480),
    show(dialog({ dirty: true, reports: true }, field)),
    resize(560, 300)
  ),
  play(
    'a dialog that has asked leaves the focus where somebody went',
    show(dialog({ dirty: true, asking: true }, field)),
    ask('Focus', 'command'),
    show(dialog({ dirty: true }, field)),
    show(dialog({ dirty: true, asking: true }, field)),
    ...keys('Enter'),
    show(dialog({ dirty: true }, field))
  ),
  play(
    'a dialog that is higher than it may be scrolls in its body',
    show(
      dialog({}, field, block(3, 'high', 700)).map((one) =>
        one.key === 'body' ? { ...one, style: [['max-height', '250px']] } : one
      )
    ),
    mouse('move', 'body', 20, 100),
    wheel(0, 180),
    wheel(0, 900),
    ...keys('Tab', 'Shift+Tab')
  ),
];

const dropdown = (state = {}, filler = 0) => [
  named(0, 'div', 'area', { class: 'area' }),
  block(1, 'filler', filler),
  named(1, 'div', 'dropdown', {
    class: 'dropdown',
    hears: ['Dismiss'],
    behavior: {
      $: 'Dropdown',
      _0: { open: false, last: false, within: 'area', ...state },
    },
  }),
  button(2, 'button'),
  named(2, 'div', 'menu', {
    class: 'menu',
    given: state.open ? [] : [['inert', '']],
  }),
  ...['first', 'second', 'third'].map((name) => button(3, name)),
  button(0, 'outside'),
];
const step = (to) => ask('Step', { name: 'menu', to });
const dropdowns = () => [
  play(
    'a menu opens with the focus on an item and closes elsewhere',
    show(dropdown()),
    show(dropdown({ open: true })),
    show(dropdown()),
    show(dropdown({ open: true, last: true })),
    click('outside'),
    show(dropdown()),
    click('outside'),
    show(dropdown({ open: true })),
    click('second'),
    show(dropdown())
  ),
  play(
    'the keys in a menu',
    show(dropdown()),
    ask('Focus', 'button'),
    show(dropdown({ open: true })),
    ...['Next', 'Next', 'Next', 'Previous', 'First', 'Last'].map(step),
    ...keys('Tab'),
    show(dropdown()),
    ...keys('Shift+Tab')
  ),
  play(
    'its button is not elsewhere',
    show(dropdown({ open: true })),
    click('button'),
    show(dropdown()),
    click('button'),
    show(dropdown({ open: true })),
    click('area', 300, 100)
  ),
  play(
    'a menu opens upwards when that leaves more of it in sight',
    show(dropdown({}, 250)),
    show(dropdown({ open: true }, 250)),
    show(dropdown({}, 20)),
    show(dropdown({ open: true }, 20)),
    show(dropdown({}, 600)),
    show(dropdown({ open: true }, 600))
  ),
];

/** A menu at a place of the window. */
const floating = (place) => [
  button(0, 'before'),
  named(0, 'div', 'floating', {
    given: [
      ['popover', 'manual'],
      ['tabindex', '-1'],
    ],
    style: [['width', '200px']],
    hears: ['Dismiss'],
    behavior: { $: 'Floating', _0: { keyboard: false, ...place } },
  }),
  button(1, 'item'),
  button(1, 'another'),
  named(0, 'div', 'scroller', { class: 'scroll' }),
  block(1, 'high', 300),
];
const closed = floating({ x: 0, y: 0 }).filter(({ depth, key: name }) =>
  name === 'high' ? true : depth === 0 && name !== 'floating'
);
const floatings = () => [
  play(
    'a menu at the pointer stays in the window',
    show(closed),
    ask('Focus', 'before'),
    show(floating({ x: 50, y: 60 })),
    ...keys('Tab', 'Tab', 'Shift+Tab'),
    show(closed),
    show(floating({ x: 580, y: 2, keyboard: true })),
    show(floating({ x: 30, y: 490, keyboard: true })),
    show(closed)
  ),
  play(
    'another width leaves it open, and another height does not',
    show(floating({ x: 50, y: 60 })),
    resize(580, 500),
    resize(580, 480)
  ),
  play(
    'a press elsewhere closes it',
    show(floating({ x: 150, y: 160 })),
    click('item'),
    click('', 10, 400),
    show(closed),
    show(floating({ x: 150, y: 160 })),
    ask('Focus', 'before')
  ),
  play(
    'it closes when something below it scrolls',
    show(floating({ x: 250, y: 10 })),
    mouse('move', 'scroller', 20, 20),
    wheel(0, 40)
  ),
];

/** A field with a list of sizes below it. */
const list = (item, count = 60, above = 0) => [
  block(0, 'above', above),
  named(0, 'div', 'picker'),
  named(1, 'input', 'size', { hears: ['Focus', 'Blur'] }),
  named(1, 'div', 'list', {
    given: [['popover', 'manual']],
    style: [
      ['overflow', 'auto'],
      ['width', '90px'],
    ],
    behavior: { $: 'Below', item },
  }),
  ...Array.from({ length: count }, (_, i) => block(2, `row${i}`, 20)),
];
/** Something below a field that the program makes into something else. */
const changing = (behavior) => [
  named(0, 'div', 'picker'),
  named(1, 'input', 'size', { hears: ['Focus', 'Blur'] }),
  named(1, 'div', 'changing', {
    given: [['tabindex', '-1'], ...(behavior ? [['popover', 'manual']] : [])],
    style: [
      ['overflow', 'auto'],
      ['width', '90px'],
    ],
    hears: ['Dismiss'],
    ...(behavior && { behavior }),
  }),
  ...Array.from({ length: 60 }, (_, i) => block(2, `row${i}`, 20)),
];
const lists = () => [
  play(
    'a list opens below its field and shows its item',
    show(list(0)),
    show(list(50)),
    show(list(3)),
    show(list(5, 12)),
    resize(600, 200),
    show(list(11, 12))
  ),
  play(
    'a list has less room further down',
    show(list(20, 60, 300)),
    show(list(21, 60, 420)),
    resize(600, 700)
  ),
  play(
    'what was something else opens too, and closes with that',
    show(changing()),
    show(changing({ $: 'Below', item: 50 })),
    show(changing({ $: 'Floating', _0: { keyboard: false, x: 200, y: 100 } })),
    resize(600, 300),
    show(changing()),
    show(changing({ $: 'Below', item: 3 })),
    show(changing())
  ),
];

/** An area that scrolls, with a text in it, and a window beside the word `guide`. */
const beside = (state, { above = 0, inside = [], ...size } = {}) => [
  button(0, 'outside'),
  named(0, 'div', 'area', { class: 'area' }),
  block(1, 'above', above),
  named(1, 'div', 'text', {
    given: [['tabindex', '0']],
    text: 'Read the guide today.',
  }),
  block(1, 'below', 900),
  ...(state
    ? [
        named(0, 'section', 'window', {
          given: [['popover', 'auto']],
          style: Object.entries({ width: '200px', height: '60px', ...size }),
          hears: ['Dismiss'],
          behavior: {
            $: 'Beside',
            _0: {
              ...{
                of: 'text',
                from: 9,
                to: 14,
                stays: false,
                room: 0,
                turn: 0,
              },
              ...state,
            },
          },
        }),
        ...inside,
      ]
    : []),
];
/** Rows, and a window beside the text below them. */
const listed = (...names) => [
  named(0, 'div', 'list', { hears: ['Click'] }),
  ...names.map((name) =>
    named(1, 'button', name, { class: 'row', text: name, hears: ['Click'] })
  ),
  named(0, 'div', 'text', { text: 'Read the guide today.' }),
  ...beside({}).slice(5),
];
const scrolled = (y) => [mouse('move', 'area', 400, 100), wheel(0, y)];
const item = button(1, 'item');
const windows = () => [
  play(
    'a window opens beside its text and follows it',
    show(beside({})),
    // Chrome only finds out with the next size or scroll that the text is somewhere else, and ours at once.
    show(beside()),
    show(beside({}, { above: 250 })),
    ...scrolled(100),
    show(beside({}, { above: 250, height: '150px' })),
    ...scrolled(-100),
    resize(600, 400),
    show(beside({}, { above: 250, height: '170px' })),
    resize(600, 700),
    show(beside({}, { above: 250, width: '580px' })),
    show(beside())
  ),
  play(
    'a window keeps room for a message',
    show(beside()),
    resize(600, 400),
    ...[0, 53].map((room) =>
      show(
        beside(
          { room },
          { above: 270, height: 'auto', inside: [block(1, 'inside', 60)] }
        )
      )
    ),
    show(
      beside(
        { room: 53 },
        {
          ...{ above: 270, height: 'auto' },
          inside: [
            block(1, 'inside', 60),
            named(1, 'p', 'message', {
              raw: true,
              given: [['role', 'alert']],
              style: [
                ['height', '41px'],
                ['margin', '12px 0 0'],
              ],
            }),
          ],
        }
      )
    )
  ),
  play(
    'a window closes when its text is out of sight, unless it stays',
    show(beside({ stays: true })),
    ...scrolled(200),
    show(beside({})),
    show(beside()),
    ...scrolled(-200),
    show(beside({}))
  ),
  play(
    'a window closes when somebody goes elsewhere, and can open again',
    show(beside({}, { inside: [item] })),
    ask('Focus', 'item'),
    ask('Focus', 'text'),
    ask('Focus', 'outside'),
    show(beside({ turn: 1 }, { inside: [item] })),
    click('text'),
    show(beside({ turn: 2 }, { inside: [item] })),
    click('item'),
    click('area', 300, 200),
    show(beside({ turn: 3 }, { inside: [item] })),
    ...keys('Tab', 'Tab', 'Tab', 'Escape'),
    show(beside())
  ),
  play(
    'nothing closes for a row that is taken out and put back further down',
    show(listed('a', 'b', 'c')),
    mouse('down', 'a', 10, 10),
    show(listed('b', 'c', 'a')),
    mouse('up', 'b', 10, 10),
    // For one that goes up, the others go down.
    mouse('down', 'a', 10, 10),
    show(listed('a', 'b', 'c')),
    mouse('up', 'c', 10, 10)
  ),
];

/** Rows of 30 pixels in an area that scrolls in 300 pixels. The first 50 belong to something else. */
const rows = (names) => [
  named(0, 'div', 'area', { class: 'window area' }),
  block(1, 'above', 50),
  named(1, 'div', 'rows', {
    class: 'rows',
    style: [['padding-bottom', '20px']],
  }),
  ...names.map((name) =>
    named(2, 'button', name, {
      class: 'row',
      text: name,
      hears: ['Click', 'Drag'],
      behavior: { $: 'Draggable', _0: { area: 'rows', within: 'window' } },
    })
  ),
];
const LETTERS = ['a', 'b', 'c'];
const at = (what, x, y) => mouse(what, '', x, y);
const drags = () => [
  play(
    'a row is dragged over others, and the click after that does nothing',
    show(rows(LETTERS)),
    at('down', 10, 62),
    ...[66, 90, 145, 170, 111].map((y) => at('move', 10, y)),
    at('up', 10, 111),
    ...click('a')
  ),
  play(
    'a press without a drag is a click, and so is a key after a drag',
    show(rows(LETTERS)),
    at('down', 10, 60),
    at('up', 10, 60),
    at('down', 10, 60),
    at('move', 10, 100),
    at('up', 10, 100),
    ask('Focus', 'a'),
    ...keys('Enter', ' ')
  ),
  play(
    'Escape gives a drag up, and so does a row that goes away',
    show(rows(LETTERS)),
    at('down', 10, 60),
    at('move', 10, 100),
    ...keys('Escape'),
    at('move', 10, 110),
    at('up', 10, 110),
    at('down', 10, 60),
    at('move', 10, 100),
    show(rows(['b', 'c'])),
    at('move', 10, 110),
    at('up', 10, 110)
  ),
  play(
    'only the first button of the mouse drags',
    show(rows(LETTERS)),
    mouse('down', '', 10, 60, { button: 2 }),
    mouse('up', '', 10, 60, { button: 2 }),
    at('move', 10, 100),
    at('down', 10, 100),
    at('move', 14, 97),
    at('move', 16, 97),
    at('up', 16, 97)
  ),
];

const heard = (height) => [
  named(0, 'div', 'list', {
    hears: ['Scroll'],
    style: [
      ['height', `${height}px`],
      ['overflow', 'auto'],
    ],
  }),
  block(1, 'high', 900),
];
const scrolling = () => [
  play(
    'a list says how far it is scrolled and how high it is',
    show(heard(100)),
    mouse('move', 'list', 20, 20),
    wheel(0, 250),
    show(heard(140)),
    wheel(0, 900),
    show(heard(200))
  ),
];

export const sessions = () =>
  [dialogs, dropdowns, floatings, lists, windows, drags, scrolling].flatMap(
    (some) => some()
  );
