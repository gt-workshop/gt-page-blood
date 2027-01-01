// Random components, such as groups of tabs, and random changes to them.
import { schema } from './original.mjs';

const TABS = ['Tab', 'Tab', 'Tab', 'Tabs.Tab', 'TabItem'];
const GROUPS = {
  Tabs: TABS,
  Files: ['File', 'File', 'Folder'],
  Accordions: ['Accordion'],
  Cards: ['Card'],
};
const OTHERS = ['Callout', 'Video', 'Note', 'Folder', 'Card', 'Accordion'];
const KEYS = [
  ...['items', 'value', 'label', 'title', 'name', 'description', 'href'],
  ...['type', 'src', 'defaultOpen', 'id', '__proto__', 'constructor', 'a:b'],
];
/** The attributes that components with these names have. */
const OWN = {
  Tab: ['value', 'label', 'title'],
  'Tabs.Tab': ['value', 'label', 'title'],
  TabItem: ['value', 'label', 'title'],
  Tabs: ['items', 'items', 'id'],
  Card: ['title', 'title', 'description', 'href'],
  Accordion: ['title', 'defaultOpen'],
  Folder: ['name', 'defaultOpen'],
  File: ['name'],
  Callout: ['title', 'type'],
  Video: ['src', 'title'],
};
const TEXTS = [
  ...['One', 'Two', 'A', 'B', '', ' ', 'a &amp; b', '&quot;c&quot;', '&#65;'],
  ...['a\tb', 'ä 😀', 'd\n  e', '1', '2', '&nope;', '{f}', '\u00a0', '\u0085'],
];
const LINKS = [
  ...['https://a.b/c d', 'http://a.b', '../x', '#a', 'mailto:a@b.c', '//a.b'],
  ...[
    'javascript:a',
    'https://u:p@a.b',
    'HTTPS://A.B:443/ä?c#d',
    ' /x ',
    '/\\',
  ],
  ...[
    'https://',
    'data:text/html,a',
    'java script:a',
    'a/b:c',
    '?d=e',
    'https:a',
  ],
];
const CODE = [
  ...['"x"', "'y'", '`z`', 'true', 'false', '12', '1_000', '1e999', '-1'],
  ...['null', '["A","B"]', "['a', 'b',]", '[]', '["a", ""]', '["a", b]'],
  ...['["a",,"b"]', '["a", 1]', '[...c]', 'f()', '() => {}', '/* a */ "b"'],
  ...['"a" /* b */', '("a")', '(1, 2)', '1n', '/a/', 'undefined', '.5', '0x10'],
  ...[
    '"\\u0041\\n"',
    "'\\x41'",
    '{a: 1}',
    '<b/>',
    '"a" + "b"',
    '["One", "Two"]',
  ],
  ...['["Tab 1"]', '[["a"]]', 'a', '"a\\\nb"', '["\\u{1f600}", "é"]', '0'],
];
const TYPES = ['info', 'tip', 'warn', 'warning', 'error', 'success', 'other'];
const LABELS = [
  ...['One', 'Two', 'A', 'B', 'x', 'Three', '', '  ', 'a\nb', 'a\u0085', '1'],
  ...["\"><Injected /> {run()} & '💡'", '\\', 'ä', '<', '$&', 'a  b', '\u200b'],
];
const INSIDE = [
  ...['a', 'b *c*', '- d', '`e`', '', '```\nf\n```', '# g', '{h}', '<i>j</i>'],
  ...['a\n\nb', '| a |\n|-|\n| b |', '> c', '<!-- k -->'],
  // Natively these have more bytes than letters, and a cursor can be behind some.
  ...['é ï *ü* ö', 'à\n\n日本 *ß* ç'],
];

export const randomLabel = (c) => c.pick(LABELS);

function attribute(c, name) {
  const key = c.is(0.8) ? c.pick(OWN[name] ?? KEYS) : c.pick(KEYS);
  if (c.is(0.08)) return c.pick([' {...a}', ' {...{b: 1}}', '\n{...c}']);
  const space = c.pick([' ', ' ', ' ', '\n  ', '  ', '\t']);
  if (c.is(key === 'defaultOpen' ? 0.5 : 0.05)) return space + key;
  if (key === 'items' ? c.is(0.9) : c.is(0.2)) {
    const own = key === 'items' && c.is(0.7);
    const names = Array.from({ length: 1 + c.below(3) }, () => c.pick(LABELS));
    return `${space}${key}={${own ? JSON.stringify(names) : c.pick(CODE)}}`;
  }
  const values =
    key === 'href' || key === 'src' ? LINKS : key === 'type' ? TYPES : TEXTS;
  const value = c.pick(values);
  return space + key + c.pick(['=', '=', '=', ' = ']) + `"${value}"`;
}

/** The source of a component, or of a group with some in it. */
export function randomComponent(c, name, depth = 0) {
  name ??= c.pick(c.is(0.7) ? Object.keys(GROUPS) : OTHERS);
  const attributes = c.some(name === 'Tabs' ? 1 : 3, () => attribute(c, name));
  const open = `<${name}${attributes.join('')}`;
  if (c.is(name === 'File' ? 0.8 : 0.05)) return `${open} />`;
  const inner = () => {
    if (GROUPS[name] && c.is(0.95))
      return randomComponent(c, c.pick(GROUPS[name]), depth + 1);
    return depth < 2 && c.is(0.2)
      ? randomComponent(c, undefined, depth + 1)
      : c.pick(INSIDE);
  };
  const parts = Array.from(
    { length: GROUPS[name] ? 1 + c.below(3) : 1 },
    inner
  );
  if (c.is(0.3)) return `${open}>${parts.join('')}</${name}>`;
  const indent = c.pick(['', '  ', '  ']);
  const end = c.pick(['\n', '\n\n']);
  const body = parts.join(`${end}`).replace(/^(?=.)/gm, indent);
  return `${open}>${end}${body}${end}</${name}>`;
}

/** The same component with something wrong in its tags, as a saved document can have it. */
export function damaged(c, json) {
  const node = schema.nodeFromJSON(json);
  const { open, close } = node.attrs;
  const at = c.below(open.length + 1);
  const piece = c.pick([
    '',
    '>',
    '<',
    '"',
    ' ',
    'a',
    '{',
    '}',
    '/',
    '\n',
    '\n\n',
  ]);
  const tag = open.slice(0, at) + piece + open.slice(at + c.below(3));
  const attrs = {
    ...node.attrs,
    open: tag.toWellFormed(),
    close: c.is(0.1) ? '' : close,
  };
  return node.type.create(attrs, node.content).toJSON();
}
