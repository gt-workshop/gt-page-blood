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
 * In a text that can have words from right to left, the original moves the cursor to see whether it is at the edge. Where
 * a line wraps, only Firefox has two places for it, one on each line. The original takes the way from one to the other
 * for the edge, and forgets on which line the cursor was. So in Firefox, it answers here as it does for other texts.
 */
function mendEdges(view) {
  const { endOfTextblock } = view;
  view.endOfTextblock = (way, state = view.state) => {
    const { parent, parentOffset } = state.selection.$head;
    if (way === 'up' || way === 'down' || !parent.isTextblock)
      return endOfTextblock.call(view, way, state);
    return parentOffset === (way === 'backward' ? 0 : parent.content.size);
  };
}
/**
 * When nothing in the document was selected, the original leaves it to the browser where the cursor goes with the focus.
 * Chrome then keeps it in front of whatever comes there next. So after a paste that the browser has made by itself, an
 * input method writes in front of what was pasted. Ours puts the cursor there itself, and so does the original here.
 */
function mendFocus(view) {
  const { focus } = view;
  view.focus = () => {
    const s = document.getSelection();
    const isFirst = !view.dom.contains(s.anchorNode);
    focus.call(view);
    if (isFirst && view.dom.contains(s.anchorNode))
      s.setBaseAndExtent(
        s.anchorNode,
        s.anchorOffset,
        s.focusNode,
        s.focusOffset
      );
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
    mendFocus(this.view);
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
