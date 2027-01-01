// The original's library for views, which remembers the view that its page makes.
import { EditorView as Original } from 'prosemirror-view';

export * from 'prosemirror-view';
export const last = {};
export class EditorView extends Original {
  constructor(...given) {
    super(...given);
    last.view = this;
  }
  /**
   * The library doesn't tell the elements of a component about a node that only is another one with the same content,
   * such as one that a deletion ended in. The original's controls there do nothing from then on, until the component
   * changes, and go over to an equal one that comes in front of it. Ours go on and stay, so the test tells the original
   * about such nodes.
   */
  updateState(state) {
    super.updateState(state);
    const look = (one) => {
      // They know whether it is the one that they have.
      const now = one.spec?.update && state.doc.nodeAt(one.posBefore);
      if (now) one.spec.update(now);
      if (now?.eq(one.node)) one.node = now;
      one.children.forEach(look);
    };
    look(this.docView);
  }
}
