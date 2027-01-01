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
  make({ doc, selection, storedMarks }, marks) {
    const own = storedMarks ? ourMarks(storedMarks) : undefined;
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
  destroy() {
    trial.Trial_destroy(this.trial);
  }
}
