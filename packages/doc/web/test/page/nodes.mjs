// Nodes and selections of the original as ours. What two of its documents share, two of ours share too, because the views
// keep what is drawn for a node that is still the same one.
import { Slice } from 'prosemirror-model';
import { schema } from 'app/editor/schema.ts';
import * as trial from 'ours';

const marksOf = new Map();
/** Marks are few, so each list of them is made once. */
export function ourMarks(marks) {
  const json = JSON.stringify(marks);
  if (!marksOf.has(json)) marksOf.set(json, trial.marks(json));
  return marksOf.get(json);
}
const known = new WeakMap();
export function ourNode(node) {
  if (!known.has(node)) {
    const marks = ourMarks(node.marks);
    const inside = node.content.content.map(ourNode);
    known.set(
      node,
      node.isText
        ? trial.textNode(node.text, marks)
        : trial.node(node.type.name, JSON.stringify(node.attrs), inside, marks)
    );
  }
  return known.get(node);
}
export const ourSlice = ({ content, openStart, openEnd }) => ({
  content: trial.fragment(content.content.map(ourNode)),
  openStart,
  openEnd,
});

/** One of ours as the original has it. */
export const theirSlice = (slice) =>
  Slice.fromJSON(schema, JSON.parse(trial.writeSlice(slice)));

export function ourSelection(selection) {
  const { type, anchor, head } = selection.toJSON();
  if (type === 'text') return { $: 'Text', anchor, head };
  if (type === 'node')
    return { $: 'Node', from: selection.from, to: selection.to };
  return { $: 'All', to: selection.to };
}
/** One of ours as the original writes it. */
export function selectionJson({ $, anchor, head, from }) {
  if ($ === 'Text') return { type: 'text', anchor, head };
  return $ === 'Node' ? { type: 'node', anchor: from } : { type: 'all' };
}
