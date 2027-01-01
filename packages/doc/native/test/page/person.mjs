// The original's view in a page, which somebody edits with real keys. Before each of them it says what there is, and
// where all of it is.
import { Fragment } from 'prosemirror-model';
import {
  AllSelection,
  NodeSelection,
  Selection,
  TextSelection,
} from 'prosemirror-state';
import { googleImageView, schema } from 'app/editor/schema.ts';
import {
  Chance,
  randomDocument,
  randomPosition,
} from '../../../test/random.mjs';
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
  const ignoreMutation = (m) =>
    m.type !== 'selection' && (m.target === dom || bar.contains(m.target));
  return { dom, contentDOM: content, ignoreMutation };
};

const WORDS = [
  'a',
  'long',
  'line',
  'of',
  'words',
  'don’t',
  '漢字',
  'x.y',
  '(12)',
  '3,5',
  '—',
  'incomprehensibilities',
  '👩‍💻',
];
/** Chrome does odd things beside these that nobody needs, so they are only there if RARE asks for them. */
const isRare = (node) =>
  node.type.name === 'google_object' ||
  (/^mdx_(span|component)$/.test(node.type.name) && !node.content.size);
/** The same document with longer texts, so that lines break. */
function longer(c, node, hasRare) {
  if (node.isText) {
    if (c.is(0.5)) return node;
    const words = Array.from({ length: 1 + c.below(25) }, () =>
      c.pick(c.is(0.6) ? WORDS.slice(0, 5) : WORDS)
    );
    return schema.text(words.join(' ') + c.pick(['', ' ', '  ']), node.marks);
  }
  const inside = [];
  node.forEach((child) => {
    if (hasRare || !isRare(child)) inside.push(longer(c, child, hasRare));
  });
  const content = Fragment.from(inside);
  return node.type.validContent(content) ? node.copy(content) : node;
}

/** Shows a random document, and waits for its pictures. */
export async function start(seed, hasRare) {
  const c = new Chance(seed);
  const doc = longer(c, randomDocument(c), hasRare);
  const said = open(doc, 120 + c.below(500));
  await Promise.allSettled([...document.images].map((image) => image.decode()));
  return said;
}
function open(doc, width) {
  const root = document.body.appendChild(document.createElement('div'));
  root.style.width = `${width}px`;
  view = new Theirs(root, doc);
  view.view.setProps({
    nodeViews: {
      mdx_component: component,
      mdx_span: component,
      google_image: googleImageView,
    },
  });
  view.focus();
  return String(doc);
}
/** Shows a certain document with something selected. */
export function show(json, selection) {
  const said = open(schema.nodeFromJSON(json), 500);
  const { state } = view.view;
  view.view.dispatch(
    state.tr.setSelection(Selection.fromJSON(state.doc, selection))
  );
  return said;
}

/** The position that the view reads for a place in the page. */
export const posAt = (node, offset) => view.view.posAtDOM(node, offset, 1);

/** The position, or the start of the character that it is inside of: no program puts the cursor there. */
function betweenCharacters(doc, pos) {
  const at = doc.resolve(pos);
  if (!at.textOffset) return pos;
  const around = new Intl.Segmenter('en', { granularity: 'grapheme' }).segment(
    at.parent.child(at.index()).text
  );
  return (
    pos -
    at.textOffset +
    (around.containing(at.textOffset)?.index ?? at.textOffset)
  );
}

/** Selects something, as a program does. */
export function select(seed) {
  const c = new Chance(seed);
  const { view: editor } = view;
  const { doc, tr } = editor.state;
  const some = () =>
    doc.resolve(betweenCharacters(doc, randomPosition(c, doc)));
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
const settle = () =>
  new Promise((done) =>
    setTimeout(() => requestAnimationFrame(() => setTimeout(done, 20)), 0)
  );

/** How far a page is, as Chrome counts it. */
function pageStep() {
  const height = Math.min(Math.round(view.dom.clientHeight), innerHeight);
  return Math.max(Math.trunc(height * 0.875), height - 40, 1);
}

/** Whether a point is on something that is selected, as the view asks. */
function isSelected(x, y) {
  const page = getSelection();
  if (view.view.state.selection.empty) return false;
  if (!page.rangeCount) return true;
  return [...page.getRangeAt(0).getClientRects()].some(
    (r) => r.left <= x && r.right >= x && r.top <= y && r.bottom >= y
  );
}
/** What the view finds at a point of the window. */
const pointAt = ([x, y]) => ({
  x,
  y,
  hit: view.view.posAtCoords({ left: x, top: y }),
  selected: isSelected(x, y),
  over: isInside(x, y),
});

export const isInside = (x, y) =>
  view.dom.contains(document.elementFromPoint(x, y));
/** Whether the view has handled the last press by itself, so that Chrome does nothing with it. */
let lastPress;
addEventListener('mousedown', (event) => (lastPress = event));
export const isOurs = () => lastPress.defaultPrevented;

/**
 * A point that somebody could click at: on a line or beside it, on a block, or anywhere, though only in the document if it
 * `mustBeInside`. Mouse events only have whole pixels.
 */
export function somewhere(seed, mustBeInside) {
  const c = new Chance(seed);
  const at = (r) => [
    r.left + c.next() * (r.right - r.left),
    r.top + c.next() * (r.bottom - r.top),
  ];
  const { texts: found, boxes } = texts(view.view);
  const lines = found.flatMap((text) =>
    text.lines.flatMap((line) => line.runs.map((run) => ({ text, run })))
  );
  const isSeen = ([x, y]) =>
    x >= 0 &&
    x < innerWidth &&
    y >= 0 &&
    y < innerHeight &&
    (!mustBeInside || isInside(x, y));
  for (let i = 0; i < 20; i++) {
    const kind = c.next();
    let point = [c.next() * innerWidth, c.next() * innerHeight];
    if (kind < 0.55 && lines.length) point = at(c.pick(lines).run);
    else if (kind < 0.7 && lines.length) {
      const { text, run } = c.pick(lines);
      point = [
        c.is(0.7) ? run.right + c.next() * 60 : text.left - c.next() * 40,
        at(run)[1],
      ];
    } else if (kind < 0.9) point = at(c.pick(boxes));
    point = point.map(Math.floor);
    if (isSeen(point)) return point;
  }
  return [20, 20];
}

/** What there is now, and what is at some points. */
export async function look(points = []) {
  await settle();
  // A click beside the document takes the focus away.
  if (!view.view.hasFocus()) {
    view.view.focus();
    await settle();
  }
  time += 1000;
  const { doc, selection, storedMarks } = view.state;
  return {
    doc: doc.toJSON(),
    selection,
    marks: storedMarks?.map((mark) => mark.toJSON()) ?? null,
    step: pageStep(),
    atTop: scrollY < 1,
    atBottom: scrollY + innerHeight > document.documentElement.scrollHeight - 1,
    points: points.map(pointAt),
    ...texts(view.view),
  };
}
