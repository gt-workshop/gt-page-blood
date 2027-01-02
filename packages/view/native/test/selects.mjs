// What somebody does with a `select` whose list a stylesheet has given its own looks, as sessions with a name.
import { click, key, mouse, named, session, show, wait } from './pages.mjs';

const CSS = `
  select, select::picker(select) { appearance: base-select }
  select { display: flex; align-items: center; width: 160px; height: 30px; margin: 20px }
  select::picker-icon, option::checkmark { display: none }
  select::picker(select) { margin-block: 4px; padding: 10px; border: 1px solid #888; background: #fff }
  #long::picker(select) { max-height: 100px }
  option { padding: 6px 8px }
  :focus-visible { outline: 2px solid #00f }
`;
const HEARS = [
  ...['Focus', 'Blur', 'Input', 'Change', 'KeyDown', 'Click'],
  ...['PointerDown', 'PointerUp', 'MouseDown'],
];
const option = (depth, name, text, given = []) =>
  named(depth, 'option', name, {
    hears: HEARS,
    text,
    given: [['value', name], ...given],
  });
/** A form with a list of five, in which one can't be chosen, between two buttons. */
const form = (value, more = []) => [
  named(0, 'button', 'before', { text: 'Before', hears: ['Focus', 'Blur'] }),
  named(0, 'form', 'form', { hears: ['Submit'] }),
  named(1, 'select', 'list', {
    hears: HEARS,
    given: [['value', value], ...more],
  }),
  option(2, 'apple', 'Apple'),
  option(2, 'banana', 'Banana'),
  option(2, 'cherry', 'Cherry', [['disabled', '']]),
  option(2, 'blueberry', 'Blueberry'),
  option(2, 'elder', 'Élder'),
  named(1, 'button', 'send', { text: 'Send', given: [['type', 'submit']] }),
  named(0, 'label', 'label', { text: 'Fruit', given: [['for', 'list']] }),
  named(0, 'button', 'after', { text: 'After', hears: ['Focus', 'Blur'] }),
];
const long = () => [
  named(0, 'select', 'long', { hears: HEARS, given: [['value', 'row3']] }),
  ...Array.from({ length: 30 }, (_, i) => option(1, `row${i}`, `Row ${i}`)),
];

const keys = (...names) => names.map((name) => key(name));
const play = (name, lines, ...steps) =>
  session([show(lines), ...steps], { css: CSS, name });

export const sessions = () => [
  ...['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'F4'].map((name) =>
    play(
      `${name} opens it`,
      form('blueberry'),
      ...keys('Tab', 'Tab', name, 'ArrowDown', 'ArrowDown', 'Escape', 'Enter')
    )
  ),
  ...['Home', 'End', 'PageDown', 'PageUp', 'Enter', 'Shift+Enter'].map((name) =>
    play(
      `${name} does not open it`,
      form('blueberry'),
      ...keys('Tab', 'Tab', name, 'Shift+ArrowDown', 'Shift+Enter', 'Escape')
    )
  ),
  play(
    'keys with others',
    form('apple'),
    ...keys('Tab', 'Tab', 'Alt+Enter', 'Meta+Enter', 'Control+Enter'),
    ...keys('Meta+ArrowDown', 'Shift+ArrowDown', 'Meta+ArrowDown'),
    ...keys('Alt+ArrowDown', 'Control+ArrowDown', 'Meta+Enter', 'ArrowDown'),
    ...keys('Enter', 'Alt+ArrowUp', 'Shift+Tab', 'Control+ArrowLeft', 'Tab')
  ),
  play(
    'Space opens and chooses',
    form('banana'),
    ...keys('Tab', 'Tab', ' ', 'ArrowDown', ' ', 'Shift+ ', 'ArrowUp', ' '),
    ...keys(' ', ' ', 'Tab', 'Tab')
  ),
  play(
    'Space and Enter with Shift in the list',
    form('apple'),
    ...keys('Tab', 'Tab', ' ', 'ArrowDown', 'Shift+Enter', 'Shift+ '),
    ...keys('ArrowDown', ' ', 'Enter', 'b', 'ArrowUp', ' ')
  ),
  play(
    'through the list',
    form('apple'),
    ...keys('Tab', 'Tab', ' ', 'ArrowUp', 'End', 'ArrowDown', 'ArrowUp'),
    ...keys('ArrowLeft', 'ArrowRight', 'Home', 'PageDown', 'PageUp', 'End'),
    ...keys('Tab', 'ArrowDown', 'ArrowDown', 'Shift+Tab', 'Shift+Tab')
  ),
  play(
    'typing in a closed one',
    form('apple'),
    ...keys('Tab', 'Tab', 'b', 'b', 'b', 'e'),
    wait(1100),
    ...keys('b', ' '),
    wait(1100),
    ...keys('b', 'l'),
    wait(1100),
    ...keys('c'),
    wait(1100),
    ...keys('E', ' '),
    wait(1100),
    ...keys(' ', 'Escape')
  ),
  play(
    'typing in an open one',
    form('apple'),
    ...keys('Tab', 'Tab', 'ArrowDown', 'b', 'b', 'l', ' '),
    wait(1100),
    ...keys('ArrowDown', 'b', 'x', 'Enter')
  ),
  play(
    'presses',
    form('apple'),
    ...click('list'),
    mouse('move', 'banana', 5, 5),
    ...click('banana'),
    ...click('list'),
    ...click('list'),
    ...click('list'),
    ...click('cherry'),
    ...click('banana'),
    ...click('before'),
    ...click('list'),
    ...click('', 500, 450),
    ...click('after')
  ),
  play(
    'keys after the mouse',
    form('apple'),
    ...click('before'),
    ...click('list'),
    ...keys('ArrowDown', 'Escape'),
    ...click('list'),
    ...click('list'),
    ...click('before'),
    ...click('list'),
    ...keys('Enter', 'ArrowDown', 'End', 'Enter')
  ),
  play(
    'from the button into the list',
    form('apple'),
    mouse('down', 'list', 5, 20),
    mouse('move', 'banana', 5, 5),
    mouse('up', 'blueberry', 5, 5),
    mouse('down', 'list', 5, 20),
    mouse('up', '', 500, 450),
    ...click('', 500, 450),
    ...click('list'),
    mouse('down', 'apple', 5, 5),
    mouse('up', 'elder', 5, 5),
    ...click('list'),
    mouse('down', 'apple', 5, 5),
    mouse('up', '', 500, 450),
    ...keys('Escape')
  ),
  play(
    'the room around the options',
    form('apple'),
    ...click('list'),
    ...click('apple', 20, -5),
    ...keys('ArrowDown', 'b'),
    ...click('apple', 20, -5),
    wait(1100),
    ...keys(' ', 'Tab', 'Tab'),
    ...click('list'),
    ...click('apple', 20, -5),
    ...keys('Shift+Tab'),
    ...click('list')
  ),
  play(
    'other buttons',
    form('apple'),
    ...click('list', 5, 5, { button: 2 }),
    ...click('list', 5, 5, { button: 1 }),
    ...click('list'),
    ...click('banana', 5, 5, { button: 2 }),
    ...click('elder', 5, 5, { button: 1 }),
    ...click('elder')
  ),
  play(
    'its label',
    form('apple'),
    ...click('label'),
    ...keys('Escape'),
    ...click('label'),
    ...click('label')
  ),
  play(
    'twice',
    form('apple'),
    ...click('list'),
    ...click('list', 5, 5, { clicks: 2 }),
    ...click('list', 5, 5, { clicks: 3 })
  ),
  play(
    'one that is disabled',
    form('apple', [['disabled', '']]),
    ...keys('Tab', 'Tab'),
    ...click('list'),
    ...click('label')
  ),
  play(
    'the program chooses another while it is open',
    form('apple'),
    ...keys('Tab', 'Tab', 'ArrowDown', 'ArrowDown'),
    show(form('elder')),
    ...keys('ArrowDown', 'Enter', 'ArrowDown')
  ),
  play(
    'a long one',
    long(),
    ...keys('Tab', ' ', 'PageDown', 'PageDown', 'PageUp', 'End', 'PageUp'),
    ...keys('PageUp', 'ArrowUp', 'ArrowUp', 'Home', 'PageUp', 'ArrowDown'),
    ...keys('ArrowDown', 'ArrowDown', 'PageDown', 'End', 'Enter', ' ')
  ),
  play(
    'the wheel over a long one',
    long(),
    ...click('long'),
    mouse('move', 'row3', 5, 5),
    { kind: 'wheel', x: 0, y: 50 },
    { kind: 'wheel', x: 0, y: 500 },
    ...keys('PageDown', 'PageDown', 'ArrowDown'),
    { kind: 'wheel', x: 0, y: -5000 },
    ...keys('PageUp', 'ArrowUp'),
    ...keys('Enter')
  ),
];
