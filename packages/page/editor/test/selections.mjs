// Random things to select.
import { state } from '../../../doc/test/original.mjs';
import { randomPosition } from '../../../doc/test/random.mjs';

const { AllSelection, NodeSelection, Selection, TextSelection } = state;

/** Something to select, often a cursor at an end of a block, or a few words. */
export function randomSelection(c, document) {
  if (c.is(0.05)) return new AllSelection(document);
  const at = (pos) => document.resolve(pos);
  if (c.is(0.1)) {
    const places = [];
    document.descendants(
      (node, pos) => void (NodeSelection.isSelectable(node) && places.push(pos))
    );
    if (places.length) return NodeSelection.create(document, c.pick(places));
  }
  const near = Selection.near(at(randomPosition(c, document)), c.pick([-1, 1]));
  const { $from, $to } = near;
  if (!$from.parent.isTextblock || c.is(0.2)) return near;
  const [start, end] = [$from.start(), $to.end()];
  if (c.is(0.3)) return Selection.near(at(c.pick([start, end])));
  if (c.is(0.3)) return TextSelection.between(at(start), at(end));
  return TextSelection.between(
    at(randomPosition(c, document)),
    at(randomPosition(c, document))
  );
}
