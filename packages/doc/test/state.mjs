// Compares selections, edits and undoing with prosemirror-state and prosemirror-history.
import assert from 'node:assert/strict';
import { history, model, schema, state } from './original.mjs';
import { runs } from './ours.mjs';
import {
  randomDocument,
  randomMark,
  randomNode,
  randomPosition,
  randomRange,
  randomSlice,
  randomText,
} from './random.mjs';
import {
  Both,
  crashes,
  randomChange,
  randomNodePosition,
  readStep,
  writeStep,
} from './transform.mjs';

const { Mark, Slice } = model;
const { AllSelection, EditorState, NodeSelection, Selection, TextSelection } =
  state;
const text = (value) => JSON.stringify(value);
const SIDES = [
  ['Before', -1],
  ['After', 1],
];

/** A selection of ours as the original writes it. */
function writeSelection(ours, node, selection) {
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
function readSelection(ours, node, selection) {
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

runs('selections', 2000, (ours, c) => {
  const { doc, p } = ours;
  const original = randomDocument(c);
  const node = ours.read(original);
  const same = (own, expected, shown) =>
    assert.deepEqual(
      writeSelection(ours, node, own),
      expected?.toJSON() ?? null,
      `${shown} in ${text(original)}`
    );
  same(
    doc.Pool_selectionAtStart(p, node),
    Selection.atStart(original),
    'start'
  );
  same(doc.Pool_selectionAtEnd(p, node), Selection.atEnd(original), 'end');
  const resolve = (pos) => [
    original.resolve(pos),
    doc.Pool_resolve(p, node, ours.pos(node, pos)),
  ];
  for (let i = 0; i < 8; i++) {
    const [[a, ownA], [b, ownB]] = [
      resolve(randomPosition(c, original)),
      resolve(randomPosition(c, original)),
    ];
    for (const [side, dir] of SIDES) {
      const only = c.is(0.5);
      const shown = `${a.pos} ${b.pos} ${dir} ${only}`;
      same(
        doc.Pool_findSelection(p, ownA, side, only),
        Selection.findFrom(a, dir, only),
        `from ${shown}`
      );
      same(
        doc.Pool_selectionNear(p, ownA, side),
        Selection.near(a, dir),
        `near ${shown}`
      );
      same(
        doc.Pool_selectionBetween(p, ownA, ownB, side),
        TextSelection.between(a, b, dir),
        `between ${shown}`
      );
      same(
        doc.Pool_selectionBetween(p, ownA, ownA, side),
        TextSelection.between(a, a, dir),
        `at ${shown}`
      );
    }
    const selection = randomSelection(c, original);
    const own = readSelection(ours, node, selection);
    same(own, selection, 'random');
    assert.equal(
      ours.writeSlice(doc.Pool_selected(p, node, own)),
      text(selection.content())
    );
    assert.equal(doc.Selection_isEmpty(own), selection.empty);
    assert.equal(
      doc.Selection_cursor(own) ?? null,
      selection.$cursor ? own.head : null
    );
    assert.equal(doc.Selection_isVisible(own), selection.visible);
    assert.deepEqual(
      [own.$ === 'All' || doc.Selection_from(own), doc.Selection_to(own)].map(
        Number
      ),
      [
        own.$ === 'All' ? 1 : ours.pos(node, selection.from),
        ours.pos(node, selection.to),
      ]
    );
  }
});

/** How many steps the original has to make to undo something, unless it has to go around others. */
function stepsToUndo(state, name) {
  const { items, eventCount } =
    state.history$[name === 'undo' ? 'done' : 'undone'];
  for (let i = items.length - 1, steps = 0; eventCount; i--) {
    const { step, selection } = items.get(i);
    if (!step) break;
    steps++;
    if (selection) return steps;
  }
  return 0;
}

/** An editor of the original and one of ours, which make the same edits. */
export class Editors extends Both {
  constructor(ours, original, selection) {
    super(ours, original);
    this.state = EditorState.create({
      doc: original,
      selection,
      plugins: [history.history()],
    });
    this.ownState = this.doc.State_new(this.p, this.own.doc);
    if (selection)
      this.ownState.selection = readSelection(ours, this.own.doc, selection);
    this.now = 1000;
    this.begin();
  }
  /** Starts an edit, and leaves the one before it if that wasn't made. */
  begin() {
    this.tr = this.state.tr;
    this.own = this.doc.State_tr(this.ownState);
  }
  select(selection) {
    this.tr.setSelection(selection);
    this.doc.Transaction_setSelection(
      this.own,
      readSelection(this.ours, this.own.doc, selection)
    );
  }
  /** What is selected in the edit so far. It is looked up when somebody asks, so both have to be asked. */
  selection() {
    this.doc.Transaction_selection(this.own, this.p);
    return this.tr.selection;
  }
  /** Compares what is selected in the edit so far, and the marks for the next text. */
  compareEdit(shown) {
    const { doc, own, ours, p, tr } = this;
    shown += ` with ${text(tr.steps)}`;
    assert.deepEqual(
      writeSelection(ours, own.doc, doc.Transaction_selection(own, p)),
      tr.selection.toJSON(),
      shown
    );
    assert.equal(this.writeMarks(own.storedMarks), text(tr.storedMarks), shown);
    assert.deepEqual(
      [own.selectionSet, own.storedMarksSet],
      [tr.selectionSet, tr.storedMarksSet],
      shown
    );
  }
  writeMarks(marks) {
    if (!marks) return 'null';
    return text(
      JSON.parse(this.ours.write(this.doc.Pool_textNode(this.p, 'x', marks)))
        .marks ?? []
    );
  }
  ownMarks(marks) {
    return this.doc.Pool_marks(this.p, this.ours.read(schema.text('x', marks)));
  }
  apply(shown) {
    const { doc, ours, ownState, p } = this;
    this.state = this.state.apply(this.tr.setTime(this.now));
    doc.State_apply(ownState, p, this.own, this.now);
    assert.equal(ours.write(ownState.doc), text(this.state.doc), shown);
    assert.deepEqual(
      writeSelection(ours, ownState.doc, ownState.selection),
      this.state.selection.toJSON(),
      shown
    );
    assert.equal(
      this.writeMarks(ownState.storedMarks),
      text(this.state.storedMarks),
      shown
    );
    assert.deepEqual(
      [ownState.history.done.events, ownState.history.undone.events],
      [history.undoDepth(this.state), history.redoDepth(this.state)],
      shown
    );
    assert.equal(
      doc.History_canUndo(ownState.history),
      history.undo(this.state)
    );
    assert.equal(
      doc.History_canRedo(ownState.history),
      history.redo(this.state)
    );
  }
  /** Drops what nobody needs any more, which the checked build does and the fast one leaves to JavaScript. */
  keepOnly() {
    const { doc, p, ownState } = this;
    doc.Pool_keepOnly(p, doc.Held_of(ownState, doc.HolderForState));
  }
  /**
   * Undoes or redoes something. Gives whether there was something.
   *
   * The original loses its way when a step can't be undone, and after an edit that was added to an undo: then older
   * steps are made in the wrong places. Ours go around such a change, so there is nothing to compare from then on.
   */
  undo(name) {
    const { ours, doc, p } = this;
    const steps = stepsToUndo(this.state, name);
    let tr;
    this.broken ||=
      crashes(() => void history[name](this.state, (made) => (tr = made))) ===
      'refused';
    if (this.broken || (tr?.steps.length ?? 0) < steps) {
      this.broken = true;
      return false;
    }
    const own = doc[`State_${name}`](this.ownState, p);
    assert.equal(own !== undefined, tr !== undefined, name);
    if (!tr) return false;
    const shown = `${name} in ${text(this.state.doc)}`;
    assert.deepEqual(
      own.steps.map((step, i) => writeStep(ours, own.docs[i], step)),
      tr.steps.map(readStep),
      shown
    );
    assert.equal(own.scrollIntoView, tr.scrolledIntoView);
    [this.tr, this.own] = [tr, own];
    this.apply(shown);
    return true;
  }
}

/** Things that an editor does in an edit. They give whether that was possible. */
const EDITS = {
  select(c, e) {
    e.select(randomSelection(c, e.tr.doc));
    return true;
  },
  type(c, e) {
    const typed = c.is(0.15) ? '' : randomText(c);
    return e.change(
      `typing ${typed}`,
      (tr) => tr.insertText(typed),
      (tr) => e.doc.Transaction_insertText(tr, e.p, typed)
    );
  },
  typeAt(c, e) {
    const typed = c.is(0.15) ? '' : randomText(c);
    // Often right where something is selected.
    const { from, to } = e.selection();
    const [a, b] = c.is(0.4) ? [from, to] : randomRange(c, e.tr.doc);
    return e.change(
      `typing ${typed} at ${a}-${b}`,
      (tr) => tr.insertText(typed, a, b),
      (tr) => e.doc.Transaction_insertTextAt(tr, e.p, typed, e.pos(a), e.pos(b))
    );
  },
  replace(c, e) {
    const slice = c.is(0.2)
      ? Slice.empty
      : randomSlice(c, c.is(0.5) ? e.tr.doc : randomDocument(c));
    // The original makes a difference between empty slices, and we don't.
    const own = slice.size || slice.openStart ? slice : Slice.empty;
    return e.change(
      `replacing by ${own}`,
      (tr) => tr.replaceSelection(own),
      (tr) => e.doc.Transaction_replaceSelection(tr, e.p, e.ours.slice(own)[1])
    );
  },
  replaceWith(c, e) {
    const names = Object.keys(schema.nodes).filter(
      (n) => n !== 'doc' && n !== 'text'
    );
    const node = c.is(0.2)
      ? schema.text(randomText(c), [randomMark(c)])
      : randomNode(c, c.pick(names));
    const inherit = c.is(0.5);
    return e.change(
      `replacing by ${node} ${inherit}`,
      (tr) => tr.replaceSelectionWith(node, inherit),
      (tr) =>
        e.doc.Transaction_replaceSelectionWith(
          tr,
          e.p,
          e.ours.read(node),
          inherit
        )
    );
  },
  delete(c, e) {
    return e.change(
      'deleting',
      (tr) => tr.deleteSelection(),
      (tr) => e.doc.Transaction_deleteSelection(tr, e.p)
    );
  },
  storeMarks(c, e) {
    const mark = randomMark(c);
    const { doc, own, p, tr } = e;
    const marks = c.is(0.3)
      ? null
      : Mark.setFrom([mark, randomMark(c)].slice(0, c.below(3)));
    const ownMarks = marks && e.ownMarks(marks);
    c.pick([
      () => [
        tr.addStoredMark(mark),
        doc.Transaction_addStoredMark(own, p, e.mark(mark)),
      ],
      () => [
        tr.removeStoredMark(mark.type),
        doc.Transaction_removeStoredMark(own, p, mark.type.name),
      ],
      () => [
        tr.setStoredMarks(marks),
        doc.Transaction_setStoredMarks(own, ownMarks ?? undefined),
      ],
      () =>
        marks && [
          tr.ensureMarks(marks),
          doc.Transaction_ensureMarks(own, p, ownMarks),
        ],
    ])();
    return true;
  },
  change: (c, e) => randomChange(c, e),
};
/** Makes a random edit with both, and notes random things about it. Gives whether it was made. */
export function randomEdit(c, e, before) {
  e.begin();
  const names = Object.keys(EDITS);
  const count = c.is(0.6) ? 1 : 1 + c.below(4);
  for (let i = 0; i < count; i++) {
    const name = c.is(0.3) ? 'type' : c.pick(names);
    const shown = `${name} in ${text(e.tr.doc)}`;
    if (!EDITS[name](c, e)) return false;
    // Asking what is selected can make a difference later.
    if (c.is(0.5)) e.compareEdit(shown);
  }
  const note = (key, value, own) => {
    e.tr.setMeta(key, value);
    e.own[own ?? key] = value;
  };
  assert.equal(e.doc.Transaction_isGeneric(e.own), e.tr.isGeneric);
  if (c.is(0.2)) note('addToHistory', false);
  if (c.is(0.05)) note('composition', c.below(3));
  if (c.is(0.1)) {
    history.closeHistory(e.tr);
    e.own.closeHistory = true;
  }
  if (before && c.is(0.1)) {
    e.tr.setMeta('appendedTransaction', before.tr);
    e.doc.Transaction_appendTo(e.own, before.own);
    e.broken = history.isHistoryTransaction(before.tr) && e.tr.docChanged;
  }
  assert.equal(e.doc.Transaction_isGeneric(e.own), e.tr.isGeneric);
  return true;
}

runs('edits, and what can be undone', 2000, (ours, c) => {
  const original = randomDocument(c);
  const e = new Editors(
    ours,
    original,
    c.is(0.7) ? randomSelection(c, original) : undefined
  );
  let before;
  for (let i = 0; i < 12 && !e.broken; i++) {
    if (c.is(0.2)) e.keepOnly();
    if (c.is(0.25)) {
      if (e.undo(c.is(0.6) ? 'undo' : 'redo'))
        before = { tr: e.tr, own: e.own };
      continue;
    }
    if (c.is(0.3)) e.now += c.pick([100, 499, 500, 501, 3000]);
    if (!randomEdit(c, e, before)) continue;
    const shown = `${text(e.tr.steps)} in ${text(e.state.doc)}`;
    e.apply(shown);
    before = { tr: e.tr, own: e.own };
  }
  // All the way back, and all the way forward.
  while (e.undo('undo')) e.keepOnly();
  while (e.undo('redo')) e.keepOnly();
});

runs('typing and deleting a little at a time', 300, (ours, c) => {
  const original = randomDocument(c);
  const e = new Editors(
    ours,
    original,
    Selection.near(original.resolve(randomPosition(c, original)))
  );
  for (let i = 0; i < 40 && !e.broken; i++) {
    e.now += c.pick([50, 50, 50, 200, 700]);
    e.begin();
    const { $cursor } = e.selection();
    if (c.is(0.1)) {
      if (!EDITS.typeAt(c, e)) continue;
      if (c.is(0.8)) {
        e.tr.setMeta('addToHistory', false);
        e.own.addToHistory = false;
      }
    } else if (c.is(0.08)) e.select(randomSelection(c, e.tr.doc));
    else if (c.is(0.2) && $cursor?.parentOffset) {
      const from = randomPosition(
        c,
        e.tr.doc,
        $cursor.pos - 1,
        $cursor.pos - 1
      );
      const [a, b] = [e.pos(from), e.pos($cursor.pos)];
      e.change(
        'deleting back',
        (tr) => tr.delete(from, $cursor.pos),
        (tr) => e.doc.Transaction_delete(tr, e.p, a, b)
      );
    } else if (!EDITS.type(c, e)) continue;
    e.apply(`${text(e.tr.steps)} in ${text(e.state.doc)}`);
    if (c.is(0.1)) e.keepOnly();
    if (c.is(0.1)) e.undo(c.is(0.6) ? 'undo' : 'redo');
  }
  while (e.undo('undo'));
  assert.ok(!e.undo('undo'));
  while (e.undo('redo'));
});
