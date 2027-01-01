// What somebody does with rules and an editor of their own, and what the original shows after every step.
import { randomDocument } from '../../../doc/test/random.mjs';
import { Browser } from './theirs.mjs';

const WIDTHS = [1440, 1280, 1000, 800];
const EMPTY = { type: 'doc', content: [{ type: 'paragraph' }] };
const content = (c) => (c.is(0.2) ? EMPTY : randomDocument(c).toJSON());
const document = (c, id) => ({
  id,
  title: c.pick(['', 'Rivers', 'Lakes']),
  content: content(c),
  createdAt: 1,
  updatedAt: 1,
  formatVersion: 4,
  ...(c.is(0.2) && { githubAccess: 'private' }),
  ...(c.is(0.2) && {
    githubTarget: {
      login: 'ada',
      source: { name: 'ada/river', branch: 'main', private: false },
      repo: 'ada/river',
      branch: 'main',
      path: 'river.md',
    },
  }),
});

// Editors, and the ones before them.

const FONTS =
  'https://generaltranslation.com/_next/static/immutable/media/Katagami';
const editor = (c, id) =>
  JSON.stringify({
    id,
    js: c.pick(['run()', '“run”()', '']),
    css: c.pick([
      '',
      'p {}',
      `a { src: url(${FONTS}Text.woff2), url(${FONTS}Mono.woff2) }`,
    ]),
    sources: { 'Page.tsx': 'x' },
    documentVersion: c.is(0.9) ? 4 : c.pick([3, 5, '4', undefined]),
  });
const ids = ['one', 'two'];
const editors = (c) => ({
  ...(c.is(0.9) && {
    local: c.is(0.9)
      ? editor(c, c.pick(ids))
      : c.pick(['', 'null', '{', '{"id":"one"}']),
  }),
  ...(c.is(0.7) && {
    session: `${c.pick(ids)}\n${c.is(0.7) ? editor(c, c.pick(['two', 'three'])) : c.pick(['null', '{', ''])}`,
  }),
});

const rule = (c, id) => ({
  id,
  name: `Rule ${id}`,
  description: 'Say which one.',
  color: c.is(0.95) ? '#0a7d4f' : 'green',
  source: `detect ${id}`,
});
const rules = (c) =>
  c.is(0.1)
    ? null
    : ['a', 'b', 'c', 'd'].filter(() => c.is(0.6)).map((id) => rule(c, id));
const settings = (c) => ({
  target: { hard: 8, veryHard: c.pick([12, 14]) },
  disabled: [
    'custom.a',
    'custom.c',
    'english.adverb',
    'english.passive',
  ].filter(() => c.is(0.3)),
});

export const randomStart = (c) => ({
  width: c.pick(WIDTHS),
  documents: ['first', 'other', 'third'].map((id) => document(c, id)),
  active: 'first',
  kept: editors(c),
  ...(c.is(0.5) && { checks: JSON.stringify(settings(c)) }),
  ...(c.is(0.5) && { settings: JSON.stringify(settings(c)) }),
  rules: rules(c),
});

// What the editor says.

let texts = 0;
const wrongContent = (c) =>
  c.pick([
    null,
    7,
    'text',
    [],
    {},
    { type: 'paragraph' },
    { type: 'castle' },
    { type: 'doc', content: [] },
    { type: 'doc' },
    { type: 'doc', content: [{ type: 'text', text: 'a' }] },
    {
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: '' }] }],
    },
    { type: 'doc', content: [{ type: 'heading', attrs: { level: 9 } }] },
  ]);
const edit = (c) => ({
  ...(c.is(0.4) && {
    title: c.is(0.8) ? c.pick(['Rivers', 'Lakes', '']) : c.pick([null, 7, []]),
  }),
  ...(c.is(0.7) && { content: c.is(0.8) ? content(c) : wrongContent(c) }),
});
const block = (c) => ({
  lang: c.pick(['js', '', 'css']),
  text: c.pick(['a = 1', '', 'p {}\n\n']),
});
const blocks = (c) =>
  c.is(0.85)
    ? Array.from({ length: c.below(3) }, () => block(c))
    : c.pick([
        null,
        'js',
        {},
        [null],
        [{ lang: 'js' }],
        [{ ...block(c), lang: 1 }],
        [{ ...block(c), text: null }],
      ]);
const wrongSettings = (c) =>
  c.pick([
    null,
    {},
    { target: { hard: 20, veryHard: 4 }, disabled: [] },
    { ...settings(c), disabled: ['x'] },
  ]);
const SAYINGS = [
  ...[1, 2, 3, 4].map(() => (c) => ({ type: 'edit', value: edit(c) })),
  ...[1, 2, 3, 4].map(() => (c) => ({
    type: 'rules',
    value: c.is(0.9) ? `Text ${texts++}` : c.pick([null, 7, ['a']]),
  })),
  ...[1, 2].map(() => (c) => ({ type: 'highlight', value: blocks(c) })),
  ...[1, 2].map(() => (c) => ({
    type: 'settings',
    value: c.is(0.8) ? settings(c) : wrongSettings(c),
  })),
  (c) => ({
    type: 'panel',
    value: c.pick([true, false, false, null, 'yes', 0]),
  }),
  (c) => ({
    type: 'writingWidth',
    value: c.pick([300, 12, 1000, null, null, '300', -5, 0]),
  }),
  () => ({ type: 'error' }),
  (c) => ({
    type: c.pick(['ready', 'connected', 'edit', 'settings', 'nothing']),
  }),
  (c) =>
    c.pick([null, 7, 0, 'ready', [], {}, { type: 7 }, { type: null }, false]),
];

// What happens.

const spans = (c) =>
  Array.from({ length: c.below(4) }, () => [c.below(5), 5 + c.below(5)]);
const colors = (c) =>
  Array.from({ length: c.below(3) }, () =>
    Array.from({ length: c.below(3) }, (_, i) => [
      i * 4,
      i * 4 + 2,
      c.pick([1, 2]),
    ])
  );
const press = (part, name) => () => ({ act: 'press', text: part, value: name });
const RESTORE = 'Restore default editor';
const HAPPENINGS = [
  ...Array.from({ length: 14 }, () => (c) => ({
    act: 'say',
    value: c.pick(SAYINGS)(c),
  })),
  (c) => ({ act: 'say', value: c.pick(SAYINGS)(c), isOn: true }),
  ...Array.from(
    { length: 6 },
    () => (c) =>
      c.is(0.85)
        ? { act: 'rule', value: spans(c) }
        : { act: 'rule', text: 'Limit' }
  ),
  ...Array.from({ length: 3 }, () => (c) => ({
    act: 'colors',
    value: colors(c),
    isOn: c.is(0.8),
  })),
  () => ({ act: 'rules' }),
  () => ({ act: 'load' }),
  () => ({ act: 'key' }),
  (c) => ({ act: 'rename', text: c.pick(['Rivers', 'Lakes', 'Hills']) }),
  (c) => ({
    act: 'restore',
    text: c.pick(['Rivers', 'Lakes']),
    value: content(c),
  }),
  () => ({ act: 'theme' }),
  () => ({ act: 'notes' }),
  (c) => ({ act: 'resize', number: c.pick(WIDTHS) }),
  (c) => ({ act: 'jump', number: c.below(3) }),
  (c) => ({ act: 'open', text: c.pick(['first', 'other', 'third']) }),
  press('their-menu', 'Undo editor change'),
  press('their-menu', RESTORE),
  press('warning', RESTORE),
  ...[1, 2, 3].map(() => press('warning', 'Dismiss')),
  (c) => ({ act: 'tab', kept: editors(c) }),
  (c) => ({ act: 'room', isOn: c.is(0.4) }),
];
/** What comes next when everything goes well, until the editor shows the document. */
function next({ frame, line }) {
  if (!frame) return undefined;
  if (!line)
    return frame.isLoaded
      ? undefined
      : ((frame.isLoaded = true), { act: 'load' });
  const type = ['connected', 'ready'][line.stage ?? 0];
  line.stage = (line.stage ?? 0) + 1;
  return type && { act: 'say', value: { type } };
}

/** Plays a life with so many steps. Gives what they had, what happened and what there was to see. */
export async function randomLife(c, length) {
  const start = randomStart(c);
  const browser = await Browser.open(start);
  const steps = [];
  const seen = [browser.look()];
  while (steps.length < length) {
    const step = {
      ...{ text: '', number: 0, isOn: false, value: null, kept: {} },
      ...((c.is(0.5) && next(browser)) || c.pick(HAPPENINGS)(c)),
    };
    steps.push(step);
    await browser.take(step);
    seen.push(browser.look());
  }
  await browser.close();
  return { start, steps, seen };
}
