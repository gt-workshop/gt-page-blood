// The original's view, with a program around it that does what GT Page does.
import { baseKeymap, chainCommands, toggleMark } from 'prosemirror-commands';
import { history, redo, undo } from 'prosemirror-history';
import { keymap } from 'prosemirror-keymap';
import {
  liftListItem,
  sinkListItem,
  splitListItem,
} from 'prosemirror-schema-list';
import { EditorState, Plugin, PluginKey } from 'prosemirror-state';
import { DecorationSet, EditorView } from 'prosemirror-view';
import { schema } from 'app/editor/schema.ts';
import { original } from '../../../decorations/test/looks.mjs';

const keys = keymap({
  'Mod-z': undo,
  'Mod-Shift-z': redo,
  'Mod-y': redo,
  'Mod-b': toggleMark(schema.marks.strong),
  'Mod-i': toggleMark(schema.marks.em),
  Enter: chainCommands(splitListItem(schema.nodes.list_item), baseKeymap.Enter),
  Tab: sinkListItem(schema.nodes.list_item),
  'Shift-Tab': liftListItem(schema.nodes.list_item),
});
/** The decorations of one feature, which others can be put in the place of. */
function feature(index, marks) {
  const key = new PluginKey('marks');
  const make = (doc, list = []) =>
    DecorationSet.create(
      doc,
      list.map(({ look, from, to, number }) => original(look, from, to, number))
    );
  return new Plugin({
    key,
    state: {
      init: (_, state) => make(state.doc, marks[index]),
      apply(tr, set) {
        const lists = tr.getMeta('marks');
        return lists ? make(tr.doc, lists[index]) : set.map(tr.mapping, tr.doc);
      },
    },
    props: { decorations: (state) => key.getState(state) },
  });
}
/** What the original asks a program, which `program` in a test answers. */
const props = (program) => ({
  transformCopied: (slice) => program.copied(slice),
  handlePaste(_, { clipboardData }, slice, isPlain) {
    const formats = [...(clipboardData?.types ?? [])].map((name) => [
      name,
      clipboardData.getData(name),
    ]);
    return program.paste(slice, isPlain, formats);
  },
  handleDOMEvents: Object.fromEntries(
    [
      'copy',
      'cut',
      'dragstart',
      'beforeinput',
      'mousedown',
      'click',
      'pointerdown',
    ].map((name) => [name, (_, event) => program.event(event)])
  ),
});
/**
 * Where a line wraps, only Firefox has two places for the cursor, one on each line, and goes from one to the other first.
 * The original takes that for the edge of a text that can have words from right to left, and forgets on which line the
 * cursor was. In Firefox, it answers here as it does for other texts.
 */
function mendEdges(view) {
  const { endOfTextblock } = view;
  view.endOfTextblock = (way, state = view.state) => {
    const { parent, parentOffset } = state.selection.$head;
    const isAcross = way === 'up' || way === 'down';
    if (isAcross || !parent.isTextblock || !document.getSelection().focusNode)
      return endOfTextblock.call(view, way, state);
    return parentOffset === (way === 'backward' ? 0 : parent.content.size);
  };
}
export const BROKEN = 'broken';
/** How many features have decorations. */
export const FEATURES = 3;

export class Theirs {
  constructor(root, doc, { editable = true, marks = [], program } = {}) {
    this.editable = editable;
    const features = Array.from({ length: FEATURES }, (_, i) =>
      feature(i, marks)
    );
    this.view = new EditorView(root, {
      state: EditorState.create({
        doc,
        plugins: [keys, keymap(baseKeymap), history(), ...features],
      }),
      editable: () => this.editable,
      attributes: { 'aria-label': 'Document', spellcheck: 'true' },
      ...(program && props(program)),
    });
    if (navigator.userAgent.includes('Firefox')) mendEdges(this.view);
  }
  get dom() {
    return this.view.dom;
  }
  get state() {
    const { doc, selection, storedMarks } = this.view.state;
    return { doc, selection: selection.toJSON(), storedMarks };
  }
  /** Makes an edit of this state, and puts other decorations over the document. */
  make(tr, marks) {
    this.view.dispatch(tr.setMeta('marks', marks));
  }
  mark(marks) {
    this.make(this.view.state.tr, marks);
  }
  setEditable(on) {
    this.editable = on;
    this.view.setProps({});
  }
  spotAt(pos, side) {
    const { node, offset } = this.view.domAtPos(pos, side);
    return [node, offset];
  }
  /** The position, or `BROKEN` beside an image that the original has put at the end of a mark: it breaks there. */
  posAt(node, offset, side) {
    try {
      return this.view.posAtDOM(node, offset, side);
    } catch (error) {
      if (error instanceof RangeError) return undefined;
      if (error instanceof TypeError) return BROKEN;
      throw error;
    }
  }
  nodeAt(pos) {
    return this.view.nodeDOM(pos) ?? undefined;
  }
  coordsAt(pos, side) {
    const { left, top, right, bottom } = this.view.coordsAtPos(pos, side);
    return { left, top, right, bottom };
  }
  topsAt(positions) {
    return positions.map((pos) => this.coordsAt(pos, 1).top);
  }
  hitAt(x, y) {
    return this.view.posAtCoords({ left: x, top: y });
  }
  isAtEdge(way) {
    return this.view.endOfTextblock(way.toLowerCase());
  }
  focus() {
    this.view.focus();
  }
  destroy() {
    this.view.destroy();
  }
}
