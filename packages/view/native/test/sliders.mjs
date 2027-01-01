// What somebody does with a slider, as sessions with a name.
import { click, key, mouse, named, session, show } from './pages.mjs';

const CSS = `
  input { appearance: none; margin: 20px; padding: 0; border: 0; width: 196px; height: 36px; background: #eee }
  input::-webkit-slider-thumb { appearance: none; box-sizing: border-box; width: 16px; height: 16px; background: #888 }
  :focus-visible { outline: 2px solid #00f }
`;
const HEARS = [
  ...['Focus', 'Blur', 'Input', 'Change', 'KeyDown', 'Click', 'MouseDown'],
  ...['PointerDown', 'PointerUp', 'LostCapture'],
];
const slider = (value, more = []) => [
  named(0, 'button', 'before', { text: 'Before', hears: ['Focus', 'Blur'] }),
  named(0, 'input', 'slider', {
    hears: HEARS,
    given: [
      ...[
        ['type', 'range'],
        ['min', '1'],
        ['max', '13'],
        ['value', value],
      ],
      ...more,
    ],
  }),
  named(0, 'label', 'label', { text: 'Grade', given: [['for', 'slider']] }),
  named(0, 'button', 'after', { text: 'After', hears: ['Focus', 'Blur'] }),
];
const keys = (...names) => names.map((name) => key(name));
const play = (name, lines, ...steps) =>
  session([show(lines), ...steps], { css: CSS, name });

/** The middle of the handle for a number, counted from the corner of the slider. */
const at = (number) => 8 + ((196 - 16) * (number - 1)) / 12;
const press = (x, y = 18, more) => mouse('down', 'slider', x, y, more);
const move = (x, y = 18) => mouse('move', 'slider', x, y);
const release = (x, y = 18, more) => mouse('up', 'slider', x, y, more);

const NAMES = [
  ...['ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown'],
  ...['PageUp', 'PageDown', 'Home', 'End'],
];
export const sessions = () => [
  // The program says after each step what the slider holds, so that every key starts from the same number.
  ...NAMES.map((name) =>
    play(
      name,
      slider('5'),
      ...keys('Tab', 'Tab'),
      ...['', 'Shift+', 'Alt+', 'Meta+', 'Control+'].flatMap((held) => [
        key(held + name),
        show(slider('6')),
      ])
    )
  ),
  play(
    'keys at the ends',
    slider('1'),
    ...keys('Tab', 'Tab', 'ArrowLeft', 'PageDown', 'Home'),
    show(slider('13')),
    ...keys('ArrowRight', 'PageUp', 'End')
  ),
  play(
    'keys that are for something else',
    slider('5'),
    ...keys('Tab', 'Tab', 'a', '5', ' ', 'Enter', 'Escape', 'Backspace'),
    ...keys('Tab', 'ArrowLeft', 'Shift+Tab', 'Shift+Tab')
  ),
  play(
    'presses beside the handle',
    slider('5'),
    ...[at(1), at(4) - 1, at(9), at(13), 1, 195].flatMap((x) => [
      press(x),
      release(x),
      show(slider('5')),
    ])
  ),
  play(
    'a press on the handle moves nothing',
    slider('5'),
    ...[at(5), at(5) - 7, at(5) + 7].flatMap((x) => [press(x), release(x)]),
    ...click('slider', at(5), 3),
    ...click('slider', at(5), 33)
  ),
  play(
    'the handle follows the mouse',
    slider('5'),
    press(at(5) + 6),
    move(at(5) + 7),
    move(at(6)),
    show(slider('6')),
    move(at(9), 200),
    show(slider('9')),
    move(-50, -10),
    show(slider('1')),
    move(400),
    show(slider('13')),
    release(400),
    move(at(3))
  ),
  play(
    'there and back',
    slider('5'),
    press(at(5)),
    move(at(7)),
    show(slider('7')),
    move(at(5)),
    show(slider('5')),
    release(at(5))
  ),
  play(
    'the program chooses another number meanwhile',
    slider('5'),
    press(at(7)),
    show(slider('2')),
    move(at(8)),
    release(at(8)),
    ...keys('ArrowLeft')
  ),
  play(
    'other buttons',
    slider('5'),
    press(at(9), 18, { button: 2 }),
    release(at(9), 18, { button: 2 }),
    press(at(9), 18, { button: 1 }),
    release(at(9), 18, { button: 1 })
  ),
  play(
    'its label',
    slider('5'),
    ...click('label'),
    ...keys('ArrowRight'),
    ...click('before'),
    ...click('after')
  ),
  play(
    'one that is disabled',
    slider('5', [['disabled', '']]),
    ...keys('Tab', 'Tab'),
    press(at(9)),
    move(at(3)),
    release(at(3))
  ),
  play(
    'the keys after the mouse',
    slider('5'),
    press(at(9)),
    show(slider('9')),
    release(at(9)),
    ...keys('ArrowRight', 'Tab', 'Shift+Tab')
  ),
];
