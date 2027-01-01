// The original's page with its editor, as its own code puts it together.
import { redoDepth, undoDepth } from 'prosemirror-history';
import { Fragment } from 'prosemirror-model';
import { NodeSelection, TextSelection } from 'prosemirror-state';
import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import Page from 'app/editor/Page.tsx';
import { schema } from 'app/editor/schema.ts';
import { last } from './views.mjs';

const nothing = () => {};

export function show(content, address) {
  const root = document.body.appendChild(document.createElement('div'));
  root.className = 'real-page';
  createRoot(root).render(
    createElement(Page, {
      doc: { id: 'a', title: '', content, markdownUrl: address },
      writingWidth: 300,
      onWritingWidth: nothing,
      panel: false,
      onPanel: nothing,
      onChange: nothing,
      settings: {},
      onSettings: nothing,
      // The app only gives this to documents that come from an address.
      onOpenLink: address ? nothing : undefined,
    })
  );
}
export function now() {
  const { state } = last.view;
  return {
    document: state.doc.toJSON(),
    selection: state.selection.toJSON(),
    marks: state.storedMarks ? state.storedMarks.map((m) => m.toJSON()) : null,
    undo: [undoDepth(state), redoDepth(state)],
  };
}
/** Whether the cursor in the page isn't where the editor takes it to be. */
export function isLost() {
  const { view } = last;
  const { selection } = view.state;
  if (!view.hasFocus() || !(selection instanceof TextSelection)) return false;
  const { focusNode, focusOffset } = getSelection();
  return view.posAtDOM(focusNode, focusOffset) !== selection.head;
}
export function edit({ kind, from, to = from, content }) {
  const { state } = last.view;
  const { doc, tr } = state;
  const change = {
    delete: () => tr.delete(from, to),
    replace: () => tr.replaceWith(from, to, Fragment.fromJSON(schema, content)),
    tag: () =>
      tr.setNodeMarkup(from, schema.nodes[content.type], content.attrs),
    type: () => tr.insertText(content, from, to),
    node: () => tr.setSelection(NodeSelection.create(doc, from)),
    select: () => tr.setSelection(TextSelection.create(doc, from, to)),
  };
  let made;
  try {
    made = change[kind]();
  } catch (error) {
    // What the schema doesn't allow.
    if (error instanceof RangeError || error.name === 'ReplaceError')
      return false;
    throw error;
  }
  last.view.dispatch(
    /^(?:node|select)$/.test(kind) ? made : made.scrollIntoView()
  );
  return true;
}
