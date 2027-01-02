// Presses keys in Chrome as somebody at this computer would. On a Mac, every program asks the system what a key is for in a
// text. Playwright has a copy of that table, which is wrong for pages, so this one asks the system's own.
import { execFileSync } from 'node:child_process';
import { isActed, isMac, system } from './systems.mjs';

export { isMac };

/** The numbers that browsers have for keys, and what a Mac has in their place. */
const KEYS = {
  Backspace: [8, '\x7f'],
  PageUp: [33, '\uf72c'],
  PageDown: [34, '\uf72d'],
  End: [35, '\uf72b'],
  Home: [36, '\uf729'],
  ArrowLeft: [37, '\uf702'],
  ArrowUp: [38, '\uf700'],
  ArrowRight: [39, '\uf703'],
  ArrowDown: [40, '\uf701'],
  Delete: [46, '\uf728'],
};
const OTHERS = {
  Tab: 9,
  Enter: 13,
  Escape: 27,
  ' ': 32,
  Insert: 45,
  F13: 124,
  '-': 189,
  '.': 190,
};
const HELD = { Shift: 'shift', Control: 'ctrl', Alt: 'alt', Meta: 'meta' };

const codeOf = (key) =>
  KEYS[key]?.[0] ?? OTHERS[key] ?? key.toUpperCase().charCodeAt(0);

/** What a browser says about a key with the name that Playwright has for it, such as `Alt+Shift+ArrowLeft`. */
export function keyOf(name) {
  const parts = name.split(/\+(?=.)/);
  const key = parts.pop();
  const held = parts.map((part) => [HELD[part], true]);
  return { key, code: codeOf(key), ...Object.fromEntries(held) };
}

/** On a Mac, Control with a letter does what these keys do. */
const LETTERS = {
  ...{ a: 'Home', e: 'End', b: 'ArrowLeft', f: 'ArrowRight' },
  ...{
    p: 'ArrowUp',
    n: 'ArrowDown',
    v: 'PageDown',
    d: 'Delete',
    h: 'Backspace',
  },
};
/** And these are for the same as Command with an arrow or Backspace there. */
const ENDS = {
  ...{ ArrowLeft: 'Home', ArrowRight: 'End' },
  ...{ ArrowUp: 'Control+Home', ArrowDown: 'Control+End' },
  Backspace: 'Control+Shift+Backspace',
};
/**
 * The key of this system for what a key of a Mac does in a text, so that tests press much of what there is on each system.
 * What only a Mac has becomes Escape.
 */
export function keyHere(name) {
  if (isMac) return name;
  const { key, shift, ctrl, alt, meta } = keyOf(name);
  if (meta && ENDS[key]) return withShift(ENDS[key], shift);
  const isLetter = ctrl && key.length === 1;
  const plain = isLetter ? LETTERS[key] : key;
  if (!plain) return 'Escape';
  const isFar =
    meta || alt || (ctrl && !isLetter) || (shift && /^(Home|End)$/.test(key));
  const isPage = plain.startsWith('Page');
  return withShift(isFar && !isPage ? `Control+${plain}` : plain, shift);
}
const withShift = (name, shift) =>
  shift ? name.replace(/[^+]+$/, 'Shift+$&') : name;

/** The system's table: for a key and the signs of what is held down, sorted, the names of methods. */
function readTable() {
  const file =
    '/System/Library/Frameworks/AppKit.framework/Resources/StandardKeyBinding.dict';
  const args = ['-convert', 'json', '-o', '-', file];
  const table = JSON.parse(execFileSync('plutil', args, { encoding: 'utf8' }));
  return new Map(
    Object.entries(table).map(([keys, methods]) => [
      [...keys.slice(0, -1)].sort().join('') + keys.at(-1),
      [methods].flat(),
    ])
  );
}
const table = isMac ? readTable() : undefined;
/** Chrome has other names for these. */
const RENAMED = {
  pageUp: 'MovePageUp',
  pageDown: 'MovePageDown',
  pageUpAndModifySelection: 'MovePageUpAndModifySelection',
  pageDownAndModifySelection: 'MovePageDownAndModifySelection',
};
/** The command that Chrome itself has for a key on other systems, as its `editing_behavior.cc` says. */
function commandElsewhere({ key, shift, ctrl }) {
  const unit = {
    ArrowLeft: ctrl ? 'MoveWordLeft' : 'MoveLeft',
    ArrowRight: ctrl ? 'MoveWordRight' : 'MoveRight',
    ArrowUp: ctrl ? 'MoveParagraphBackward' : 'MoveUp',
    ArrowDown: ctrl ? 'MoveParagraphForward' : 'MoveDown',
    PageUp: ctrl ? '' : 'MovePageUp',
    PageDown: ctrl ? '' : 'MovePageDown',
    Home: `MoveToBeginningOf${ctrl ? 'Document' : 'Line'}`,
    End: `MoveToEndOf${ctrl ? 'Document' : 'Line'}`,
  }[key];
  if (unit) return unit + (shift ? 'AndModifySelection' : '');
  if (key === 'Backspace') {
    if (ctrl && shift)
      return system === 'Linux' ? 'DeleteToBeginningOfLine' : '';
    return ctrl ? 'DeleteWordBackward' : 'DeleteBackward';
  }
  if (key === 'Delete' && !shift)
    return ctrl ? 'DeleteWordForward' : 'DeleteForward';
  return '';
}
/** The commands for a key that Chrome doesn't know by itself here. */
const commandsFor = (k) =>
  isMac ? commandsOf(k) : [commandElsewhere(k)].filter(Boolean);
/** The commands that a Mac has for a key and Chrome does. It leaves out those that write something. */
function commandsOf({ key, shift, ctrl, alt, meta }) {
  const isLetter = key.length === 1;
  const char = KEYS[key]?.[1] ?? (shift ? key.toUpperCase() : key);
  const signs = (hasShift) =>
    (hasShift && !isLetter ? '$' : '') +
    (meta ? '@' : '') +
    (ctrl ? '^' : '') +
    (alt ? '~' : '');
  // Where the system has nothing with Shift, it takes what is there without.
  const methods =
    table.get(signs(shift) + char) ?? table.get(signs(false) + char) ?? [];
  return methods
    .map((method) => method.replace(/:$/, ''))
    .filter((method) => !method.startsWith('insert'))
    .map((method) => RENAMED[method] ?? method);
}

/** Presses a key with what is held down, and lets go of all. */
export async function press(page, devtools, k) {
  const held = Object.keys(HELD).filter((name) => k[HELD[name]]);
  // All others write something, or stand in a menu.
  const isForText = k.key in KEYS || (k.key.length === 1 && k.ctrl);
  const isKnown = isMac || isActed ? !isForText : true;
  if (isKnown && (isMac || !k.alt))
    return page.keyboard.press([...held, k.key].join('+'));
  for (const name of held) await page.keyboard.down(name);
  await send(devtools, k, isMac || isActed ? commandsFor(k) : []);
  for (const name of held.reverse()) await page.keyboard.up(name);
}
/** Lets Chrome do some commands by their names, for a key that has no other use. */
export const run = (devtools, commands) =>
  send(devtools, { key: 'F13' }, commands);

async function send(devtools, { key, shift, ctrl, alt, meta }, commands) {
  const event = {
    key,
    code: /^[a-z]$/i.test(key) ? `Key${key.toUpperCase()}` : key,
    windowsVirtualKeyCode: codeOf(key),
    modifiers:
      (alt ? 1 : 0) + (ctrl ? 2 : 0) + (meta ? 4 : 0) + (shift ? 8 : 0),
    // Except on a Mac, keys with Alt belong to the system, and Chrome doesn't scroll for them. Playwright doesn't say so.
    isSystemKey: !isMac && Boolean(alt),
  };
  const down = { type: 'rawKeyDown', ...event, commands };
  await devtools.send('Input.dispatchKeyEvent', down);
  await devtools.send('Input.dispatchKeyEvent', { type: 'keyUp', ...event });
}
