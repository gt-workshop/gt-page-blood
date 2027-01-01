// Compares changes to random documents with prosemirror-transform.
import assert from 'node:assert/strict';
import { model, schema, transform } from './original.mjs';
import { outcome, runs } from './ours.mjs';
import {
  randomBlocks,
  randomDocument,
  randomFragment,
  randomMark,
  randomNode,
  randomPosition,
  randomRange,
  randomSlice,
  randomText,
} from './random.mjs';

const { Fragment, Mark, Slice } = model;
const { Mapping, Transform } = transform;
const text = (value) => JSON.stringify(value);
const TEXTBLOCKS = ['paragraph', 'heading', 'title', 'code_block', 'mdx_block'];
const AROUND = [
  'blockquote',
  'bullet_list',
  'ordered_list',
  'list_item',
  'mdx_component',
  'google_table',
  'google_row',
  'google_cell',
];

/** The same changes made with the original and with ours, of which `ours` is the first argument of every change. */
export class Both {
  constructor(ours, original) {
    Object.assign(this, { ours, p: ours.p, doc: ours.doc });
    this.start(original);
  }
  start(original) {
    this.tr = new Transform(original);
    this.own = this.doc.Transaction_new(this.p, this.ours.read(original));
  }
  /** A position in the document as it is now. */
  pos(units) {
    return this.ours.pos(this.own.doc, units);
  }
  kind(type, attrs) {
    return this.doc.Pool_kind(this.p, this.ours.read(type.create(attrs)));
  }
  mark(mark) {
    return this.doc.Pool_markAt(
      this.p,
      this.doc.Pool_marks(this.p, this.ours.read(schema.text('x', [mark]))),
      0
    );
  }
  /** Makes one change with both, which have to agree on it. Gives whether it was made. */
  change(name, original, own) {
    const expected = crashes(() => void original(this.tr));
    const result = outcome(() => void own(this.own));
    const changed = () =>
      `${name} of ${text(this.tr.docs.at(-1) ?? this.tr.doc)}`;
    assert.equal(result, expected, changed());
    if (expected === 'refused') return false;
    assert.equal(this.ours.write(this.own.doc), text(this.tr.doc), changed());
    const steps = this.own.steps.map((step, i) =>
      writeStep(this.ours, this.own.docs[i], step)
    );
    assert.deepEqual(steps, this.tr.steps.map(readStep), changed());
    return true;
  }
}
/** What the original gives, where a mistake in its own code is a refusal too. */
export function crashes(f) {
  try {
    return f();
  } catch {
    return 'refused';
  }
}

/** A step of ours as the original writes it, with positions in units of UTF-16. */
export function writeStep(ours, before, step) {
  const { doc } = ours;
  const units = (pos) => ours.units(before, pos);
  const mark = (m) => JSON.parse(ours.text(doc.Mark_toJson(m)));
  const range = (r) => {
    const stepType = r.add ? 'addMark' : 'removeMark';
    return {
      stepType,
      mark: mark(r.mark),
      from: units(r.from),
      to: units(r.to),
    };
  };
  const slice = (s) =>
    doc.Slice_size(s) > 0 ? { slice: JSON.parse(ours.writeSlice(s)) } : {};
  const structure = step.structure ? { structure: true } : {};
  switch (step.$) {
    case 'Replace':
      return {
        stepType: 'replace',
        from: units(step.from),
        to: units(step.to),
        ...slice(step.slice),
        ...structure,
      };
    case 'ReplaceAround':
      return {
        stepType: 'replaceAround',
        from: units(step.from),
        to: units(step.to),
        gapFrom: units(step.gapFrom),
        gapTo: units(step.gapTo),
        insert: ours.unitsInSlice(step.slice, step.insert),
        ...slice(step.slice),
        ...structure,
      };
    case 'Mark':
      return range(step._0);
    case 'MarkSet':
      return { stepType: 'markSet', steps: step._0.map(range) };
    case 'NodeMark':
      return {
        stepType: step.add ? 'addNodeMark' : 'removeNodeMark',
        pos: units(step.pos),
        mark: mark(step.mark),
      };
    case 'Attributes':
      return { stepType: 'attr', pos: units(step.pos) };
    case 'DocFormat':
      return { stepType: 'docAttr', attr: 'format', value: step._0 };
  }
}
/** The same for a step of the original. Ours don't say which attribute changes, so that is left out. */
export function readStep(step) {
  const { attr, value, ...json } = JSON.parse(text(step));
  return json.stepType === 'docAttr' ? { ...json, attr, value } : json;
}

/** A change for a position in a textblock or a range, as an editor makes them. */
const CHANGES = {
  replace(c, both, { from, to, slice }) {
    return [
      (tr) => tr.replace(from, to, slice),
      (tr, p, doc) =>
        doc.Transaction_replace(
          tr,
          p,
          both.pos(from),
          both.pos(to),
          both.ours.slice(slice)[1]
        ),
    ];
  },
  replaceRange(c, both, { from, to, slice }) {
    return [
      (tr) => tr.replaceRange(from, to, slice),
      (tr, p, doc) =>
        doc.Transaction_replaceRange(
          tr,
          p,
          both.pos(from),
          both.pos(to),
          both.ours.slice(slice)[1]
        ),
    ];
  },
  replaceRangeWith(c, both, { from, to }) {
    const names = Object.keys(schema.nodes).filter(
      (n) => n !== 'doc' && n !== 'text'
    );
    const node = c.is(0.3)
      ? schema.text(randomText(c))
      : randomNode(c, c.pick(names));
    const at = c.is(0.5) ? from : to;
    return [
      (tr) => tr.replaceRangeWith(from, at, node),
      (tr, p, doc) =>
        doc.Transaction_replaceRangeWith(
          tr,
          p,
          both.pos(from),
          both.pos(at),
          both.ours.read(node)
        ),
    ];
  },
  insert(c, both, { from, source }) {
    const cut = randomFragment(c, source);
    // Cut nodes would count as whole ones here, and break the rules inside.
    const broken = cut.content.some(
      (node) => crashes(() => node.check()) === 'refused'
    );
    const fragment = broken ? Fragment.from(randomBlocks(c)) : cut;
    return [
      (tr) => tr.insert(from, fragment),
      (tr, p, doc) =>
        doc.Transaction_insert(
          tr,
          p,
          both.pos(from),
          both.ours.both(fragment)[1]
        ),
    ];
  },
  delete(c, both, { from, to }) {
    return [
      (tr) => tr.delete(from, to),
      (tr, p, doc) =>
        doc.Transaction_delete(tr, p, both.pos(from), both.pos(to)),
    ];
  },
  deleteRange(c, both, { from, to }) {
    return [
      (tr) => tr.deleteRange(from, to),
      (tr, p, doc) =>
        doc.Transaction_deleteRange(tr, p, both.pos(from), both.pos(to)),
    ];
  },
  addMark(c, both, { from, to, mark = randomMark(c) }) {
    return [
      (tr) => tr.addMark(from, to, mark),
      (tr, p, doc) =>
        doc.Transaction_addMark(
          tr,
          p,
          both.pos(from),
          both.pos(to),
          both.mark(mark)
        ),
    ];
  },
  removeMark(c, both, { from, to, mark: other }) {
    const { doc, p, own } = both;
    const marks = [];
    both.tr.doc.nodesBetween(
      from,
      to,
      (node) => void marks.push(...node.marks)
    );
    const mark =
      marks.length && c.is(0.8) ? c.pick(marks) : (other ?? randomMark(c));
    const [a, b] = [both.pos(from), both.pos(to)];
    assert.equal(
      doc.Pool_rangeHasMark(p, own.doc, a, b, both.mark(mark)),
      both.tr.doc.rangeHasMark(from, to, mark)
    );
    assert.equal(
      doc.Pool_rangeHasMarkType(p, own.doc, a, b, mark.type.name),
      both.tr.doc.rangeHasMark(from, to, mark.type)
    );
    if (c.is(0.3))
      return [
        (tr) => tr.removeMark(from, to),
        (tr) => doc.Transaction_removeMarks(tr, p, a, b),
      ];
    if (c.is(0.5)) {
      return [
        (tr) => tr.removeMark(from, to, mark.type),
        (tr) => doc.Transaction_removeMarkType(tr, p, a, b, mark.type.name),
      ];
    }
    return [
      (tr) => tr.removeMark(from, to, mark),
      (tr, p, doc) => doc.Transaction_removeMark(tr, p, a, b, both.mark(mark)),
    ];
  },
  nodeMark(c, both) {
    const pos = randomNodePosition(
      c,
      both.tr.doc,
      c.is(0.8) ? (node) => node.isInline && !node.isText : undefined
    );
    const mark = c.is(0.4)
      ? (both.tr.doc.nodeAt(pos).marks[0] ?? randomMark(c))
      : randomMark(c);
    if (c.is(0.5)) {
      return [
        (tr) => tr.addNodeMark(pos, mark),
        (tr, p, doc) =>
          doc.Transaction_addNodeMark(tr, p, both.pos(pos), both.mark(mark)),
      ];
    }
    if (both.tr.doc.nodeAt(pos).isText) return CHANGES.nodeMark(c, both);
    return [
      (tr) => tr.removeNodeMark(pos, mark),
      (tr, p, doc) =>
        doc.Transaction_removeNodeMark(tr, p, both.pos(pos), both.mark(mark)),
    ];
  },
  setBlockType(c, both, { from, to }) {
    const made = randomNode(c, c.pick(TEXTBLOCKS));
    const kind = both.kind(made.type, made.attrs);
    return [
      (tr) => tr.setBlockType(from, to, made.type, made.attrs),
      (tr, p, doc) =>
        doc.Transaction_setBlockType(tr, p, both.pos(from), both.pos(to), kind),
    ];
  },
  setNodeMarkup(c, both) {
    const pos = randomNodePosition(c, both.tr.doc);
    const same =
      c.is(0.4) && !both.tr.doc.nodeAt(pos).isText
        ? both.tr.doc.nodeAt(pos).type.name
        : undefined;
    const made = randomNode(
      c,
      same ??
        c.pick([
          ...TEXTBLOCKS,
          ...AROUND,
          'image',
          'google_image',
          'hard_break',
        ])
    );
    return [
      (tr) => tr.setNodeMarkup(pos, made.type, made.attrs),
      (tr, p, doc) =>
        doc.Transaction_setNodeMarkup(
          tr,
          p,
          both.pos(pos),
          both.kind(made.type, made.attrs)
        ),
    ];
  },
  setNodeAttribute(c, both) {
    const pos = randomNodePosition(c, both.tr.doc);
    const node = both.tr.doc.nodeAt(pos);
    const values = {
      level: 3,
      open: '<Box a>',
      info: 'ts',
      order: 7,
      src: 'c.png',
      label: 'L',
    };
    const [name, value] = c.pick(Object.entries(values));
    if (!(name in node.attrs)) return CHANGES.setDocAttribute(c, both);
    const kind = both.kind(node.type, { ...node.attrs, [name]: value });
    return [
      (tr) => tr.setNodeAttribute(pos, name, value),
      (tr, p, doc) => doc.Transaction_setAttributes(tr, p, both.pos(pos), kind),
    ];
  },
  setDocAttribute(c) {
    const format = c.pick(['page', 'mdx']);
    return [
      (tr) => tr.setDocAttribute('format', format),
      (tr, p, doc) => doc.Transaction_setFormat(tr, p, format),
    ];
  },
  split(c, both, { from }) {
    const depth = 1 + c.below(3);
    const type = () =>
      c.is(0.5) ? null : c.pick([...TEXTBLOCKS, 'list_item', 'blockquote']);
    const types = c.is(0.5) ? undefined : Array.from({ length: depth }, type);
    const after = types?.map((name) => name && { type: schema.nodes[name] });
    const kinds =
      types?.map((name) =>
        name ? both.kind(schema.nodes[name]) : undefined
      ) ?? [];
    const { doc, p } = both;
    // The original throws where a change of its own left a node with content that isn't allowed.
    const can =
      crashes(() => transform.canSplit(both.tr.doc, from, depth, after)) ===
      true;
    assert.equal(
      doc.Pool_canSplit(p, both.own.doc, both.pos(from), depth, kinds),
      can,
      `split ${from} ${depth} ${types} of ${text(both.tr.doc)}`
    );
    if (!can && c.is(0.8))
      return CHANGES.deleteRange(c, both, { from, to: from });
    return [
      (tr) => tr.split(from, depth, after),
      (tr) => doc.Transaction_split(tr, p, both.pos(from), depth, kinds),
    ];
  },
  join(c, both) {
    const { doc, p } = both;
    const pos = randomNodePosition(c, both.tr.doc);
    const can = transform.canJoin(both.tr.doc, pos);
    assert.equal(doc.Pool_canJoin(p, both.own.doc, both.pos(pos)), can);
    const depth = c.is(0.8) ? 1 : 2;
    if (!can && c.is(0.5)) return CHANGES.join(c, both);
    return [
      (tr) => tr.join(pos, depth),
      (tr) => doc.Transaction_join(tr, p, both.pos(pos), depth),
    ];
  },
  lift(c, both, { from, to }) {
    const { doc, p } = both;
    const ranges = blockRanges(both, from, to);
    if (!ranges) return CHANGES.delete(c, both, { from, to });
    const [range, own] = ranges;
    const target = transform.liftTarget(range);
    assert.equal(doc.Pool_liftTarget(p, both.own.doc, own) ?? null, target);
    if (target === null) return CHANGES.delete(c, both, { from, to });
    return [
      (tr) => tr.lift(range, target),
      (tr) => doc.Transaction_lift(tr, p, own, target),
    ];
  },
  wrap(c, both, { from, to }) {
    const { doc, p } = both;
    const ranges = blockRanges(both, from, to);
    if (!ranges) return CHANGES.delete(c, both, { from, to });
    const [range, own] = ranges;
    const made = randomNode(c, c.pick(AROUND));
    const around = transform.findWrapping(range, made.type, made.attrs);
    const ownAround = doc.Pool_findWrapping(
      p,
      own,
      both.kind(made.type, made.attrs),
      own
    );
    const shown = ownAround?.map((kind) =>
      JSON.parse(both.ours.write(doc.Pool_nodeWith(p, kind, doc.Pool_empty(p))))
    );
    assert.deepEqual(
      shown ?? null,
      around &&
        around.map(({ type, attrs }) => JSON.parse(text(type.create(attrs))))
    );
    if (!around) return CHANGES.addMark(c, both, { from, to });
    return [
      (tr) => tr.wrap(range, around),
      (tr) => doc.Transaction_wrap(tr, p, own, ownAround),
    ];
  },
  clearIncompatible(c, both) {
    const { doc, p } = both;
    const pos = randomNodePosition(c, both.tr.doc);
    // The original would put something inside the text.
    if (both.tr.doc.nodeAt(pos).isText)
      return CHANGES.clearIncompatible(c, both);
    const type = schema.nodes[c.pick([...TEXTBLOCKS, ...AROUND])];
    return [
      (tr) => tr.clearIncompatible(pos, type),
      (tr) =>
        doc.Transaction_clearIncompatible(
          tr,
          p,
          both.pos(pos),
          type.name,
          doc.Type_contentMatch(type.name)
        ),
    ];
  },
  // Steps that no function makes, such as those that only change the structure.
  step(c, both, { from, to, slice }) {
    const { doc, p, ours } = both;
    // The original overlooks text that is as long as it takes to get out of the nodes around it. Bytes are longer.
    const structure =
      c.is(0.6) &&
      /^[\0-\x7f]*$/.test(both.tr.doc.textBetween(from, to) + text(slice));
    const own = ours.slice(slice)[1];
    if (c.is(0.5))
      return [
        (tr) => tr.step(new transform.ReplaceStep(from, to, slice, structure)),
        (tr) =>
          doc.Transaction_step(tr, p, {
            $: 'Replace',
            from: both.pos(from),
            to: both.pos(to),
            slice: own,
            structure,
          }),
      ];
    const [gapFrom, gapTo] = randomRange(c, both.tr.doc, from, to);
    const around = schema.nodes.doc.create(null, slice.content);
    const insert =
      randomPosition(
        c,
        around,
        slice.openStart,
        slice.content.size - slice.openEnd
      ) - slice.openStart;
    return [
      (tr) =>
        tr.step(
          new transform.ReplaceAroundStep(
            from,
            to,
            gapFrom,
            gapTo,
            slice,
            insert,
            structure
          )
        ),
      (tr) =>
        doc.Transaction_step(tr, p, {
          $: 'ReplaceAround',
          from: both.pos(from),
          to: both.pos(to),
          gapFrom: both.pos(gapFrom),
          gapTo: both.pos(gapTo),
          slice: own,
          insert: ours.posInSlice(own, insert),
          structure,
        }),
    ];
  },
};
/** The position before a random node in a document, one that `fits` if there is any. */
export function randomNodePosition(c, doc, fits = () => true) {
  const [all, fitting] = [[], []];
  doc.descendants(
    (node, pos) => void (all.push(pos), fits(node) && fitting.push(pos))
  );
  return c.pick(fitting.length ? fitting : all);
}
/** The range of blocks around two positions, for both. */
export function blockRanges(both, from, to) {
  const { doc, p } = both;
  const range = both.tr.doc.resolve(from).blockRange(both.tr.doc.resolve(to));
  const [a, b] = [from, to].map((pos) =>
    doc.Pool_resolve(p, both.own.doc, both.pos(pos))
  );
  const own = doc.ResolvedPos_blockRange(a, p, b, () => true);
  assert.equal(own?.depth, range?.depth);
  return range && [range, own];
}
/** Makes a random change, and gives its name when it was made. */
export function randomChange(c, both, source = both.tr.doc) {
  const name = c.pick(Object.keys(CHANGES));
  const [from, to] = c.is(0.3)
    ? Array(2).fill(randomPosition(c, both.tr.doc))
    : randomRange(c, both.tr.doc);
  const slice = c.is(0.15) ? Slice.empty : randomSlice(c, source);
  const [original, own] = CHANGES[name](c, both, { from, to, slice, source });
  return (
    both.change(`${name} ${from}-${to} ${slice}`, original, (tr) =>
      own(tr, both.p, both.doc)
    ) && name
  );
}

runs('changes', 3000, (ours, c) => {
  const both = new Both(ours, randomDocument(c));
  const source = c.is(0.5) ? both.tr.doc : randomDocument(c);
  for (let i = 0; i < 6; i++)
    if (!randomChange(c, both, source))
      both.start(both.tr.docs[0] ?? both.tr.doc);
});

runs('steps that are undone, moved and made one', 2000, (ours, c) => {
  const { doc, p } = ours;
  const original = randomDocument(c);
  const both = new Both(ours, original);
  for (let i = 0; i < 5; i++) if (!randomChange(c, both)) return;
  const { tr, own } = both;
  // Positions, and steps of the first version, move the same way.
  const { maps } = tr.mapping;
  const mapping = new Mapping();
  const ownMapping = { maps: [], mirrors: [] };
  maps.forEach((map, i) => {
    mapping.appendMap(map);
    doc.Mapping_add(ownMapping, own.mapping.maps[i]);
  });
  const undone = c.below(maps.length + 1);
  // The last document that the mapping leads to, from both.
  let [end, ownEnd] = [tr.doc, own.doc];
  for (let i = maps.length - 1; i >= undone; i--) {
    mapping.appendMap(maps[i].invert(), i);
    doc.Mapping_addMirror(
      ownMapping,
      doc.StepMap_invert(own.mapping.maps[i]),
      i
    );
    [end, ownEnd] = [tr.docs[i], own.docs[i]];
  }
  for (let i = 0; i < 10; i++) {
    const pos = randomPosition(c, original);
    for (const [side, assoc] of [
      ['Before', -1],
      ['After', 1],
    ]) {
      const expected = mapping.mapResult(pos, assoc);
      const result = doc.Mapping_mapResult(
        ownMapping,
        ours.pos(own.docs[0] ?? own.doc, pos),
        side,
        0
      );
      assert.equal(ours.units(ownEnd, result.pos), expected.pos);
      assert.equal(
        ours.units(
          ownEnd,
          doc.Mapping_map(
            ownMapping,
            ours.pos(own.docs[0] ?? own.doc, pos),
            side,
            0
          )
        ),
        mapping.map(pos, assoc)
      );
      assert.deepEqual(
        [
          doc.MapResult_deleted(result),
          doc.MapResult_deletedBefore(result),
          doc.MapResult_deletedAfter(result),
          doc.MapResult_deletedAcross(result),
        ],
        [
          expected.deleted,
          expected.deletedBefore,
          expected.deletedAfter,
          expected.deletedAcross,
        ]
      );
    }
  }
  const other = new Both(ours, original);
  if (randomChange(c, other)) {
    for (const [i, step] of other.tr.steps.entries()) {
      if (i > 0) break;
      const moved = step.map(mapping);
      const ownMoved = doc.Step_map(other.own.steps[i], ownMapping, 0);
      assert.deepEqual(
        ownMoved && writeStep(ours, ownEnd, ownMoved),
        moved ? readStep(moved) : undefined
      );
      if (moved) {
        const after = crashes(() => moved.apply(end).doc ?? 'refused');
        const ownAfter = outcome(() => doc.Step_apply(ownMoved, p, ownEnd));
        const shown = `${text(moved)} in ${text(end)}`;
        assert.equal(
          ownAfter === 'refused' ? ownAfter : ours.write(ownAfter),
          after === 'refused' ? after : text(after),
          shown
        );
      }
    }
  }
  // Steps that follow each other become one the same way.
  for (let i = 1; i < tr.steps.length; i++) {
    const merged = tr.steps[i - 1].merge(tr.steps[i]);
    const ownMerged = doc.Step_merge(own.steps[i - 1], p, own.steps[i]);
    assert.deepEqual(
      ownMerged && writeStep(ours, own.docs[i - 1], ownMerged),
      merged ? readStep(merged) : undefined
    );
  }
  compareUndoing(both);
});
/** Undoes each step of a transaction by itself with both, which have to agree on the step and on what it gives. */
function compareUndoing({ ours, doc, p, tr, own }) {
  for (let i = tr.steps.length - 1; i >= 0; i--) {
    const back = tr.steps[i].invert(tr.docs[i]);
    const ownBack = doc.Step_invert(own.steps[i], p, own.docs[i]);
    const after = own.docs[i + 1] ?? own.doc;
    assert.deepEqual(writeStep(ours, after, ownBack), readStep(back));
    const before = crashes(
      () => back.apply(tr.docs[i + 1] ?? tr.doc).doc ?? 'refused'
    );
    const ownBefore = outcome(() => doc.Step_apply(ownBack, p, after));
    const shown = `${text(back)} in ${text(tr.docs[i + 1] ?? tr.doc)}`;
    assert.equal(
      ownBefore === 'refused' ? ownBefore : ours.write(ownBefore),
      before === 'refused' ? before : text(before),
      shown
    );
  }
}

// Two comments of Google Docs can be on the same text, and JSON can even have the same mark twice.
runs('marks that are on a text more than once', 1500, (ours, c) => {
  const { doc, p } = ours;
  const few = Array.from({ length: 3 }, () => randomMark(c));
  const words = Array.from({ length: 1 + c.below(4) }, () => {
    const marks = Array.from({ length: c.below(4) }, () => c.pick(few));
    return schema.text(randomText(c), Mark.setFrom(marks));
  });
  const original = schema.node(
    'doc',
    null,
    schema.node('paragraph', null, words)
  );
  // Saved, read again and checked.
  const node = ours.read(original);
  assert.equal(ours.write(node), text(original));
  assert.equal(
    outcome(() => void doc.Pool_check(p, node)),
    outcome(() => void original.check()),
    text(original)
  );
  const both = new Both(ours, original);
  for (let i = 0; i < 6; i++) {
    const name = c.pick(['addMark', 'removeMark']);
    const [from, to] = randomRange(c, both.tr.doc);
    const range = { from, to, mark: c.pick(few) };
    const [change, own] = CHANGES[name](c, both, range);
    both.change(`${name} ${from}-${to}`, change, (tr) => own(tr, p, doc));
  }
  compareUndoing(both);
});

runs('places for a node or a slice', 2000, (ours, c) => {
  const { doc, p } = ours;
  const original = randomDocument(c);
  const node = ours.read(original);
  const units = (pos) => (pos === undefined ? null : ours.units(node, pos));
  for (let i = 0; i < 8; i++) {
    const pos = randomPosition(c, original);
    const own = ours.pos(node, pos);
    const type = c.pick(Object.keys(schema.nodes));
    assert.equal(
      units(doc.Pool_insertPoint(p, node, own, type)),
      transform.insertPoint(original, pos, schema.nodes[type])
    );
    const slice = c.is(0.3)
      ? new Slice(Fragment.from(randomBlocks(c)), 0, 0)
      : randomSlice(c, original);
    assert.equal(
      units(doc.Pool_dropPoint(p, node, own, ours.slice(slice)[1])),
      transform.dropPoint(original, pos, slice)
    );
  }
});
