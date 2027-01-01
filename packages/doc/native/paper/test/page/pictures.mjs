// Pictures of random documents, which have addresses that the original never shows.
import { schema } from 'app/editor/schema.ts';

/** A black picture of 40 by 30 pixels. The trial program says that every picture which can be shown is as large as that. */
const PICTURE =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACgAAAAeAQAAAAB2pmFwAAAADElEQVR42mNgGHoAAAC0AAGxr1xMAAAAAElFTkSuQmCC';
const LONG =
  'A house by the sea,  with a garden that goes down to the water, and somebody who reads in it while it gets dark';

/** The same document with some pictures that can be shown, and longer descriptions for some that can't. */
export function withPictures(c, doc) {
  const pictures = (node) => {
    if (node.content) return { ...node, content: node.content.map(pictures) };
    if (node.type !== 'image') return node;
    const src = c.is(0.5) ? PICTURE : node.attrs.src;
    const alt = node.attrs.alt && c.pick([node.attrs.alt, LONG]);
    return { ...node, attrs: { ...node.attrs, src, alt } };
  };
  return schema.nodeFromJSON(pictures(doc.toJSON()));
}
