// Compares positions, slices and replacing with prosemirror-model on random documents.
import assert from 'node:assert/strict';
import { model, schema } from './original.mjs';
import { outcome, runs } from './ours.mjs';
import {
  randomDocument,
  randomFragment,
  randomPosition,
  randomRange,
  randomSlice,
} from './random.mjs';

const text = (value) => JSON.stringify(value);

runs('positions say what is around them', 2000, (ours, c) => {
  const { doc, p } = ours;
  const original = randomDocument(c);
  const node = ours.read(original);
  const units = (pos) => ours.units(node, pos);
  const [a, b] = [randomPosition(c, original), randomPosition(c, original)];
  const [at, other] = [original.resolve(a), original.resolve(b)];
  const [own, ownOther] = [a, b].map((pos) =>
    doc.Pool_resolve(p, node, ours.pos(node, pos))
  );
  assert.equal(own.depth, at.depth);
  for (let d = 0; d <= at.depth; d++) {
    assert.equal(ours.write(doc.ResolvedPos_node(own, d)), text(at.node(d)));
    assert.equal(doc.ResolvedPos_index(own, d), at.index(d));
    assert.equal(doc.ResolvedPos_indexAfter(own, d), at.indexAfter(d));
    assert.equal(units(doc.ResolvedPos_start(own, d)), at.start(d));
    assert.equal(units(doc.ResolvedPos_end(own, d)), at.end(d));
    assert.equal(
      units(doc.ResolvedPos_posAtIndex(own, p, at.index(d), d)),
      at.posAtIndex(at.index(d), d)
    );
    assert.equal(units(doc.ResolvedPos_before(own, d + 1)), at.before(d + 1));
    assert.equal(units(doc.ResolvedPos_after(own, d + 1)), at.after(d + 1));
  }
  const nodeJson = (n) => (n ? ours.write(n) : null);
  assert.equal(
    nodeJson(doc.ResolvedPos_nodeAfter(own, p)),
    at.nodeAfter && text(at.nodeAfter)
  );
  assert.equal(
    nodeJson(doc.ResolvedPos_nodeBefore(own, p)),
    at.nodeBefore && text(at.nodeBefore)
  );
  const marks = (set) => (set ? ours.text(doc.Pool_marksToJson(p, set)) : null);
  assert.equal(marks(doc.ResolvedPos_marks(own, p)), text(at.marks()));
  const across = at.marksAcross(other);
  assert.equal(
    marks(doc.ResolvedPos_marksAcross(own, p, ownOther)),
    across && text(across)
  );
  assert.equal(
    doc.ResolvedPos_sharedDepth(own, ownOther.pos),
    at.sharedDepth(b)
  );
  assert.equal(doc.ResolvedPos_sameParent(own, ownOther), at.sameParent(other));
  const type = c.pick(['', 'doc', 'list_item', 'blockquote']);
  const fits = (n) => !type || n.type.name === type;
  const range = at.blockRange(other, fits);
  const ownRange = doc.ResolvedPos_blockRange(
    own,
    p,
    ownOther,
    (n) => !type || doc.Pool_typeOf(p, n) === type
  );
  assert.deepEqual(
    ownRange && [
      units(ownRange.start),
      units(ownRange.end),
      ownRange.depth,
      ownRange.startIndex,
      ownRange.endIndex,
    ],
    range
      ? [range.start, range.end, range.depth, range.startIndex, range.endIndex]
      : undefined
  );
});

runs('slices', 2000, (ours, c) => {
  const { doc, p } = ours;
  const original = randomDocument(c);
  const node = ours.read(original);
  const [from, to] = randomRange(c, original);
  const parents = c.is(0.3);
  const slice = original.slice(from, to, parents);
  const own = doc.Pool_slice(
    p,
    node,
    ours.pos(node, from),
    ours.pos(node, to),
    parents
  );
  const same = (s, expected) =>
    assert.equal(s ? ours.writeSlice(s) : null, expected && text(expected));
  same(own, slice);
  const [, read] = ours.slice(slice);
  assert.ok(doc.Pool_sameSlice(p, read, own));
  for (const isolating of [true, false])
    same(
      doc.Pool_maxOpen(p, own.content, isolating),
      model.Slice.maxOpen(slice.content, isolating)
    );
  // Somewhere in the slice, where it isn't inside a character.
  const around = schema.nodes.doc.create(null, slice.content);
  const range = randomRange(
    c,
    around,
    slice.openStart,
    slice.content.size - slice.openEnd
  );
  const [a, b] = range.map((pos) => pos - slice.openStart);
  if (a < 0 || b > slice.size) return;
  const [more, ownMore] = ours.both(randomFragment(c, original));
  same(
    doc.Pool_insertAt(p, own, ours.posInSlice(own, a), ownMore),
    slice.insertAt(a, more)
  );
  const removed = outcome(() => slice.removeBetween(a, b));
  same(
    doc.Pool_removeBetween(
      p,
      own,
      ours.posInSlice(own, a),
      ours.posInSlice(own, b)
    ),
    removed === 'refused' ? null : removed
  );
});

runs('replacing', 2500, (ours, c) => {
  const { doc, p } = ours;
  let original = randomDocument(c);
  let node = ours.read(original);
  const source = c.is(0.5) ? original : randomDocument(c);
  for (let i = 0; i < 6; i++) {
    let [from, to] = randomRange(c, original);
    let slice = randomSlice(c, source);
    // Most places and slices don't go together, so look for some that may.
    for (let tries = 0; tries < 20; tries++) {
      if (
        original.resolve(from).depth - slice.openStart ===
        original.resolve(to).depth - slice.openEnd
      )
        break;
      [from, to] = randomRange(c, original);
      slice = c.is(0.3) ? model.Slice.empty : randomSlice(c, source);
    }
    const [, own] = ours.slice(slice);
    const [a, b] = [ours.pos(node, from), ours.pos(node, to)];
    const expected = outcome(() => original.replace(from, to, slice));
    const replaced = outcome(() => doc.Pool_replace(p, node, a, b, own));
    assert.equal(
      replaced === 'refused' ? replaced : ours.write(replaced),
      expected === 'refused' ? expected : text(expected)
    );
    if (expected !== 'refused') [original, node] = [expected, replaced];
  }
});
