// Keys by the names that Playwright has for them.

const CODES = {
  Backspace: 8,
  Tab: 9,
  Enter: 13,
  Escape: 27,
  ' ': 32,
  PageUp: 33,
  PageDown: 34,
  End: 35,
  Home: 36,
  ArrowLeft: 37,
  ArrowUp: 38,
  ArrowRight: 39,
  ArrowDown: 40,
  Delete: 46,
  '.': 190,
  '-': 189,
};
/** What a browser says about a key such as `Shift+ArrowLeft`. */
export function press(name) {
  const parts = name.split(/\+(?=.)/);
  const key = parts.pop();
  const held = { Shift: 'shift', Control: 'ctrl', Alt: 'alt', Meta: 'meta' };
  const code = CODES[key] ?? key.toUpperCase().charCodeAt(0);
  return {
    key,
    code,
    ...Object.fromEntries(parts.map((part) => [held[part], true])),
  };
}

// The names of the commands for pages are others in Chrome than on a Mac, and Playwright doesn't know that.
const PAGES = {
  'Shift+PageUp': 'MovePageUpAndModifySelection',
  'Shift+PageDown': 'MovePageDownAndModifySelection',
  'Alt+PageUp': 'MovePageUp',
  'Alt+PageDown': 'MovePageDown',
  'Control+v': 'MovePageDown',
  'Control+Shift+v': 'MovePageDownAndModifySelection',
};
/** Presses a key as somebody at a Mac would. */
export async function pressIn(page, devtools, name) {
  if (!PAGES[name]) return page.keyboard.press(name);
  const { key, code, alt, ctrl, shift } = press(name);
  const modifiers = (alt ? 1 : 0) + (ctrl ? 2 : 0) + (shift ? 8 : 0);
  const event = {
    key,
    code: key.length > 1 ? key : 'KeyV',
    windowsVirtualKeyCode: code,
    modifiers,
  };
  await devtools.send('Input.dispatchKeyEvent', {
    type: 'rawKeyDown',
    ...event,
    commands: [PAGES[name]],
  });
  await devtools.send('Input.dispatchKeyEvent', { type: 'keyUp', ...event });
}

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
