// What isn't laid out as in Chrome yet, so that random documents can leave it out.
import { schema } from 'app/editor/schema.ts';

/** The same with something else in place of pictures. */
function without(node) {
  const { type, attrs, content } = node;
  if (type === 'image') return { type: 'horizontal_rule' };
  if (type === 'google_image')
    return { ...node, type: 'google_object', attrs: { label: attrs.alt } };
  return content ? { ...node, content: content.map(without) } : node;
}
/** A document that has nothing of that. */
export const withoutLater = (doc) => schema.nodeFromJSON(without(doc.toJSON()));
