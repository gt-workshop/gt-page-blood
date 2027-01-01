// The original's view in a page, which somebody edits with real keys. Before each of them it says what there is, and
// where all of it is.
import { Fragment } from 'prosemirror-model';
import { AllSelection, NodeSelection, Selection, TextSelection } from 'prosemirror-state';
import { googleImageView, schema } from 'app/editor/schema.ts';
import { Chance, randomDocument, randomPosition } from '../../../test/random.mjs';
import { randomNodePosition } from '../../../decorations/test/edits.mjs';
import { Theirs } from '../../../web/test/page/theirs.mjs';
import { texts } from './lines.mjs';

let view;
/** The time stands still until a test moves it. */
let time = 1_800_000_000_000;
Date.now = () => time;
delete globalThis.Temporal;

/** A component as the app draws it, without what its controls do. */
const component = (node) => {
  const tag = node.isInline ? 'span' : 'div';
  const dom = document.createElement(tag);
  const bar = document.createElement(tag);
  const content = document.createElement(tag);
  dom.className = node.isInline ? 'jsx-inline' : 'jsx-block';
  bar.className = 'jsx-controls';
  bar.contentEditable = 'false';
  bar.textContent = node.attrs.name || 'Fragment';
  content.className = 'jsx-body';
  dom.append(bar, content);
  const ignoreMutation = (m) => m.type !== 'selection' && (m.target === dom || bar.contains(m.target));
  return { dom, contentDOM: content, ignoreMutation };
};

const WORDS = ['a', 'long', 'line', 'of', 'words', 'don’t', '漢字', 'x.y', '(12)', '3,5', '—', 'incomprehensibilities', '👩‍💻'];
/** The same document with longer texts, so that lines break. */
function longer(c, node) {
  if (node.isText) {
    if (c.is(0.5)) return node;
    const words = Array.from({ length: 1 + c.below(25) }, () => c.pick(c.is(0.6) ? WORDS.slice(0, 5) : WORDS));
    return schema.text(words.join(' ') + c.pick(['', ' ', '  ']), node.marks);
  }
  const inside = [];
  node.forEach((child) => inside.push(longer(c, child)));
  return node.copy(Fragment.from(inside));
}

/** Shows a random document, and waits for its pictures. */
export async function start(seed) {
  const c = new Chance(seed);
  const doc = longer(c, randomDocument(c));
  const said = open(doc, 120 + c.below(500));
  await Promise.allSettled([...document.images].map((image) => image.decode()));
  return said;
}
function open(doc, width) {
  const root = document.body.appendChild(document.createElement('div'));
  root.style.width = `${width}px`;
  view = new Theirs(root, doc);
  view.view.setProps({ nodeViews: { mdx_component: component, mdx_span: component, google_image: googleImageView } });
  view.focus();
  return String(doc);
}
/** Shows a certain document with something selected. */
export function show(json, selection) {
  const said = open(schema.nodeFromJSON(json), 500);
  const { state } = view.view;
  view.view.dispatch(state.tr.setSelection(Selection.fromJSON(state.doc, selection)));
  return said;
}

/** The position that the view reads for a place in the page. */
export const posAt = (node, offset) => view.view.posAtDOM(node, offset, 1);

/** The position, or the start of the character that it is inside of: no program puts the cursor there. */
function betweenCharacters(doc, pos) {
  const at = doc.resolve(pos);
  if (!at.textOffset) return pos;
  const around = new Intl.Segmenter('en', { granularity: 'grapheme' }).segment(at.parent.child(at.index()).text);
  return pos - at.textOffset + (around.containing(at.textOffset)?.index ?? at.textOffset);
}

/** Selects something, as a program does. */
export function select(seed) {
  const c = new Chance(seed);
  const { view: editor } = view;
  const { doc, tr } = editor.state;
  const some = () => doc.resolve(betweenCharacters(doc, randomPosition(c, doc)));
  const node = c.is(0.2) ? randomNodePosition(c, doc) : undefined;
  const from = some();
  const found =
    node !== undefined && NodeSelection.isSelectable(doc.nodeAt(node))
      ? NodeSelection.create(doc, node)
      : c.is(0.05)
        ? new AllSelection(doc)
        : TextSelection.between(from, c.is(0.6) ? from : some());
  editor.dispatch(tr.setSelection(found));
  return found.toJSON();
}

/** Gives the browser time to tell of what it did, and the view to answer. */
const settle = () => new Promise((done) => setTimeout(() => requestAnimationFrame(() => setTimeout(done, 20)), 0));

/** How far a page is, as Chrome counts it. */
function pageStep() {
  const height = Math.min(Math.round(view.dom.clientHeight), innerHeight);
  return Math.max(Math.trunc(height * 0.875), height - 40, 1);
}

/** What there is now. */
export async function look() {
  await settle();
  time += 1000;
  const { doc, selection, storedMarks } = view.state;
  return {
    doc: doc.toJSON(),
    selection,
    marks: storedMarks?.map((mark) => mark.toJSON()) ?? null,
    step: pageStep(),
    atTop: scrollY < 1,
    atBottom: scrollY + innerHeight > document.documentElement.scrollHeight - 1,
    ...texts(view.view),
  };
}
