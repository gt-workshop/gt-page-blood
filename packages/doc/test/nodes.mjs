// Compares nodes, marks and JSON with prosemirror-model on random documents.
import assert from 'node:assert/strict';
import { model, schema } from './original.mjs';
import { outcome, runs } from './ours.mjs';
import {
  randomDocument,
  randomMark,
  randomPosition,
  randomRange,
} from './random.mjs';

const text = (value) => JSON.stringify(value);

runs('documents are read and written', 1500, (ours, c) => {
  const doc = randomDocument(c);
  assert.equal(ours.write(ours.read(doc)), text(doc));
});

/** Changes something anywhere in JSON. */
function spoil(c, value) {
  const places = [];
  const visit = (holder) => {
    for (const key of Object.keys(holder)) {
      places.push([holder, key]);
      if (holder[key] && typeof holder[key] === 'object') visit(holder[key]);
    }
  };
  visit(value);
  const [holder, key] = c.pick(places);
  const numbers = [0, 1, 1.5, 7];
  const others = [
    undefined,
    null,
    false,
    true,
    ...numbers,
    '',
    'x',
    'text',
    'paragraph',
    'mdx',
    [],
    {},
    [{}],
    [null],
  ];
  // Two accidents of the original that nobody ever saved: '' for `attrs` gives every attribute the value '', and a list
  // with the name of a type counts as the name.
  const odd = (value) =>
    (key === 'attrs' && value === '') ||
    (key === 'type' && Array.isArray(value));
  const other = c.pick(others.filter((value) => !odd(value)));
  if (other === undefined && !Array.isArray(holder)) delete holder[key];
  else holder[key] = other ?? null;
}
runs('JSON with mistakes is read or refused alike', 4000, (ours, c) => {
  const value = JSON.parse(text(randomDocument(c)));
  for (let i = 0; i <= c.below(3); i++) spoil(c, value);
  const expected = outcome(() => {
    const node = model.Node.fromJSON(schema, value);
    // Nothing checks these two. Ours are a number or nothing.
    node.descendants(({ type, attrs }) => {
      if (type.name !== 'google_image') return;
      for (const name of ['width', 'height'])
        if (typeof attrs[name] !== 'number') attrs[name] = null;
    });
    return text(node);
  });
  assert.equal(
    outcome(() => ours.write(ours.read(value))),
    expected,
    text(value)
  );
});

runs('sets of marks', 2000, (ours, c) => {
  const { doc, p } = ours;
  const marks = Array.from({ length: c.below(5) }, () => randomMark(c));
  let original = model.Mark.setFrom(marks);
  let set = doc.Pool_marksFromJson(p, ours.value(marks));
  const same = () =>
    assert.equal(ours.text(doc.Pool_marksToJson(p, set)), text(original));
  same();
  for (let i = 0; i < 6; i++) {
    const mark =
      c.is(0.5) && original.length ? c.pick(original) : randomMark(c);
    const own = doc.Mark_fromJson(ours.value(mark));
    assert.equal(doc.Pool_hasMark(p, set, own), mark.isInSet(original));
    if (c.is(0.6)) {
      original = mark.addToSet(original);
      set = doc.Pool_addMark(p, set, own);
    } else if (c.is(0.5)) {
      original = mark.removeFromSet(original);
      set = doc.Pool_removeMark(p, set, own);
    } else {
      original = mark.type.removeFromSet(original);
      set = doc.Pool_removeMarkType(p, set, mark.type.name);
    }
    same();
  }
});

runs('walking, cutting and reading text', 1500, (ours, c) => {
  const { doc, p } = ours;
  const original = randomDocument(c);
  const node = ours.read(original);
  const [from, to] = randomRange(c, original);
  const [a, b] = [ours.pos(node, from), ours.pos(node, to)];
  const walked = [[], []];
  const stop = c.is(0.3) ? 'list_item' : '';
  original.nodesBetween(from, to, (n, pos, parent, index) => {
    walked[0].push([
      n.type.name,
      pos,
      n.nodeSize,
      parent.type.name,
      index,
      text(n.marks),
    ]);
    return n.type.name !== stop;
  });
  doc.Pool_nodesBetween(p, node, a, b, (n, pos, parent, index) => {
    const marks = ours.text(doc.Pool_marksToJson(p, doc.Pool_marks(p, n)));
    const name = doc.Type_name(doc.Pool_typeOf(p, n));
    const around = doc.Type_name(doc.Pool_typeOf(p, parent));
    walked[1].push([
      name,
      ours.units(node, pos),
      doc.Pool_unitsOf(p, n),
      around,
      index,
      marks,
    ]);
    return name !== stop;
  });
  assert.deepEqual(walked[1], walked[0]);
  assert.equal(
    ours.write(doc.Pool_cutNode(p, node, a, b)),
    text(original.cut(from, to))
  );
  for (const [blocks, leaves] of [
    ['', ''],
    ['\n', ''],
    ['|', '*'],
    ['', '*'],
  ])
    assert.equal(
      doc.Pool_textBetween(p, node, a, b, { blocks, leaves }),
      original.textBetween(from, to, blocks, leaves)
    );
  assert.equal(doc.Pool_textContent(p, node), original.textContent);
  const at = doc.Pool_nodeAt(p, node, a);
  assert.equal(at && ours.write(at), text(original.nodeAt(from) ?? undefined));
});

runs('fragments are put together', 1500, (ours, c) => {
  const { doc, p } = ours;
  const original = randomDocument(c);
  const node = ours.read(original);
  const cuts = [0, 1].map(() => randomRange(c, original));
  const [x, y] = cuts.map(([from, to]) => original.content.cut(from, to));
  const all = doc.Pool_content(p, node);
  const [u, v] = cuts.map(([from, to]) =>
    doc.Pool_cut(p, all, ours.pos(node, from), ours.pos(node, to))
  );
  const json = (fragment) => ours.text(doc.Pool_fragmentToJson(p, fragment));
  const same = (fragment, expected) =>
    assert.equal(json(fragment), text(expected.content));
  same(doc.Pool_append(p, u, v), x.append(y));
  const inline = [x, y].map((f) =>
    f.content.flatMap((n) => (n.isTextblock ? n.content.content : []))
  );
  const own = inline.map((nodes) =>
    doc.Pool_fragment(
      p,
      nodes.map((n) => ours.read(n))
    )
  );
  const [i, j] = inline.map((nodes) => model.Fragment.from(nodes));
  same(own[0], i);
  same(doc.Pool_append(p, own[0], own[1]), i.append(j));
});

runs('where two documents differ', 3000, (ours, c) => {
  const { doc, p } = ours;
  const a = randomDocument(c);
  // A small change, or one that only looks like a change.
  const [from, to] = randomRange(c, a);
  const b = c.is(0.2)
    ? model.Node.fromJSON(schema, JSON.parse(text(a)))
    : a.copy(
        a.content.cut(0, from).append(a.content.cut(c.is(0.5) ? to : from))
      );
  const [x, y] = [ours.read(a), ours.read(b)];
  const start = doc.Pool_findDiffStart(
    p,
    doc.Pool_content(p, x),
    doc.Pool_content(p, y)
  );
  assert.equal(
    start === undefined ? null : ours.units(x, start),
    a.content.findDiffStart(b.content)
  );
  const end = doc.Pool_findDiffEnd(
    p,
    doc.Pool_content(p, x),
    doc.Pool_content(p, y)
  );
  assert.deepEqual(
    end === undefined
      ? null
      : { a: ours.units(x, end.a), b: ours.units(y, end.b) },
    a.content.findDiffEnd(b.content)
  );
  assert.equal(doc.Pool_eq(p, x, y), a.eq(b));
  const pos = randomPosition(c, a);
  assert.equal(ours.units(x, ours.pos(x, pos)), pos);
});
