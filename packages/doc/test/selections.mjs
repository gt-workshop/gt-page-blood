// Random selections of the original, and ours for them.
import { state } from './original.mjs';
import { randomNodePosition, randomPosition, randomRange } from './random.mjs';

const { AllSelection, NodeSelection, Selection, TextSelection } = state;

/** A selection of ours as the original writes it. */
export function writeSelection(ours, node, selection) {
  if (!selection) return null;
  const units = (pos) => ours.units(node, pos);
  if (selection.$ === 'All') return { type: 'all' };
  if (selection.$ === 'Node')
    return { type: 'node', anchor: units(selection.from) };
  return {
    type: 'text',
    anchor: units(selection.anchor),
    head: units(selection.head),
  };
}
/** One of ours for a selection of the original. */
export function readSelection(ours, node, selection) {
  if (selection instanceof AllSelection)
    return ours.doc.Pool_selectAll(ours.p, node);
  const [anchor, head] = [selection.anchor, selection.head].map((pos) =>
    ours.pos(node, pos)
  );
  return selection instanceof NodeSelection
    ? ours.doc.Pool_selectNode(ours.p, node, anchor)
    : { $: 'Text', anchor, head };
}
export function randomSelection(c, doc) {
  const side = c.pick([-1, 1]);
  if (c.is(0.08)) return new AllSelection(doc);
  if (c.is(0.15)) {
    const pos = randomNodePosition(c, doc, NodeSelection.isSelectable);
    const fits = NodeSelection.isSelectable(doc.nodeAt(pos));
    return fits
      ? NodeSelection.create(doc, pos)
      : Selection.near(doc.resolve(pos));
  }
  if (c.is(0.5))
    return Selection.near(doc.resolve(randomPosition(c, doc)), side);
  const [from, to] = randomRange(c, doc).map((pos) => doc.resolve(pos));
  return c.is(0.5)
    ? TextSelection.between(from, to)
    : TextSelection.between(to, from);
}
