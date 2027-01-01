// Random edits with prosemirror-transform, and their mappings for ours.
import { schema, transform } from '../../test/original.mjs';
import {
  randomDocument,
  randomMark,
  randomNode,
  randomPosition,
  randomRange,
  randomSlice,
  randomText,
} from '../../test/random.mjs';

const { Transform } = transform;
const TEXTBLOCKS = ['paragraph', 'heading', 'code_block'];
const AROUND = ['blockquote', 'bullet_list', 'mdx_component'];

/** The position before a random node in a document, one that `fits` if there is any. */
export function randomNodePosition(c, doc, fits = () => true) {
  const [all, fitting] = [[], []];
  doc.descendants(
    (node, pos) => void (all.push(pos), fits(node) && fitting.push(pos))
  );
  return c.pick(fitting.length ? fitting : all);
}

/** Changes as an editor makes them. Some of them can't be made, and throw. */
const CHANGES = {
  type: (c, tr) =>
    tr.insert(randomPosition(c, tr.doc), schema.text(randomText(c))),
  delete: (c, tr) => tr.delete(...randomRange(c, tr.doc)),
  deleteRange: (c, tr) => tr.deleteRange(...randomRange(c, tr.doc)),
  // A few characters, as with Backspace.
  erase(c, tr) {
    const to = randomPosition(c, tr.doc);
    return tr.delete(randomPosition(c, tr.doc, Math.max(0, to - 3), to), to);
  },
  replace: (c, tr) =>
    tr.replace(
      ...randomRange(c, tr.doc),
      randomSlice(c, c.is(0.5) ? tr.doc : randomDocument(c))
    ),
  replaceRange: (c, tr) =>
    tr.replaceRange(...randomRange(c, tr.doc), randomSlice(c, tr.doc)),
  insert: (c, tr) =>
    tr.insert(
      randomPosition(c, tr.doc),
      randomNode(c, c.pick(['paragraph', 'bullet_list', 'image']))
    ),
  addMark: (c, tr) => tr.addMark(...randomRange(c, tr.doc), randomMark(c)),
  split: (c, tr) => tr.split(randomPosition(c, tr.doc), 1 + c.below(2)),
  join: (c, tr) => tr.join(randomNodePosition(c, tr.doc)),
  setBlockType: (c, tr) =>
    tr.setBlockType(
      ...randomRange(c, tr.doc),
      schema.nodes[c.pick(TEXTBLOCKS)]
    ),
  setNodeMarkup: (c, tr) =>
    tr.setNodeMarkup(
      randomNodePosition(c, tr.doc),
      schema.nodes[c.pick(TEXTBLOCKS)]
    ),
  wrap(c, tr) {
    const range = blocks(c, tr);
    return tr.wrap(
      range,
      transform.findWrapping(range, schema.nodes[c.pick(AROUND)])
    );
  },
  lift(c, tr) {
    const range = blocks(c, tr);
    return tr.lift(range, transform.liftTarget(range));
  },
  undo: (c, tr) => tr.step(tr.steps.at(-1).invert(tr.docs.at(-1))),
};
function blocks(c, tr) {
  const [from, to] = randomRange(c, tr.doc).map((pos) => tr.doc.resolve(pos));
  return from.blockRange(to);
}

/** An edit of some changes to a document. */
export function randomEdit(c, doc) {
  const tr = new Transform(doc);
  const names = Object.keys(CHANGES);
  for (let left = c.is(0.6) ? 1 : 2 + c.below(4); left > 0; left--) {
    try {
      CHANGES[c.is(0.2) ? 'type' : c.pick(names)](c, tr);
    } catch {
      // It doesn't fit there. What was made before it stays.
    }
  }
  // A change may leave something that isn't allowed, which the original then can't work with.
  try {
    tr.doc.check();
    return tr;
  } catch {
    return new Transform(doc);
  }
}
/** The mapping of an edit for ours, and the document that it leads to. */
export function ownEdit(ours, tr) {
  const docs = [...tr.docs, tr.doc].map((doc) => ours.read(doc));
  const maps = tr.mapping.maps.map((map, i) => {
    const changes = [];
    map.forEach((from, to, newFrom, newTo) => {
      const [a, b] = [from, to].map((pos) => ours.pos(docs[i], pos));
      const [newA, newB] = [newFrom, newTo].map((pos) =>
        ours.pos(docs[i + 1], pos)
      );
      changes.push({ from: a, to: b, newFrom: newA, newTo: newB });
    });
    return { changes };
  });
  return { doc: docs.at(-1), mapping: { maps, mirrors: [] } };
}
