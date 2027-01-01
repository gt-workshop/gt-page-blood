// GT Page built from Blood, as a browser runs it. It is asked like the original's page in `theirs.mjs`.
import { main } from 'program';

main();
const { ours } = globalThis;
let running;

/** Shows a document, which may come from an address. */
export async function show(content, address) {
  running = ours.start(document.body);
  while (!ours.ready(running)) await new Promise((done) => setTimeout(done));
  ours.open(running, { document: JSON.stringify(content), address });
}
/** What the document says, what is selected, and how much can be undone and done again. */
export function now() {
  const { document, selection, marked, history } = ours.now(running);
  return {
    document: JSON.parse(document),
    selection: selected(selection),
    // A text without any marks doesn't mention them.
    marks: marked ? (JSON.parse(marked).marks ?? []) : null,
    undo: [history.done.events, history.undone.events],
  };
}
/** A selection as the original writes it. */
function selected({ $, anchor, head, from }) {
  if ($ === 'Text') return { type: 'text', anchor, head };
  return $ === 'Node' ? { type: 'node', anchor: from } : { type: 'all' };
}
/** Only the original may lose its cursor. */
export const isLost = () => false;
/** Makes an edit that nobody makes with the mouse or the keys. */
export function edit({ kind, from, to = from, content = null }) {
  const text = typeof content === 'string' ? content : JSON.stringify(content);
  return ours.edit(running, { kind, from, to, content: text });
}
