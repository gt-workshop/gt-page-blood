// Our view, with the trial program around it. It is asked like the original's in `theirs.mjs`.
import * as trial from 'ours';
import { ourMarks, ourNode, ourSelection, selectionJson } from './nodes.mjs';

const NO_HOOKS = {
  event: () => false,
  paste: () => false,
  copied: (slice) => slice,
  draws: [],
  draw() {
    throw new Error('Nothing is drawn here');
  },
};

export class Ours {
  constructor(root, doc, { editable = true, marks = [], hooks } = {}) {
    this.trial = trial.start(root, ourNode(doc), editable, marks, { ...NO_HOOKS, ...hooks });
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
    trial.Trial_set(this.trial, ourNode(doc), ourSelection(selection), own, marks);
  }
  setEditable(on) {
    trial.Trial_setEditable(this.trial, on);
    trial.Trial_show(this.trial);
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
    const { left, top, right, bottom } = trial.Trial_coordsAt(this.trial, pos, side);
    return { left, top, right, bottom };
  }
  hitAt(x, y) {
    const hit = trial.Trial_posAtPoint(this.trial, x, y);
    return hit ? { pos: hit.pos, inside: hit.inside ?? -1, affinity: hit.side } : null;
  }
  /** Whether the cursor would leave its textblock. The way is `Up`, `Down`, `Backward` or `Forward`. */
  isAtEdge(way) {
    return trial.Trial_isAtEdge(this.trial, way);
  }
  focus() {
    trial.Trial_focus(this.trial);
  }
  destroy() {
    trial.Trial_destroy(this.trial);
  }
}
