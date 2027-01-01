// What somebody undoes in a field whose program says again what it holds after every change, as most programs do. Chrome undoes
// each change of an area alone then, except for the first one in an empty area.
import { ask, key, named, session, show } from './pages.mjs';

const field = (tag, value) => [
  named(0, tag, 'it', { given: [['value', value]] }),
];
/** Keys, and what the field holds afterwards. */
const KEYS = {
  input: [
    ['a', 'a'],
    ['b', 'ab'],
    ['c', 'abc'],
    ['Backspace', 'ab'],
    ['Meta+z', 'abc'],
    ['Meta+z', ''],
    ['Meta+Shift+z', 'abc'],
  ],
  textarea: [
    ['a', 'a'],
    ['b', 'ab'],
    ['c', 'abc'],
    ['Backspace', 'ab'],
    ['Meta+z', 'abc'],
    ['Meta+z', 'ab'],
    ['Meta+z', ''],
    ['Meta+Shift+z', 'ab'],
  ],
};

export const sessions = () =>
  Object.entries(KEYS).map(([tag, steps]) =>
    session(
      [
        show(field(tag, '')),
        ask('Focus', 'it'),
        ...steps.flatMap(([name, text]) => [key(name), show(field(tag, text))]),
      ],
      { name: `undoing in a filled ${tag}` }
    )
  );
