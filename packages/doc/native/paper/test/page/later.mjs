// What isn't laid out as in Chrome yet, so that random documents can leave it out.
import { schema } from 'app/editor/schema.ts';

/** Letters that other fonts have: small ones are half a pixel wider in ours. */
const ELSEWHERE = /[\u3000-\u9fff\u{1f000}-\u{1ffff}]/gu;

/** The same with other letters in place of those, and something else in place of pictures. */
function without(node) {
  const { type, attrs, text, content } = node;
  if (type === 'image') return { type: 'horizontal_rule' };
  if (type === 'google_image')
    return { ...node, type: 'google_object', attrs: { label: attrs.alt } };
  if (text) return { ...node, text: text.replace(ELSEWHERE, 'o') };
  return content ? { ...node, content: content.map(without) } : node;
}
/** A document that has nothing of that. */
export const withoutLater = (doc) => schema.nodeFromJSON(without(doc.toJSON()));
