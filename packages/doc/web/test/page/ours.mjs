// Our view, with the trial program around it. It is asked like the original's in `theirs.mjs`.
import * as trial from 'ours';
import {
  ourMarks,
  ourNode,
  ourSelection,
  ourSlice,
  selectionJson,
  theirSlice,
} from './nodes.mjs';

/** What the view asks the program. `program` has what a test does, with the nodes of the original. */
const hooks = (program, far) => ({
  event: (event) => program?.event(event) ?? false,
  paste: ({ slice, formats, isPlain }) =>
    program?.paste(
      theirSlice(slice),
      isPlain,
      formats.map(({ name, text }) => [name, text])
    ) ?? false,
  copied(slice) {
    const theirs = theirSlice(slice);
    const now = program ? program.copied(theirs) : theirs;
    // What stays as it is keeps its nodes, as in the original.
    return now === theirs ? slice : ourSlice(now);
  },
  draws: [],
  draw() {
    throw new Error('Nothing is drawn here');
  },
  far: far && { load: trial.follow, moved() {}, ...far },
});

export class Ours {
  constructor(root, doc, { editable = true, marks = [], program, far } = {}) {
    this.trial = trial.start(
      root,
      ourNode(doc),
      editable,
      marks,
      hooks(program, far)
    );
    this.dom = root.lastChild;
  }
  get state() {
    const marks = trial.Trial_storedMarks(this.trial);
    return {
      doc: JSON.parse(trial.writeNode(trial.Trial_doc(this.trial))),
      selection: selectionJson(trial.Trial_selection(this.trial)),
      storedMarks: marks ? JSON.parse(trial.writeMarks(marks)) : null,
    };
  }
  /** Shows what comes out of an edit, with other decorations. */
  make({ doc, selection, storedMarks, scrolledIntoView }, marks) {
    const own = storedMarks ? ourMarks(storedMarks) : undefined;
    if (scrolledIntoView) trial.Trial_scroll(this.trial);
    trial.Trial_set(
      this.trial,
      ourNode(doc),
      ourSelection(selection),
      own,
      marks
    );
  }
  mark(marks) {
    trial.Trial_setMarks(this.trial, marks);
    trial.Trial_show(this.trial);
  }
  setEditable(on) {
    trial.Trial_setEditable(this.trial, on);
    trial.Trial_show(this.trial);
  }
  /** Whether what comes from elsewhere can be read, or has to wait for that. */
  setReads(on) {
    trial.Trial_setReads(this.trial, on);
  }
  spotAt(pos, side) {
    const { node, offset } = trial.Trial_spotAt(this.trial, pos, side);
    return [node, offset];
  }
  posAt(node, offset, side) {
    return trial.Trial_posAt(this.trial, node, offset, side);
  }
  nodeAt(pos) {
    return trial.Trial_nodeAt(this.trial, pos);
  }
  coordsAt(pos, side) {
    const { left, top, right, bottom } = trial.Trial_coordsAt(
      this.trial,
      pos,
      side
    );
    return { left, top, right, bottom };
  }
  /** How high all of these positions are, which takes only one walk through the document. */
  topsAt(positions) {
    return trial.Trial_topsAt(this.trial, positions);
  }
  hitAt(x, y) {
    const hit = trial.Trial_posAtPoint(this.trial, x, y);
    return hit
      ? { pos: hit.pos, inside: hit.inside ?? -1, affinity: hit.side }
      : null;
  }
  /** Whether the cursor would leave its textblock. The way is `Up`, `Down`, `Backward` or `Forward`. */
  isAtEdge(way) {
    return trial.Trial_isAtEdge(this.trial, way);
  }
  /** Whether blocks that nobody sees still have the decorations of before. */
  isBehind() {
    return trial.Trial_isBehind(this.trial);
  }
  focus() {
    trial.Trial_focus(this.trial);
  }
  destroy() {
    trial.Trial_destroy(this.trial);
  }
}
