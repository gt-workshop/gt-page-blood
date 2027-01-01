// Images that move in random documents, and that somebody drags over them, beside the original: the point that the view is
// asked about, the line that marks the gap, and the document after the image is dropped. A native program answers all of
// it once more.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { moveImage } from '../../../../../apps/page/src/editor/imageDrag.ts';
import { schema, state } from '../../../../doc/test/original.mjs';
import { Chance, randomDocument, seed } from '../../../../doc/test/random.mjs';
import { both } from '../../../../library/test/both.mjs';
import { Layout } from './layout.mjs';
import { packages, source } from './source.mjs';
import { drag } from './theirs.mjs';

const [ask, askNatively] = await both(source, packages);
const TIMES = Number(process.env.TIMES ?? 1);

/** Runs something many times, where each run has a seed of its own, which a failure tells. */
function runs(name, often, compare) {
  test(name, () => {
    for (let i = 0; i < often * TIMES; i++) {
      const own = (seed + i * 7919) >>> 0;
      compare(new Chance(own), `SEED=${own}`);
    }
  });
}

const { image } = schema.nodes;
/** The gaps in a document where an image can be. */
function gaps(doc) {
  const found = [];
  const look = (node, start) => {
    for (let i = 0, at = start; i <= node.childCount; i++) {
      if (node.canReplaceWith(i, i, image)) found.push(at);
      if (i < node.childCount) at += node.child(i).nodeSize;
    }
  };
  look(doc, 0);
  doc.descendants((node, pos) => void (node.isLeaf || look(node, pos + 1)));
  return found;
}
/** A document with at least one image, and where one is. */
function pictures(c) {
  let doc = randomDocument(c);
  const { tr } = state.EditorState.create({ doc });
  for (let i = c.below(3); i >= 0; i--)
    tr.insert(
      c.pick(gaps(tr.doc)),
      image.create({ src: `${i}.png`, alt: 'Hills' })
    );
  doc = tr.doc;
  doc.check();
  const found = [];
  doc.descendants((node, pos) => void (node.type === image && found.push(pos)));
  return { doc, from: c.pick(found) };
}
/** The document after an edit, and where the image is that is selected then. */
function after(edit) {
  if (!edit) return null;
  const { selection, doc } = edit;
  assert.ok(
    selection instanceof state.NodeSelection && selection.node.type === image
  );
  return [doc.toJSON(), selection.from, edit.scrolledIntoView];
}

runs('an image moves into another gap', 1500, (c, where) => {
  const { doc, from } = pictures(c);
  const to = c.pick(gaps(doc));
  const at = c.is(0.9) ? from : c.pick(gaps(doc));
  const edit = moveImage(state.EditorState.create({ doc }), at, to);
  ask(
    ['move', JSON.stringify(doc), `${at}`, `${to}`],
    after(edit),
    `${where} from ${at} to ${to} in ${JSON.stringify(doc)}`
  );
});

runs('somebody drags an image', 1500, (c, where) => {
  const { doc, from } = pictures(c);
  const layout = new Layout(c, doc);
  const points = Array.from({ length: 1 + c.below(8) }, () => layout.point());
  const { steps, edit } = drag(layout, doc, from, points);
  // Nothing is asked about a point where nothing can be dropped.
  for (const { asked, line } of steps) assert.ok(asked || !line, where);
  const over = steps.filter(({ asked }) => asked);
  const inside = (hit) => (hit && hit.inside >= 0 ? hit.inside : undefined);
  const seen = {
    paper: layout.paper,
    window: layout.window,
    blocks: [...layout.boxes].map(([at, area]) => ({ at, area })),
    points: over.map(({ x, y, asked: { hit } }) => ({
      x,
      y,
      pos: hit?.pos,
      inside: inside(hit),
    })),
  };
  const shown = over.map(({ asked, line }) => [...asked.at, line]);
  const isOver = steps.at(-1).asked;
  assert.ok(isOver || !edit, where);
  ask(
    ['drag', JSON.stringify(doc), `${from}`, JSON.stringify(seen)],
    [shown, isOver ? after(edit) : null],
    `${where} ${JSON.stringify({ from, doc, seen })}`,
    true,
    // The last point that somebody was over may not be the one where they let go.
    ([lines, dropped]) => [lines, isOver ? dropped : null]
  );
});

test('a native program gives the same answers', askNatively);
