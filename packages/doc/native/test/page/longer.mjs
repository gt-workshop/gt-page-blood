// Random documents with texts that are long enough for lines to break.
import { Fragment } from 'prosemirror-model';
import { schema } from 'app/editor/schema.ts';

const WORDS = [
  'a',
  'long',
  'line',
  'of',
  'words',
  'don’t',
  '漢字',
  'x.y',
  '(12)',
  '3,5',
  '—',
  'incomprehensibilities',
  '👩‍💻',
];
/** Chrome does odd things beside these that nobody needs, so they are only there if RARE asks for them. */
const isRare = (node) =>
  node.type.name === 'google_object' ||
  (/^mdx_(span|component)$/.test(node.type.name) && !node.content.size);
/** The same document with longer texts, so that lines break, and with pictures that the editor shows. */
export function longer(c, node, hasRare) {
  // It asks no server for one, and Chrome takes a picture that it can't show for a text.
  if (node.type.name === 'image')
    return node.type.create({ ...node.attrs, src: '/landscape.svg' });
  if (node.isText) {
    if (c.is(0.5)) return node;
    const words = Array.from({ length: 1 + c.below(25) }, () =>
      c.pick(c.is(0.6) ? WORDS.slice(0, 5) : WORDS)
    );
    return schema.text(words.join(' ') + c.pick(['', ' ', '  ']), node.marks);
  }
  const inside = [];
  node.forEach((child) => {
    if (hasRare || !isRare(child)) inside.push(longer(c, child, hasRare));
  });
  const content = Fragment.from(inside);
  return node.type.validContent(content) ? node.copy(content) : node;
}
