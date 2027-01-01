// What scrolls in a field and around it when somebody or the program goes into it, selects and writes there, as sessions with
// a name. Pressing with Shift in another field than the one with the focus stays out: Chrome gives the focus back then.
import {
  ask,
  click,
  key,
  line,
  mouse,
  named,
  session,
  show,
  wheel,
} from './pages.mjs';

const CSS = `
  input { height: 30px; margin: 10px; padding: 2px 6px }
  textarea { box-sizing: border-box; margin: 10px }
  #tall { height: 180px }
  #gap { height: 60px }
`;
const ADDRESS = `https://example.com/${'long/'.repeat(40)}`;
const LINES = Array.from({ length: 20 }, (_, i) => `Line ${i}`).join('\n');
const HEARS = ['Focus', 'Blur', 'Input', 'Select', 'KeyDown'];
const field = (tag, name, value) =>
  named(1, tag, name, { hears: HEARS, given: [['value', value]] });
const link = field('input', 'link', ADDRESS);
const notes = field('textarea', 'notes', LINES);
const tall = field('textarea', 'tall', LINES);
const other = named(0, 'button', 'other', { text: 'Other', hears: HEARS });
/** A part of the page that is 100 points high and scrolls, with room above and below what is in it. */
const around = (...lines) => [
  named(0, 'div', 'around', { class: 'scroll' }),
  named(1, 'div', 'above', { class: 'high' }),
  ...lines,
  named(1, 'div', 'below', { class: 'high' }),
  other,
];
const keys = (...names) => names.map((name) => key(name));
const play = (name, lines, ...steps) =>
  session([show(lines), ...steps.flat()], { css: CSS, name });
const room = line(0, 'div', { class: 'row' });
/** A part like that with a field below a gap, which can be cut by the edge or out of sight. */
const below = (gap, tag) => [
  named(0, 'button', 'before', { text: 'Before' }),
  named(0, 'div', 'around', { class: 'scroll' }),
  named(1, 'div', gap, { class: gap }),
  named(1, tag, 'notes', { given: [['value', 'One.\nTwo.\nThree.']] }),
  named(1, 'div', 'below', { class: 'high' }),
  named(0, 'button', 'after', { text: 'After' }),
];
const words = ['first', 'second'].map((name) =>
  field('input', name, 'one two three four')
);
/** Selects from one point of a field to another. */
const pull = (name, from, to) => [
  mouse('down', name, from, 20),
  mouse('move', name, to, 20),
  mouse('move', name, to, 20),
  mouse('up', name, to, 20),
];
/** Turns the wheel over the part that scrolls. */
const turn = (y) => [mouse('move', 'around', 300, 50), wheel(0, y)];

export const sessions = () => [
  ...['Focus', 'FocusStill', 'Select'].map((want) =>
    play(
      `a long address: ${want}`,
      [room, link, other],
      ask(want, 'link'),
      keys('Shift+ArrowLeft', 'ArrowLeft', 'Meta+a', 'ArrowRight'),
      ask(want, 'link'),
      keys('Tab'),
      ask(want, 'link'),
      keys('a')
    )
  ),
  play(
    'a long address: Tab',
    [room, link, other],
    keys('Tab', 'End', 'Meta+a', 'Tab', 'Shift+Tab', 'ArrowRight')
  ),
  ...['link', 'notes', 'tall'].flatMap((name) => {
    const lines = around({ link, notes, tall }[name]);
    return [
      play(
        `a field out of sight: ${name}`,
        lines,
        ask('Focus', name),
        turn(-900),
        keys('Meta+a'),
        turn(-900),
        keys('ArrowRight'),
        turn(900),
        keys('ArrowRight', 'Shift+ArrowRight'),
        keys('Meta+c', 'a'),
        turn(-900),
        keys('Meta+z'),
        turn(-900),
        keys('Backspace')
      ),
      play(
        `the focus comes back: ${name}`,
        lines,
        ask('Focus', name),
        keys('Meta+ArrowDown', 'Tab'),
        turn(-900),
        ask('Focus', name),
        keys('Tab'),
        turn(-900),
        ask('FocusStill', name),
        keys('Tab'),
        ask('Select', name),
        keys('Tab', 'Shift+Tab')
      ),
      play(
        `pages: ${name}`,
        lines,
        ask('Focus', name),
        keys('PageDown', 'PageDown', 'PageUp', 'End', 'Home', 'Home', 'Home'),
        turn(-900),
        keys('PageDown', 'Alt+PageDown', 'End', 'End', 'End', 'Shift+Home')
      ),
      play(
        `what is selected comes back: ${name}`,
        lines,
        ask('Focus', name),
        keys('Shift+ArrowRight', 'Shift+ArrowLeft', 'Meta+a', 'Tab'),
        turn(-900),
        ask('Focus', name),
        keys('ArrowLeft', 'Shift+ArrowRight', 'Tab'),
        turn(-900),
        ask('Focus', name)
      ),
    ];
  }),
  ...['input', 'textarea'].flatMap((tag) => [
    play(
      `a cut ${tag}`,
      below('gap', tag),
      keys('Tab', 'Tab', 'Tab', 'Shift+Tab')
    ),
    play(
      `a hidden ${tag}`,
      below('high', tag),
      keys('Tab', 'Tab', 'Tab', 'Shift+Tab')
    ),
    play(
      `a cut ${tag} with the cursor at its end`,
      below('gap', tag),
      click('notes', 20, 20),
      keys('Meta+ArrowDown', 'Tab', 'Shift+Tab', 'a')
    ),
  ]),
  play(
    'the mouse comes back to a field',
    [room, ...words],
    keys('Tab', 'Tab'),
    pull('first', 40, 80),
    pull('first', 60, 100)
  ),
  play(
    'the mouse comes back to a field from nowhere',
    [room, ...words],
    keys('Tab'),
    click('', 300, 300),
    pull('first', 40, 80)
  ),
];
