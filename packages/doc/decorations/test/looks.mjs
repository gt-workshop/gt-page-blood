// Decorations of the original with what GT Page writes in them, and ours for each.
import { dirname, join } from 'node:path';
import { realpathSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('../../../..', import.meta.url));
const view = realpathSync(join(root, 'apps/page/node_modules/prosemirror-view'));
export const { Decoration, DecorationSet } = await import(pathToFileURL(join(view, 'dist/index.js')).href);

const toDOM = () => undefined;
const inline = (attributes) => (from, to, spec) => Decoration.inline(from, to, attributes(spec), spec);

/** How the app makes the decoration for a look. Its `number` is in the original's `spec`. */
const MAKE = {
  Issue: ({ name, color }) =>
    inline(({ number }) => ({
      class: `gt-issue gt-${name}`,
      ...(color && { style: `--mark:${color}` }),
      'data-issue': String(number),
    })),
  Comment: ({ id }) => inline(() => ({ class: 'google-comment', 'data-comment': id })),
  Incoming: () => inline(() => ({ class: 'google-incoming' })),
  Token: ({ color }) => inline(() => ({ class: 'code-token', style: `--token:${color}` })),
  SelectedImage: () => (from, to, spec) => Decoration.node(from, to, { class: 'image-in-selection' }, spec),
  Caret: () => (from, _, spec) => Decoration.widget(from, toDOM, spec),
};
const nameOf = (look) => look.$ ?? look;
/** The original's decoration for a look. */
export const original = (look, from, to, number) => MAKE[nameOf(look)](look)(from, to, { number, look });

const LOOKS = [
  () => ({ $: 'Issue', name: 'english.adverb', color: undefined }),
  (c) => ({ $: 'Issue', name: 'review.passage', color: c.pick(['#f00', '#00f']) }),
  (c) => ({ $: 'Comment', id: c.pick(['1', '2']) }),
  () => 'Incoming',
  (c) => ({ $: 'Token', color: c.pick(['#111', '#222']) }),
];
// The original compares looks by identity, since they are in its `spec`.
const known = new Map();
const one = (look) => {
  const key = JSON.stringify(look);
  if (!known.has(key)) known.set(key, look);
  return known.get(key);
};
/** A random look for text. */
export const randomLook = (c) => one(c.pick(LOOKS)(c));
