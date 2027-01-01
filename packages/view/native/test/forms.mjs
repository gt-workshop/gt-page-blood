// What somebody does with a form in which something is missing or wrong, as sessions with a name.
import { ask, click, key, named, session, show } from './pages.mjs';

const CSS = `
  select, select::picker(select) { appearance: base-select }
  select { display: flex; align-items: center; width: 160px; height: 30px }
  select::picker-icon, option::checkmark { display: none }
  select::picker(select) { border: 1px solid #888; background: #fff }
  :focus-visible { outline: 2px solid #00f }
  [hidden] { display: none }
`;
const HEARS = ['Focus', 'Blur', 'Input', 'Change', 'Click'];
const FILL = ['required', ''];

const control = (tag, name, ...given) =>
  named(1, tag, name, { hears: HEARS, given });
const field = (name, ...given) => control('input', name, ...given);
const option = (name, value = name) =>
  named(2, 'option', `choice-${name}`, {
    text: name,
    given: [['value', value]],
  });
/** A form between two buttons, with one more button that sends it. */
const form = (...lines) => [
  named(0, 'button', 'before', { text: 'Before', hears: ['Focus', 'Blur'] }),
  named(0, 'form', 'form', { hears: ['Submit'] }),
  ...lines.flat(),
  named(1, 'button', 'send', {
    text: 'Send',
    hears: ['Focus', 'Blur', 'Click'],
    given: [['type', 'submit']],
  }),
  named(0, 'button', 'after', { text: 'After', hears: ['Focus', 'Blur'] }),
];
const keys = (...names) => names.map((name) => key(name));
const complain = (name, text, keeps = false) =>
  ask('Complain', { name, text, keeps });
const play = (name, lines, ...steps) =>
  session([show(lines), ...steps], { css: CSS, name });

export const sessions = () => [
  play(
    'a field without text',
    form(field('title', FILL)),
    click('send'),
    ...keys('a'),
    click('send'),
    ...keys('Shift+Tab', 'Backspace'),
    click('send')
  ),
  play(
    'Enter in a field without text',
    form(field('title', FILL)),
    ...keys('Tab', 'Tab', 'Enter', 'Enter', 'a', 'Enter', 'Backspace', 'Enter')
  ),
  play(
    'one after the other',
    form(
      field('first', FILL),
      field('second'),
      field('third', FILL),
      control('textarea', 'fourth', FILL)
    ),
    ...['a', 'b', 'c'].flatMap((letter) => [click('send'), key(letter)]),
    click('send'),
    click('first'),
    ...keys('Backspace', 'Enter', 'd', 'Enter')
  ),
  // Nobody hears of a switch here, because one that the program draws without a state goes back to where it was.
  play(
    'switches',
    [
      named(0, 'form', 'form', { hears: ['Submit'] }),
      ...[
        ['checkbox', 'agrees', FILL],
        ['radio', 'red', ['name', 'color']],
        ['radio', 'green', ['name', 'color'], FILL],
        ['radio', 'blue', ['name', 'color']],
      ].map(([kind, name, ...given]) =>
        named(1, 'input', name, { given: [['type', kind], ...given] })
      ),
      named(1, 'button', 'send', { given: [['type', 'submit']] }),
    ],
    click('send'),
    ...keys(' '),
    click('send'),
    ...keys(' '),
    click('agrees'),
    click('send'),
    ...keys(' '),
    click('send')
  ),
  play(
    'a list',
    form(
      control('select', 'fruit', FILL, ['value', '']),
      option('None', ''),
      option('Apple'),
      option('Banana')
    ),
    click('send'),
    ...keys('ArrowDown', 'ArrowDown', 'Enter'),
    click('send')
  ),
  play(
    'nobody can correct these',
    form(
      field('off', FILL, ['disabled', '']),
      field('fixed', FILL, ['readonly', '']),
      field('grey', ['type', 'checkbox'], FILL, ['disabled', ''])
    ),
    click('send')
  ),
  play(
    'nobody can see this one',
    form(field('unseen', FILL, ['hidden', ''])),
    click('send'),
    show(form(field('unseen', FILL, ['hidden', '']), field('title', FILL))),
    click('send'),
    ...keys('a', 'Enter')
  ),
  play(
    'what the program has against a text',
    form(field('title', ['value', 'words'])),
    complain('title', 'Somebody has used this title'),
    click('send'),
    ...keys('a', 'Enter'),
    complain('title', 'Somebody has used this one too'),
    ...keys('Enter', 'ArrowLeft', 'Enter', 'Tab', 'Shift+Tab', 'Enter')
  ),
  play(
    'the cursor stays where it is',
    form(field('title', ['value', 'words'])),
    click('title', 20, 10),
    complain('title', 'Somebody has used this title', true),
    ...keys('a', 'Enter'),
    click('before'),
    complain('title', 'Somebody has used this title', true),
    ...keys('b', 'Enter')
  ),
  play(
    'two complaints',
    form(field('first', ['value', 'one']), field('second', ['value', 'two'])),
    complain('first', 'Too short'),
    complain('second', 'Too long'),
    ...keys('Enter'),
    complain('second', 'Too wide'),
    ...keys('Enter', 'Backspace', 'Enter'),
    complain('nobody', 'Nobody is there'),
    ...keys('Shift+Tab', 'Enter')
  ),
  play(
    'the program complains about one that has to be filled in',
    form(field('title', FILL)),
    complain('title', 'Not like this'),
    ...keys('a', 'Backspace', 'Enter'),
    complain('title', 'Not like this'),
    ...keys('Tab', 'Shift+Tab')
  ),
  play(
    'one that is scrolled out of sight',
    [
      named(0, 'form', 'form', { hears: ['Submit'] }),
      named(1, 'div', 'area', { class: 'scroll' }),
      named(2, 'input', 'title', { given: [FILL], hears: HEARS }),
      named(2, 'div', 'high', { class: 'high' }),
      named(2, 'button', 'send', { text: 'Send', given: [['type', 'submit']] }),
    ],
    ...keys('Tab', 'Tab', 'Enter', 'a'),
    click('area', 5, 90),
    ...keys('Tab', 'Enter')
  ),
  play(
    'it is right without anybody',
    form(field('title', FILL)),
    click('send'),
    show(form(field('title', FILL, ['value', 'words']))),
    click('send'),
    show(form(field('title', FILL, ['value', '']))),
    click('send'),
    show(form(field('title', ['value', '']))),
    click('send')
  ),
];
