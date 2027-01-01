// Random fields, and what somebody does with each of them: keys, clicks, an input method, the clipboard, and a program that
// sets another text.
import {
  LANGUAGES,
  LINES,
  randomFrom,
} from '../../lines/native/test/paragraphs.mjs';

const ARROWS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'];
const HELD = [
  '',
  '',
  '',
  'Shift+',
  'Shift+',
  'Alt+',
  'Alt+Shift+',
  'Meta+',
  'Meta+Shift+',
  'Control+',
  'Control+Shift+',
];
const PAGES = [
  'PageUp',
  'PageDown',
  'Shift+PageUp',
  'Shift+PageDown',
  'Alt+PageUp',
  'Alt+PageDown',
  'Home',
  'End',
  'Shift+Home',
  'Shift+End',
];
const LETTERS = [
  ...'abefpnvdhklty'.split('').map((letter) => `Control+${letter}`),
  ...'abefpnv'.split('').map((letter) => `Control+Shift+${letter}`),
  ...[
    'Control+Alt+b',
    'Control+Alt+f',
    'Control+Alt+Shift+b',
    'Control+Alt+Shift+f',
  ],
];
const DELETES = [
  ...[
    'Backspace',
    'Backspace',
    'Backspace',
    'Delete',
    'Delete',
    'Shift+Backspace',
  ],
  ...[
    'Alt+Backspace',
    'Alt+Delete',
    'Meta+Backspace',
    'Control+k',
    'Control+d',
    'Control+h',
  ],
];
const COPIED = [
  'ニ',
  '👍🏽',
  'one',
  'two\nlines',
  'an end\n',
  '\n\n',
  'a\r\nb',
  ' spaces  here ',
  'a much longer text that somebody copied',
];
/** What an input method shows before it is done, and what comes of it. */
const COMPOSED = [
  [['´'], 'é'],
  [['に', 'にほ', 'にほん'], 'ニホン'],
  [['n', 'ni'], '你'],
  [['ㅎ', '하', '한'], '한'],
];

/** A key by the name that Playwright has for it. */
export function key(name) {
  const parts = name.split(/\+(?=.)/);
  const last = parts.pop();
  const has = (part) => parts.includes(part);
  return {
    kind: 'key',
    key: last,
    shift: has('Shift'),
    ctrl: has('Control'),
    alt: has('Alt'),
    meta: has('Meta'),
  };
}

// Where a text can't be written in, Chrome has no cursor, and other keys lead out of the field or the other way.
const FIXED =
  /^((Alt\+|Meta\+)?(Shift\+)?Arrow(Left|Right)|Page(Up|Down)|Home|End|Meta\+[acxvz]|(Alt\+)?(Backspace|Delete)|Enter)$/;

/** Texts that go well in a field. `scripts` are the languages that can be in them. */
function randomText(r, isLong, scripts) {
  const part = () => {
    if (r.chance(0.3))
      return r.of(LANGUAGES[r.of(scripts)]).slice(0, r.of([8, 30, 200]));
    const line = r.of(LINES);
    const start = r.chance(0.7) ? 0 : r.below(line.length);
    return line.slice(start, start + r.of([0, 3, 12, 40, 90]));
  };
  if (!isLong) return wellFormed(part());
  let text = part();
  for (let i = r.of([0, 1, 2, 3, 6, 12]); i > 0; i--)
    text += r.of(['\n', '\n', '\n\n', ' ']) + part();
  return wellFormed(r.chance(0.2) ? `${text}\n` : text);
}
/** Without halves of characters at its ends. */
const wellFormed = (text) =>
  text.replace(/^[\udc00-\udfff]|[\ud800-\udbff]$/g, '');

const SCRIPTS = [
  ...['latin', 'greek', 'cyrillic', 'korean', 'emoji'],
  ...['chinese', 'japanese', 'thai', 'lao', 'khmer', 'burmese'],
];
/** Those that our own fonts have. */
const PLAIN = ['latin', 'greek', 'cyrillic'];

/** A field with a text, and `length` things that somebody does with it. */
export function randomSession(seed, length = 40, scripts = SCRIPTS) {
  const r = randomFrom(seed);
  const isLong = r.chance(0.55);
  // Letters from other fonts make a line higher in Chrome that has no height of its own. Here every line has one then.
  const isPlain = r.chance(0.4);
  if (isPlain) scripts = scripts.filter((script) => PLAIN.includes(script));
  const size = r.of([12, 13, 14, 15, 16, 17, 20]);
  const lineHeight = isPlain ? null : r.of([1.3, 1.5, 1.6]) * size;
  const field = {
    seed,
    isLong,
    text: randomText(r, isLong, scripts),
    isFixed: r.chance(0.06),
    most: r.chance(0.12) ? r.of([0, 5, 20, 60]) : null,
    isMono: r.chance(0.25),
    size,
    weight: r.of([400, 400, 500, 600]),
    spacing: r.of([0, 0, -0.01 * size, 0.2]),
    lineHeight,
    // Our screens have no field whose text is centered or at the right.
    align: 'start',
    width: r.of([60, 120, 200, 312, 411]) + r.of([0, 0, 0.5]),
    // With more room than its line is high, a single line has no height of its own in Chrome either. Pictures make it higher
    // then, and the mouse is above the line in another row of pixels.
    height: isLong
      ? r.of([1.6 * size, 48, 90, 160])
      : Math.min(r.of([18, 24, 40]), Math.floor(lineHeight ?? 40)),
    before: r.of([0, 8, 12]),
    after: r.of([0, 8, 12]),
    over: r.of([0, 4, 9]),
    under: r.of([0, 4, 9]),
    scale: 2,
    steps: [],
  };
  // Chrome keeps what was typed before a program has set another text, and says so for an undo that changes nothing.
  const isSet = r.chance(0.25);
  const isComposed = r.chance(0.4);
  const how = { isSet, isPlain, isComposed, scripts };
  while (field.steps.length < length)
    field.steps.push(...randomSteps(r, field, how));
  // A program that sets a text says so after every change, and most others do, too.
  return { ...field, isGiven: isSet || r.chance(0.5) };
}

function randomSteps(r, field, { isSet, isPlain, isComposed, scripts }) {
  // The padding of a text that can't be written in is outside of it for Chrome.
  const pad = (size) => (field.isFixed ? -1 : size);
  const point = () => ({
    x: Math.round(
      r.between(-pad(field.before), field.width + pad(field.after))
    ),
    y: Math.round(r.between(-pad(field.over), field.height + pad(field.under))),
  });
  const keys = (...names) =>
    names.filter((name) => !field.isFixed || FIXED.test(name)).map(key);
  return r.mostly([
    [30, () => keys(r.of(HELD) + r.of(ARROWS))],
    [5, () => keys(r.of(PAGES))],
    [7, () => keys(r.of(LETTERS))],
    [12, () => keys(...Array(r.of([1, 1, 2, 3])).fill(r.of(DELETES)))],
    [
      12,
      () =>
        r
          .of(['a', ' ', 'the ', 'x.', 'über', '-', '1,5', '(', 'né', 'ж'])
          .split('')
          .map((text) => ({ kind: 'write', text, isTyped: true })),
    ],
    [
      isComposed ? 3 : 0,
      () => [
        {
          kind: 'write',
          text: r.of(['words of speech', ...(isPlain ? [] : ['你', '👩‍👩‍👧'])]),
          isTyped: false,
        },
      ],
    ],
    [
      4,
      () =>
        field.isLong
          ? keys(r.of(['Enter', 'Shift+Enter', 'Control+Enter']))
          : keys('Enter'),
    ],
    [3, () => keys(r.of(['Meta+a', 'Meta+c', 'Escape']))],
    [
      5,
      () =>
        keys(
          r.of(['Meta+c', 'Meta+x']),
          ...(r.chance(0.5) ? ['ArrowRight'] : []),
          'Meta+v'
        ),
    ],
    [
      2,
      () => [
        { kind: 'copied', text: r.of(isPlain ? COPIED.slice(2) : COPIED) },
        ...keys('Meta+v'),
      ],
    ],
    [
      isSet ? 0 : 8,
      () =>
        keys(
          ...Array(r.of([1, 1, 2, 4])).fill('Meta+z'),
          ...Array(r.of([0, 0, 1, 2])).fill('Meta+Shift+z')
        ),
    ],
    [14, () => pressed(r, point, field.isFixed)],
    [isComposed ? 3 : 0, () => composed(r, isPlain)],
    [
      isSet ? 3 : 0,
      () => [
        {
          kind: 'set',
          text: r.chance(0.3) ? null : randomText(r, field.isLong, scripts),
        },
      ],
    ],
    [
      2,
      () =>
        [{ kind: 'select', from: 0, to: r.next() ** 2 }].map((s) => ({
          ...s,
          from: r.chance(0.3) ? s.to : s.to * r.next(),
        })),
    ],
    [2, () => [{ kind: 'leave' }, { kind: 'return' }]],
  ])();
}
function pressed(r, point, isFixed) {
  const at = point();
  const clicks = r.mostly([
    [6, 1],
    [3, 2],
    [2, 3],
  ]);
  // In a text that can't be written in, Chrome loses what is selected when somebody clicks on it or extends it.
  const isExtended = !isFixed && r.chance(0.2);
  const steps = isFixed ? [{ kind: 'select', from: 0, to: 0 }] : [];
  for (let n = 1; n <= clicks; n++)
    steps.push(
      { kind: 'press', ...at, clicks: n, extends: isExtended },
      { kind: 'release', ...at }
    );
  const { x, y } = steps.pop();
  let last = { x, y };
  // Later, Chrome drags what is selected to another place.
  let ms = 10;
  for (let i = isFixed ? 0 : r.of([0, 0, 1, 2, 4]); i > 0; i--)
    steps.push({ kind: 'drag', ...(last = point()), ms: (ms += 10) });
  return [...steps, { kind: 'release', ...last }];
}
function composed(r, isPlain) {
  const [shown, text] = r.of(isPlain ? COMPOSED.slice(0, 1) : COMPOSED);
  const marks = shown.map((text) => ({
    kind: 'mark',
    text,
    from: r.chance(0.2) ? 0 : text.length,
    to: text.length,
  }));
  return [...marks, { kind: 'commit', text: r.chance(0.8) ? text : '' }];
}
