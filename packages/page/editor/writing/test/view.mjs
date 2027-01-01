// Stands in the original for ProseMirror's view of a document, where there is no page to see it in. It holds the document,
// tells the plugins about every change, and hears of the marks that somebody clicks on.
export * from 'prosemirror-view';

/** Takes everything and says nothing. */
const nothing = new Proxy(() => {}, {
  get: (_, name) => (name === Symbol.toPrimitive ? () => 0 : nothing),
  set: () => true,
  apply: () => nothing,
});

export class EditorView {
  dom = nothing;
  isDestroyed = false;
  #props;
  #plugins;
  constructor(_, props) {
    this.#props = props;
    this.state = props.state;
    // The page keeps its view to itself. The plugins begin with it, and one of them starts a worker.
    EditorView.last = this;
    this.#plugins = this.state.plugins.flatMap(({ spec }) =>
      spec.view ? [spec.view(this)] : []
    );
  }
  get editable() {
    return this.#props.editable();
  }
  dispatch = (tr) => this.#props.dispatchTransaction.call(this, tr);
  updateState(next) {
    const before = this.state;
    this.state = next;
    for (const plugin of this.#plugins) plugin.update?.(this, before);
  }
  setProps(props) {
    Object.assign(this.#props, props);
  }
  /** Somebody clicks on the mark that begins here and has this number, or beside all marks. */
  click(pos, number) {
    const mark = { pos, dataset: { issue: String(number) } };
    const closest = (like) =>
      like === '[data-issue]' && pos !== undefined ? mark : null;
    this.#props.handleDOMEvents.click(this, { target: { closest } });
  }
  posAtDOM = ({ pos }) => pos;
  domAtPos = () => ({ node: { parentElement: null }, offset: 0 });
  nodeDOM = () => null;
  coordsAtPos = () => ({ left: 0, right: 0, top: 0, bottom: 0 });
  focus() {}
  hasFocus = () => true;
  destroy() {
    this.isDestroyed = true;
    for (const plugin of this.#plugins) plugin.destroy?.();
  }
}
