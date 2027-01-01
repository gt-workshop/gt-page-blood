// A document in the original's editor and in ours, and what has to be the same about them.
import assert from 'node:assert/strict';
import { randomPosition } from '../../../doc/test/random.mjs';
import { history, loadEditor, schema, state } from './original.mjs';
import { ours } from './ours.mjs';

const json = (value) => JSON.parse(JSON.stringify(value));
const { AllSelection, EditorState, NodeSelection, Selection, TextSelection } =
  state;

/** How large the text at a position is without a size of its own, in pixels, and nothing for some. */
const pixels = (pos) => [16, 24, undefined, 18.7][pos % 4];
globalThis.Element ??= class {};
globalThis.getComputedStyle = ({ pixels }) => ({ fontSize: `${pixels}px` });
export const usual = (pos) => {
  const size = pixels(pos);
  return size && Math.round(Number(((size * 72) / 96).toFixed(2)));
};

/** The markup with a line for each element and its attributes in the same order. */
const plain = (html) =>
  html
    .replace(/<\/(path|line|rect|circle)>/g, '')
    .replace(/<(\w+)((?: [\w:-]+="[^"]*")*) ?\/?>/g, (_, tag, given) => {
      const all = (given.match(/ [\w:-]+="[^"]*"/g) ?? [])
        // The value of the list is compared by itself.
        .filter((one) => one !== ' selected=""')
        .map((one) => one.replace(/^ [^=]*/, (name) => name.toLowerCase()));
      return `\n<${tag}${all.sort().join('')}>`;
    });

export const PLATFORMS = { Mac: 'MacIntel', Windows: 'Win32' };
const originals = {};
for (const [name, says] of Object.entries(PLATFORMS))
  originals[name] = await loadEditor(says);

/** The document in both editors. */
export class Both {
  constructor(document, platform) {
    this.platform = platform;
    this.original = originals[platform];
    this.state = EditorState.create({
      doc: document,
      plugins: [history.history()],
    });
    this.ours = ours.open(json(document), platform, usual);
    this.now = 1000;
    this.focused = false;
    const both = this;
    this.view = {
      get state() {
        return both.state;
      },
      dispatch: (tr) =>
        void (this.state = this.state.apply(tr.setTime(this.now))),
      focus: () => void (this.focused = true),
      nodeDOM: (pos) =>
        pixels(pos) && Object.assign(new Element(), { pixels: pixels(pos) }),
      endOfTextblock: (side) =>
        this.isAtEdge(side === 'backward' ? 'Before' : 'After'),
    };
  }
  isAtEdge(side) {
    const { $from } = this.state.selection;
    return side === 'Before'
      ? !$from.parentOffset
      : $from.parentOffset === $from.parent.content.size;
  }
  wait(ms) {
    this.now += ms;
    this.ours.now = this.now;
  }
  /** The elements of the original's toolbar that someone can use, by name. */
  controls() {
    const found = new Map();
    const look = (node) => {
      if (Array.isArray(node)) node.forEach(look);
      else if (node?.props) {
        const { 'aria-label': label, children } = node.props;
        if (label && (node.type === 'button' || node.props.options))
          found.set(label, node.props);
        look(children);
      }
    };
    look(this.toolbar());
    return found;
  }
  toolbar() {
    return this.original.ToolbarControls({
      editor: { view: this.view, openLink() {}, onMdx() {}, chooseImage() {} },
    });
  }
  select(selection) {
    this.view.dispatch(this.state.tr.setSelection(selection));
    const kind =
      selection instanceof AllSelection
        ? 'all'
        : selection instanceof NodeSelection
          ? 'node'
          : 'text';
    ours.select(this.ours, kind, selection.anchor, selection.head, usual);
  }
  compare(shown) {
    const { document, selection, marked } = ours.now(this.ours);
    assert.deepEqual(document, json(this.state.doc), shown);
    const expected = this.state.selection.toJSON();
    if (expected.type === 'all') assert.equal(selection.$, 'All', shown);
    else if (expected.type === 'node')
      assert.deepEqual(
        [selection.$, selection.from],
        ['Node', expected.anchor],
        shown
      );
    else
      assert.deepEqual(
        selection,
        { $: 'Text', anchor: expected.anchor, head: expected.head },
        shown
      );
    const marks = this.state.storedMarks;
    assert.deepEqual(
      marked,
      marks ? json(schema.text('x', marks)) : undefined,
      shown
    );
    const { done, undone } = this.ours.editor.open.now.history;
    assert.deepEqual(
      [done.events, undone.events],
      [history.undoDepth(this.state), history.redoDepth(this.state)],
      shown
    );
    assert.equal(
      plain(ours.html(this.ours)),
      plain(this.original.renderToStaticMarkup(this.toolbar())),
      shown
    );
    const style = this.controls().get('Text style').value;
    assert.equal(this.ours.editor.tools.style, String(style), shown);
  }
}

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
