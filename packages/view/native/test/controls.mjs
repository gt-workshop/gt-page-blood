// What somebody does with the parts that Chrome gives its own controls, as sessions with a name: the cross of a search field
// and the corner of a long one.
import { click, key, mouse, named, session, show } from './pages.mjs';

const CSS = `
  input { height: 30px; margin: 10px; padding: 2px 6px }
  #small { font-size: 12px }
  #large { font-size: 22px }
  textarea { box-sizing: border-box; margin: 10px; resize: vertical }
  #least { min-height: 50px; max-height: 90px }
  #short { height: auto; field-sizing: content }
`;
const HEARS = [
  ...['Focus', 'Blur', 'Input', 'Change', 'Select', 'KeyDown', 'Click'],
  ...['PointerDown', 'PointerUp', 'MouseDown', 'DoubleClick'],
];
const field = (name, value, given = []) =>
  named(0, 'input', name, {
    hears: HEARS,
    given: [['type', 'search'], ['value', value], ...given],
  });
const area = (name, value, given = []) =>
  named(0, 'textarea', name, {
    hears: [...HEARS, 'MouseMove'],
    given: [['value', value], ...given],
  });
const other = named(0, 'button', 'other', { text: 'Other', hears: HEARS });
const play = (name, lines, ...steps) =>
  session([show(lines), ...steps], { css: CSS, name });
const keys = (...names) => names.map((name) => key(name));

// The fields are 150 points wide and 30 high. With letters of 16 points the cross is 10.5 points large, and 10 from the edge.
// Chrome says that a press on it puts the cursor before the text. That isn't true, as the next letter shows: it still comes
// where the cursor was. So that both say the same, it is at the start already where a session begins with such a press.
const CROSS = [134, 15];
const TEXT = [20, 15];
const START = [7, 15];

const search = () => [
  play(
    'the cross of a field without the focus',
    [field('find', 'tiger lion'), other],
    ...click('find', ...START),
    ...click('other'),
    ...click('find', ...CROSS),
    ...click('find', ...CROSS),
    ...click('other')
  ),
  play(
    'the cross of a field with the focus',
    [field('find', 'tiger lion'), other],
    ...click('find', ...TEXT),
    ...click('find', ...CROSS),
    ...keys('Meta+z', 'a', 'b'),
    ...click('find', ...CROSS),
    ...keys('Tab', 'Tab')
  ),
  play(
    'around the cross',
    [field('find', 'tiger lion'), other],
    ...[
      [126, 15],
      [141, 15],
      [134, 8],
      [134, 22],
    ].flatMap((at) => click('find', ...at)),
    ...click('find', 130, 10),
    ...keys('a'),
    ...click('find', 139, 20)
  ),
  play(
    'from the cross into the text, and back',
    [field('find', 'tiger lion'), other],
    ...click('find', ...START),
    mouse('down', 'find', ...CROSS),
    mouse('move', 'find', ...TEXT),
    mouse('up', 'find', ...TEXT),
    mouse('down', 'find', ...TEXT),
    mouse('move', 'find', ...CROSS),
    mouse('up', 'find', ...CROSS),
    // While a text is selected, Chrome would say so again at the end of any press.
    ...click('find', ...START),
    mouse('down', 'find', ...CROSS),
    mouse('move', '', 400, 400),
    mouse('up', '', 400, 400),
    mouse('down', 'find', ...CROSS),
    mouse('move', '', 400, 400),
    mouse('move', 'find', ...CROSS),
    mouse('up', 'find', ...CROSS)
  ),
  play(
    'the cross twice, and with Shift',
    [field('find', 'tiger lion'), other],
    ...click('find', ...START),
    ...click('find', ...CROSS),
    ...click('find', ...CROSS, { clicks: 2 }),
    ...keys('a', 'b'),
    ...click('find', ...CROSS, { shift: true })
  ),
  ...[
    ['small', 130],
    ['large', 128],
  ].map(([size, before]) =>
    play(
      `the cross of a field with ${size} letters`,
      [field(size, 'tiger lion'), other],
      ...click(size, before, 15),
      ...click(size, before + 2, 15)
    )
  ),
  ...[
    ['disabled', ''],
    ['readonly', ''],
  ].map((given) =>
    play(
      `no cross while it is ${given[0]}`,
      [field('find', 'tiger lion', [given]), other],
      ...click('find', ...CROSS),
      ...keys('Escape', 'Tab')
    )
  ),
  play(
    'Escape',
    [field('find', 'tiger lion'), other],
    ...keys('Tab', 'Escape', 'Escape', 'Meta+z', 'a', 'Shift+Escape', 'b'),
    ...keys('Tab')
  ),
  play(
    'Escape in another field',
    [named(0, 'input', 'name', { hears: HEARS, given: [['value', 'a']] })],
    ...keys('Tab', 'Escape')
  ),
  play(
    'a long text ends before the cross',
    [field('find', 'tiger lion tiger lion tiger lion tiger')],
    ...click('find', 120, 15),
    ...keys('End'),
    ...click('find', 120, 15),
    ...click('find', 100, 15)
  ),
];

// A long field is 200 points wide and 64 high, and its corner is 15 points large inside of the border.
const pull = (at, from, ...to) => [
  mouse('down', at, ...from),
  ...to.map(([x, y]) => mouse('move', at, x, y)),
];
const corner = () => [
  play(
    'the corner makes it higher, and lower again',
    [area('notes', 'One.'), other],
    ...pull('notes', [192, 56], [192, 76], [150, 106], [192, 20]),
    mouse('move', '', 200, 0),
    mouse('move', '', 200, 120),
    mouse('up', '', 200, 120),
    mouse('move', 'notes', 20, 20),
    ...click('notes', 20, 20),
    show([area('notes', 'One.\nTwo.'), other])
  ),
  play(
    'around the corner',
    [area('notes', 'One.'), other],
    ...[
      [183, 56],
      [192, 47],
      [199, 56],
      [192, 63],
    ].flatMap(([x, y]) => [
      ...pull('notes', [x, y], [x, y + 9]),
      mouse('up', 'notes', x, y + 9),
    ]),
    ...pull('notes', [184, 48], [184, 58]),
    mouse('up', 'notes', 184, 58)
  ),
  play(
    'the focus stays where it is',
    [area('notes', 'One.'), other],
    ...keys('Tab', 'Tab'),
    ...pull('notes', [192, 56], [192, 86]),
    mouse('up', 'notes', 192, 86),
    ...click('notes', 20, 20),
    ...pull('notes', [192, 86], [192, 66]),
    mouse('up', 'notes', 192, 66),
    ...keys('a', 'Tab')
  ),
  play(
    'the least and the most',
    [area('least', 'One.'), other],
    ...pull('least', [192, 56], [192, 76], [192, 96], [192, 36], [192, 16]),
    mouse('up', 'least', 192, 16)
  ),
  play(
    'one that is as high as its text',
    [area('short', 'One.\nTwo.\nThree.'), other],
    ...pull('short', [192, 64], [192, 104]),
    mouse('up', 'short', 192, 104),
    show([area('short', 'One.'), other])
  ),
  play(
    'the other button, and a field that is disabled',
    [area('notes', 'One.', [['disabled', '']]), other],
    mouse('down', 'notes', 192, 56, { button: 2 }),
    mouse('move', 'notes', 192, 76),
    mouse('up', 'notes', 192, 76, { button: 2 }),
    ...pull('notes', [192, 56], [192, 76]),
    mouse('up', 'notes', 192, 76)
  ),
];

export const sessions = () => [...search(), ...corner()];
