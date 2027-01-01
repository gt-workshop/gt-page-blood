// Keys that somebody presses in a document, by the names that Playwright has for them.

const ARROWS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'];
const HELD = [
  '',
  '',
  '',
  'Shift+',
  'Shift+',
  'Alt+',
  'Alt+',
  'Alt+Shift+',
  'Meta+',
  'Meta+Shift+',
  'Control+',
  'Control+Shift+',
];
const OTHERS = [
  ...[
    'Backspace',
    'Backspace',
    'Delete',
    'Alt+Backspace',
    'Meta+Backspace',
    'Alt+Delete',
    'Shift+Backspace',
  ],
  ...[
    'PageUp',
    'PageDown',
    'Shift+PageUp',
    'Shift+PageDown',
    'Alt+PageUp',
    'Alt+PageDown',
  ],
  ...[
    'Home',
    'End',
    'Shift+Home',
    'Shift+End',
    'Enter',
    'Shift+Enter',
    'Escape',
    'Meta+a',
    'Meta+z',
    'Meta+b',
  ],
  ...'abefpnvdhklot'.split('').map((letter) => `Control+${letter}`),
  // With nothing to put in, Chrome deletes what is selected in a way of its own.
  ...(process.env.RARE ? ['Control+y'] : []),
  ...'abefpnv'.split('').map((letter) => `Control+Shift+${letter}`),
  ...[
    'Control+Alt+b',
    'Control+Alt+f',
    'Control+Alt+Shift+b',
    'Control+Alt+Shift+f',
  ],
];
/** A key that somebody could press next. */
export function randomKey(c) {
  if (c.is(0.55)) return c.pick(HELD) + c.pick(ARROWS);
  return c.is(0.75)
    ? c.pick(OTHERS)
    : c.pick(['a', 'x', 'h', ' ', '.', '-', '1']);
}
