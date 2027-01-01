// The pictures of Google Docs in random documents. Some of them load, some can't be shown, and some are still on their way.
import { schema } from 'app/editor/schema.ts';

const AT = 'https://x.googleusercontent.com';
/** See `photo` in chrome.mjs for what the first ones answer. Nobody asks for the last one, which isn't from Google. */
const ADDRESSES = [
  `${AT}/160x80`,
  `${AT}/9x300`,
  `${AT}/1600x900`,
  `${AT}/gone`,
  `${AT}/gone`,
  `${AT}/late`,
  'g',
];
const WORDS = [
  '',
  'x',
  'A boat',
  'A boat on the river with  many flags, seen from the bridge',
  'Donaudampfschifffahrtsgesellschaft',
];

/** The same document with other pictures of Google Docs in it. */
export function withPhotos(c, doc) {
  const change = (node) => {
    const { type, attrs, content } = node;
    if (type !== 'google_image')
      return content ? { ...node, content: content.map(change) } : node;
    const width = c.pick([null, null, 12, 30, 160, 2500]);
    const own = { src: c.pick(ADDRESSES), alt: c.pick(WORDS), width };
    return { ...node, attrs: { ...attrs, ...own } };
  };
  return schema.nodeFromJSON(change(doc.toJSON()));
}
