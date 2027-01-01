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
   * changes. Ours go on, so the test tells the original about such nodes.
   */
  updateState(state) {
    super.updateState(state);
    const look = (one) => {
      const now = one.spec?.update && state.doc.nodeAt(one.posBefore);
      if (now && now !== one.node) one.spec.update(now);
      one.children.forEach(look);
    };
    look(this.docView);
  }
}
