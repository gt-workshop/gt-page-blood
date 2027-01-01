// Changes from outside while somebody writes, against the original: the document, what is selected, what can be undone and
// what is marked as new have to be the same after each of them.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as linked from '../../../../../apps/page/src/editor/linked.ts';
import { build } from '../../../../../tools/bloodjs/test/build.mjs';
import { history, schema, state } from '../../../../doc/test/original.mjs';
import {
  Chance,
  randomDocument,
  randomMark,
  randomMarks,
  randomNode,
  randomPosition,
  randomRange,
  randomSlice,
  seed,
} from '../../../../doc/test/random.mjs';

const { EditorState, TextSelection } = state;
/** Our own files, so that the test doesn't have to build the whole page. */
const parts = ['update', 'typed'].map(
  (name) =>
    readFileSync(new URL(`../${name}.blood`, import.meta.url), 'utf8').split(
      'namespace page.editor.linked\n'
    )[1]
);
const source = String.raw`
/// Somebody who writes. Positions count the units of UTF-16 outside, as the original does.
pub struct Editor { pub p: doc.Pool, pub now: doc.State, pub marks: doc.decorations.DecorationSet }
pub fn open(content: json.Value) -> Editor fails { doc.Invalid } {
    let p = doc.Pool.new()
    let n = p.from_json(content)?
    let now = doc.State.new(p, n)
    Editor { p, now, marks: doc.decorations.DecorationSet.default() }
}
fn place(e: Editor, pos: u64) -> u64 { e.p.from_units(e.now.doc, pos) }
fn apply(mut e: Editor, mut tr: doc.Transaction, time: u64) {
    if tr.doc_changed() { let _ = std.mem.take(mut e.marks) }
    e.now.apply(mut e.p, mut tr, time)
}
pub fn select(mut e: Editor, anchor: u64, head: u64, time: u64) {
    let tr = e.now.tr()
    tr.set_selection(.Text { anchor: place(e, anchor), head: place(e, head) })
    apply(mut e, mut tr, time)
}
pub fn type_text(mut e: Editor, text: str, time: u64) fails { doc.ReplaceError } {
    let tr = e.now.tr()
    tr.insert_text(mut e.p, text)?
    apply(mut e, mut tr, time)
}
pub fn remove(mut e: Editor, from: u64, to: u64, time: u64) fails { doc.ReplaceError } {
    let tr = e.now.tr()
    let (start, end) = (place(e, from), place(e, to))
    tr.delete(mut e.p, start, end)?
    apply(mut e, mut tr, time)
}
/// Chooses the marks for the next text, which are those of this text.
pub fn choose(mut e: Editor, text: json.Value, time: u64) fails { doc.Invalid } {
    let n = e.p.from_json(text)?
    let tr = e.now.tr()
    tr.set_stored_marks(.Some(e.p.marks(n)))
    apply(mut e, mut tr, time)
}
pub fn go_back(mut e: Editor, is_forward: bool, time: u64) -> bool {
    let found = if is_forward { e.now.redo(mut e.p) } else { e.now.undo(mut e.p) }
    let .Some(tr) = move found else { return false }
    apply(mut e, mut tr, time)
    true
}
/// Takes over what somebody else has changed, and says whether there was anything.
pub fn take_over(mut e: Editor, next: json.Value, has_marks: bool, time: u64) -> bool fails { doc.Invalid } {
    let n = e.p.from_json(next)?
    let found = demo.linked.external_update(e.now, mut e.p, n, has_marks)
    let .Some(u) = move found else { return false }
    assert !u.tr.add_to_history
    apply(mut e, mut u.tr, time)
    e.marks = doc.decorations.DecorationSet.new(e.p, e.now.doc, move u.marks)
    true
}
/// What there is now: the document, what is selected, the marks for the next text, and what is marked as new.
pub fn told(mut e: Editor) -> str {
    let selected = json.list([json.number(e.p.to_units(e.now.doc, pos).to_f64()) for pos in [e.now.selection.anchor(), e.now.selection.head()]])
    let chosen = if e.now.stored_marks is .Some(marks) { e.p.to_json(e.p.text_node("x", marks)) } else { json.null() }
    let new = json.list([json.list([json.number(e.p.to_units(e.now.doc, pos).to_f64()) for pos in [d.from, d.to]]) for d in e.marks.all()])
    json.list([e.p.to_json(e.now.doc), selected, chosen, new]).write()
}
`;
const { fast, checked } = await build(
  source,
  ['chars', 'diff', 'doc', 'doc.decorations', 'json'],
  { more: { 'demo.linked': parts.join('\n') } }
);
const json = await build(
  'pub fn value(text: str) -> json.Value { match try json.parse(text) { .Ok(v) => v, .Err(_) => json.null() } }',
  ['json']
);

const text = (value) => JSON.stringify(value);
const count = { changes: 0, marked: 0, kept: 0, undone: 0, moved: 0 };

/** The same person in both editors. */
class Both {
  constructor(build, values, doc) {
    Object.assign(this, { build, values, now: 1000, log: [text(doc)] });
    this.recent = linked.incomingHighlights();
    this.state = EditorState.create({
      doc,
      plugins: [history.history(), this.recent],
    });
    this.ours = build.open(this.value(doc));
  }
  value(node) {
    return this.values.value(text(node));
  }
  apply(tr, name, ...given) {
    this.state = this.state.apply(tr.setTime(this.now));
    this.log.push(`${name} ${given.map(text).join(' ')}`);
  }
  select(anchor, head = anchor) {
    const { doc, tr } = this.state;
    const [a, b] = [anchor, head].map((pos) => doc.resolve(pos));
    const selection = TextSelection.between(a, b);
    if (!(selection instanceof TextSelection)) return;
    this.apply(
      tr.setSelection(selection),
      'select',
      selection.anchor,
      selection.head
    );
    this.build.select(this.ours, selection.anchor, selection.head, this.now);
  }
  type(typed) {
    this.apply(this.state.tr.insertText(typed), 'type', typed);
    this.build.typeText(this.ours, typed, this.now);
  }
  remove(from, to) {
    this.apply(this.state.tr.delete(from, to), 'remove', from, to);
    this.build.remove(this.ours, from, to, this.now);
  }
  choose(marks) {
    this.apply(this.state.tr.setStoredMarks(marks), 'choose', marks);
    this.build.choose(this.ours, this.value(schema.text('x', marks)), this.now);
  }
  /**
   * Undoes or redoes something, and says whether there was something. The original loses its way when a step can't be taken
   * back, and ours goes around it, so there is nothing to compare from then on.
   */
  goBack(name) {
    const { items, eventCount } =
      this.state.history$[name === 'undo' ? 'done' : 'undone'];
    let steps = 0;
    for (let i = items.length - 1; eventCount && i >= 0; i--) {
      const { step, selection } = items.get(i);
      if (!step) break;
      steps++;
      if (selection) break;
    }
    let made;
    try {
      history[name](this.state, (tr) => (made = tr));
    } catch {
      this.isLost = true;
      return false;
    }
    if ((made?.steps.length ?? 0) < steps) {
      this.isLost = true;
      return false;
    }
    const goes = this.build.goBack(this.ours, name === 'redo', this.now);
    assert.equal(goes, !!made, this.log.join('\n'));
    if (made) this.apply(made, name);
    return goes;
  }
  takeOver(next, isMarked) {
    this.log.push(`take over ${text(next)} ${isMarked}`);
    // As in the app, so that no block is the same object as another one. The original would take it for that one.
    const read = schema.nodeFromJSON(JSON.parse(text(next)));
    const tr = linked.externalUpdate(this.state, read, isMarked);
    const own = this.build.takeOver(
      this.ours,
      this.value(next),
      isMarked,
      this.now
    );
    assert.equal(own, !!tr, this.log.join('\n'));
    if (!tr) return;
    const before = this.state;
    this.state = this.state.apply(tr.setTime(this.now));
    count.changes += 1;
    if (this.state.selection.head !== before.selection.head) count.moved += 1;
    if (before.storedMarks && this.state.storedMarks) count.kept += 1;
  }
  compare() {
    const { doc, selection, storedMarks } = this.state;
    const marks = this.recent
      .getState(this.state)
      .find()
      .map((m) => [m.from, m.to]);
    count.marked += marks.length;
    const [ownDoc, ownSelection, ownMarks, ownNew] = JSON.parse(
      this.build.told(this.ours)
    );
    const { done, undone } = this.ours.now.history;
    const shown = this.log.join('\n');
    assert.deepEqual(ownDoc, JSON.parse(text(doc)), shown);
    assert.deepEqual(ownSelection, [selection.anchor, selection.head], shown);
    assert.deepEqual(
      ownMarks,
      storedMarks && JSON.parse(text(schema.text('x', storedMarks))),
      shown
    );
    assert.deepEqual(
      [done.events, undone.events],
      [history.undoDepth(this.state), history.redoDepth(this.state)],
      shown
    );
    const sorted = (list) =>
      list.toSorted((a, b) => a[0] - b[0] || a[1] - b[1]);
    assert.deepEqual(sorted(ownNew), sorted(marks), shown);
  }
}

/** Short texts in which the same letters come again and again, so that a change can be in more than one place. */
const LETTERS = ['a', 'a', 'b', ' ', 'ab', 'é', '🌲', 'the '];
const few = (c, most = 4) =>
  Array.from({ length: 1 + c.below(most) }, () => c.pick(LETTERS)).join('');
const paragraph = (c) =>
  schema.node(
    'paragraph',
    null,
    c.is(0.1) ? [] : [schema.text(few(c, 8), randomMarks(c))]
  );
const simple = (c) =>
  schema.node(
    'doc',
    null,
    Array.from({ length: 1 + c.below(4) }, () => paragraph(c))
  );

/** What others do in a document, one thing after another. */
const DEEDS = {
  insert: (c, tr) => tr.insertText(few(c), randomPosition(c, tr.doc)),
  replace: (c, tr) =>
    tr.insertText(c.is(0.3) ? '' : few(c), ...randomRange(c, tr.doc)),
  mark: (c, tr) => tr.addMark(...randomRange(c, tr.doc), randomMark(c)),
  unmark: (c, tr) => tr.removeMark(...randomRange(c, tr.doc)),
  style: (c, tr) =>
    tr.addMark(0, tr.doc.content.size, schema.mark('font_size', { pt: 11 })),
  add(c, tr) {
    const at = c.below(tr.doc.childCount + 1);
    const pos = Array.from(
      { length: at },
      (_, i) => tr.doc.child(i).nodeSize
    ).reduce((a, b) => a + b, 0);
    return tr.insert(
      pos,
      c.is(0.6)
        ? paragraph(c)
        : randomNode(c, c.pick(['heading', 'bullet_list', 'google_table']), 1)
    );
  },
  slice: (c, tr) =>
    tr.replace(
      ...randomRange(c, tr.doc),
      randomSlice(c, c.is(0.5) ? tr.doc : randomDocument(c))
    ),
};
/** A document that Google Docs could have, which knows no components. */
function some(c) {
  for (;;) {
    const doc = c.is(0.7) ? simple(c) : randomDocument(c);
    if (!hasComponent(doc)) return doc;
  }
}
const hasComponent = (doc) => text(doc).includes('"mdx_span"');
function changed(c, doc) {
  if (c.is(0.03)) return some(c);
  const made = EditorState.create({ doc }).tr;
  for (let n = 1 + c.below(4); n > 0; n--) {
    try {
      DEEDS[c.is(0.5) ? 'insert' : c.pick(Object.keys(DEEDS))](c, made);
    } catch {
      // That doesn't fit there.
    }
  }
  try {
    made.doc.check();
    return hasComponent(made.doc) ? doc : made.doc;
  } catch {
    return doc;
  }
}

/** What the person does between two changes of others. */
function write(c, both) {
  const { doc, selection } = both.state;
  if (c.is(0.3)) both.now += c.pick([100, 400, 600, 3000]);
  if (c.is(0.2))
    both.select(
      randomPosition(c, doc),
      c.is(0.5) ? randomPosition(c, doc) : undefined
    );
  else if (c.is(0.15)) both.choose(randomMarks(c));
  else if (c.is(0.1)) both.goBack(c.is(0.7) ? 'undo' : 'redo');
  else if (c.is(0.15) && selection.$cursor?.parentOffset) {
    const { pos } = selection.$cursor;
    both.remove(randomPosition(c, doc, pos - 1, pos - 1), pos);
  } else if (
    selection.$from.parent.isTextblock &&
    selection.$to.parent === selection.$from.parent
  )
    both.type(few(c, 2));
}

test('what others change is taken over as by the original', () => {
  const often = 1500 * Number(process.env.TIMES ?? 1);
  for (let i = 0; i < often; i++) {
    const own = (seed + i * 7919) >>> 0;
    for (const [build, values] of i < often / 10
      ? [
          [fast, json.fast],
          [checked, json.checked],
        ]
      : [[fast, json.fast]]) {
      const c = new Chance(own);
      const both = new Both(build, values, some(c));
      try {
        for (let step = 0; step < 12 && !both.isLost; step++) {
          // While marks are chosen for the next text, others change something more often. They keep the marks only now and then.
          if (c.is(both.state.storedMarks ? 0.2 : 0.6)) write(c, both);
          else both.takeOver(changed(c, both.state.doc), c.is(0.8));
          if (!both.isLost) both.compare();
        }
        while (!both.isLost && both.goBack('undo')) {
          count.undone += 1;
          both.compare();
        }
        while (!both.isLost && both.goBack('redo')) both.compare();
      } catch (error) {
        throw new Error(
          `Run it again with SEED=${own}, in the ${build === fast ? 'fast' : 'checked'} build\n${error.message}\n${both.log.join('\n')}`,
          { cause: error }
        );
      }
    }
  }
});
test('the random changes come in every way', () =>
  assert.ok(
    count.changes > 1500 &&
      count.marked > 1500 &&
      count.kept > 10 &&
      count.undone > 500 &&
      count.moved > 500,
    text(count)
  ));
