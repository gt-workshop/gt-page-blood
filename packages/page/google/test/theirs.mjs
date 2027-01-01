// The original's GT Page with Google Docs and an editor for the document that is open. Nothing has a place in a window here,
// so this does for it what Page.tsx does with ProseMirror's view.
import { Original, originals, whole } from '../../../google/test/theirs.mjs';

const { autoLink, history, linked, react, schema, state } = originals;
const { useLayoutEffect, useRef, useState } = react;

/** As much of ProseMirror's view as the plugins of a linked document need. */
class View {
  #plugins = [];
  isDestroyed = false;
  constructor(content, live) {
    this.live = live;
    this.state = state.EditorState.create({
      doc: schema.nodeFromJSON(content),
      plugins: [
        linked.undoHistory,
        autoLink(),
        linked.incomingHighlights(),
        linked.commentHighlights(),
      ],
    });
    this.#start();
  }
  #start() {
    for (const plugin of this.#plugins) plugin.destroy?.();
    this.#plugins = this.state.plugins.flatMap(
      ({ spec }) => spec.view?.(this) ?? []
    );
  }
  destroy() {
    this.isDestroyed = true;
    for (const plugin of this.#plugins) plugin.destroy?.();
  }
  updateState(next) {
    const before = this.state;
    this.state = next;
    if (next.plugins !== before.plugins) this.#start();
    else for (const plugin of this.#plugins) plugin.update?.(this, before);
  }
  dispatch(tr) {
    const google = this.live.current;
    const isExternal = tr.getMeta(linked.externalChange);
    const isReadOnly = !google.editable || !!google.busy;
    if (tr.docChanged && isReadOnly && !isExternal) return;
    const { selection } = this.state;
    const next = this.state.apply(tr);
    this.updateState(next);
    if (!next.selection.eq(selection) || tr.docChanged)
      google.onCommentSelection(linked.commentSelection(next));
    if (!tr.docChanged || isExternal) return;
    google.setError('');
    google.session.edit(next.doc.toJSON());
  }
}

/** What is marked in the text, from the start on: from where to where, and the comment. */
export const inOrder = (marks) =>
  marks.sort(([a, , one], [b, , other]) => a - b || (one < other ? -1 : 1));
const marked = (set) =>
  inOrder(
    set
      .find()
      .map(({ from, to, type }) => [from, to, type.attrs['data-comment'] ?? ''])
  );

export class Theirs extends Original {
  constructor(drive) {
    super(drive);
    Object.assign(this.page, {
      local: this.#local.a,
      Editor: this.#Editor,
      // What the window shows says that too.
      onOpen() {},
      onCopy: (copy) => this.#open(copy),
    });
    this.shown.draw();
  }
  /** What the parts show, as one page. Ours draws what is in a menu once that opens. */
  get html() {
    const closed = [...this.root.querySelectorAll('.menu[inert]')];
    const inside = closed.map(({ childNodes }) => childNodes);
    for (const menu of closed) menu.childNodes = [];
    const html = this.root.childNodes.map((node) => node.html).join('');
    for (const menu of closed) menu.childNodes = inside.shift();
    return html;
  }
  /** Everything that can be pressed or written in, whether it is in reach or not. */
  get places() {
    const all = this.root.querySelectorAll('button, input, textarea');
    return all.filter((node) => !node.closest('.menu[inert]'));
  }
  /** The button of the menu in the bar. */
  get menu() {
    return this.root.querySelector('.dropdown > button');
  }
  /** The same one, as long as its menu is open or was the last to be. */
  opened;

  /** Shows another document of this computer, as `open` in Workspace.tsx does. */
  #open(document) {
    this.page.local = document;
    this.shown.draw();
  }
  leaveFor(id) {
    this.google.leave(() => this.#open(this.#local[id]));
  }
  /** The documents that are on this computer from the start. Nothing changes when somebody opens one that is open. */
  #local = { a: { id: 'a' }, b: { id: 'b' } };

  #Editor = ({ google }) => {
    const live = useRef(google);
    const [view, setView] = useState();
    useLayoutEffect(() => {
      live.current = google;
    });
    useLayoutEffect(() => {
      const own = new View(live.current.page.content, live);
      this.view = own;
      setView(own);
      live.current.onCommentSelection();
      return () => own.destroy();
    }, [google.page.id]);

    const { file, discards, quotes } = google;
    const source = file.merged ?? file.tab.content;
    const cleared = useRef(discards);
    useLayoutEffect(() => {
      if (!view || view.isDestroyed) return;
      if (cleared.current !== discards) {
        cleared.current = discards;
        view.updateState(linked.clearHistory(view.state));
      }
      const next = schema.nodeFromJSON(source);
      const { highlight } = live.current;
      const change = linked.externalUpdate(view.state, next, highlight);
      if (change) view.dispatch(change);
    }, [view, source, discards]);
    useLayoutEffect(() => {
      if (!view || view.isDestroyed) return;
      const before = linked.commentQuotes.getState(view.state);
      if (!quotes && !before.quotes.length) return;
      const tr = view.state.tr.setMeta(linked.commentQuotes, quotes ?? []);
      view.dispatch(tr);
    }, [view, quotes]);
    return null;
  };

  /** The document in the editor, what is selected and marked in it, and how much can be undone. */
  #written() {
    if (!this.google.page) {
      const { id, title = id, content } = this.page.local;
      return { open: title, ...(content && { copied: whole(content) }) };
    }
    const now = this.view.state;
    const [, , incoming, quoted] = now.plugins.map((own) => own.getState(now));
    return {
      written: now.doc.toJSON(),
      selection: [now.selection.anchor, now.selection.head],
      undone: [history.undoDepth(now), history.redoDepth(now)],
      incoming: marked(incoming),
      quoted: marked(quoted.marks),
    };
  }
  state() {
    return { ...super.state(), ...this.#written() };
  }
}
