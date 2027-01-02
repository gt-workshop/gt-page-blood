// The original's view in a page, which somebody edits with real keys. Before each of them it says what there is, and
// where all of it is.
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
import { randomLook } from '../../../decorations/test/looks.mjs';
import { documentOfTables } from '../../paper/test/page/tables.mjs';
import { Theirs } from '../../../web/test/page/theirs.mjs';
import { hidden, reveal, veil } from './hidden.mjs';
import { plain, texts } from './lines.mjs';
import { longer, withLines } from './longer.mjs';

let view;
/** The time stands still until a test moves it. */
let time = 1_800_000_000_000;
Date.now = () => time;
delete globalThis.Temporal;

/** Hides some components in one of two documents. */
let hides;
/** Whether somebody can drag something out of the document, which one of four doesn't allow. */
let canDrag;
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
  if (hides && !node.isInline) veil(hides, dom);
  const ignoreMutation = (m) =>
    m.type !== 'selection' && (m.target === dom || bar.contains(m.target));
  const stopEvent = (event) => !node.isInline && bar.contains(event.target);
  return { dom, contentDOM: content, ignoreMutation, stopEvent };
};

/** Shows a random document, or one that `hasTables` in most places, and waits for its pictures. */
export async function start(seed, { hasRare, hasTables }) {
  const c = new Chance(seed);
  const random = hasTables ? documentOfTables(c) : randomDocument(c);
  const long = longer(c, random, hasRare);
  // One of two has lines that somebody has broken by hand, and decorations over some of its text.
  const marked = new Chance(seed + 2);
  const isMarked = marked.is(0.5);
  const doc = isMarked ? withLines(marked, long) : long;
  // Where a cell has no room at all for text, Chrome doesn't find its lines.
  const width = hasTables ? 450 + c.below(200) : 120 + c.below(500);
  if (c.is(0.5)) hides = c;
  canDrag = !new Chance(seed + 1).is(0.25);
  const said = open(doc, width, isMarked ? decorations(marked, doc) : []);
  await Promise.allSettled([...document.images].map((image) => image.decode()));
  return said;
}
function open(doc, width, marks = []) {
  // Our page has words above the document, and Chrome finds them when it looks for the one before the document's first. They are in
  // the flow there, which matters for a drag from beside the document.
  const above = document.body.appendChild(document.createElement('header'));
  above.textContent = 'gt.page';
  above.style.cssText = 'position: relative; top: -100px; height: 0';
  const root = document.body.appendChild(document.createElement('div'));
  root.style.width = `${width}px`;
  view = new Theirs(root, doc, { marks: [marks] });
  view.view.setProps({
    nodeViews: {
      mdx_component: component,
      mdx_span: component,
      google_image: googleImageView,
    },
    handleDOMEvents: {
      dragstart: (_, event) => {
        if (!canDrag) event.preventDefault();
        return !canDrag;
      },
    },
    dispatchTransaction: make,
  });
  view.focus();
  return String(doc);
}
/** Decorations over parts of its texts. */
function decorations(c, doc) {
  const found = [];
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return;
    const some = () =>
      betweenCharacters(doc, pos + 1 + c.below(node.content.size + 1));
    for (let number = c.below(4); number > 0; number--) {
      const [from, to] = [some(), some()].sort((a, b) => a - b);
      if (from < to) found.push({ look: randomLook(c), from, to, number });
    }
  });
  return found;
}
/** Where they are now. */
function decorated() {
  const { view: editor } = view;
  const found = [];
  editor.someProp('decorations', (over) => {
    for (const { from, to } of over(editor.state).find())
      found.push({ from, to });
  });
  return found;
}
/** Makes an edit. What the end of a new selection comes into opens, as in the app. */
function make(tr) {
  const before = this.state.selection;
  this.updateState(this.state.apply(tr));
  const { selection } = this.state;
  if (tr.selectionSet && selection.$head.depth > 1 && !selection.eq(before))
    reveal(this.domAtPos(selection.head).node);
}
/** Shows a certain document with something selected, and with decorations over the parts of `decorated`. */
export function show(json, selection, decorated = []) {
  const marks = decorated.map(({ from, to }, number) => ({
    look: 'Incoming',
    from,
    to,
    number,
  }));
  const said = open(schema.nodeFromJSON(json), 500, marks);
  const { state } = view.view;
  view.view.dispatch(
    state.tr.setSelection(Selection.fromJSON(state.doc, selection))
  );
  return said;
}

/** What the page can't say about a text: these marks, and links that have a title or lead to somewhere near. */
const UNSAID = [
  'google_insert',
  'google_delete',
  'google_comment',
  'mdx_inline',
];
const isSaid = ({ type, attrs }) =>
  type.name === 'link'
    ? !attrs.title && attrs.href.startsWith('https:')
    : !UNSAID.includes(type.name);

/**
 * Takes what the page can't say out of the document, and the line ends out of its texts. An input method changes the page,
 * and where the original reads that again, all of it is lost. Decorations go as well, because the original draws them again
 * while an input method is at work.
 */
export function simplify() {
  const { view: editor } = view;
  const { doc, tr } = editor.state;
  doc.descendants((node, pos) => {
    for (const mark of node.marks)
      if (!isSaid(mark)) tr.removeMark(pos, pos + node.nodeSize, mark);
    for (const { index } of (node.text ?? '').matchAll(/\n/g))
      tr.insertText(' ', pos + index, pos + index + 1);
  });
  editor.dispatch(tr.setMeta('addToHistory', false).setMeta('marks', []));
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

/** Selects something, as a program does. It is never a single node if `isTextWanted`. */
export function select(seed, isTextWanted = false) {
  const c = new Chance(seed);
  const { view: editor } = view;
  const { doc, tr } = editor.state;
  const some = () =>
    doc.resolve(betweenCharacters(doc, randomPosition(c, doc)));
  const node =
    !isTextWanted && c.is(0.2) ? randomNodePosition(c, doc) : undefined;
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

/**
 * What is due soon. The view does some things a little later, such as to put the cursor back after a key that did nothing. A
 * busy computer must not press the next key before that.
 */
const due = new Set();
const { setTimeout: later, clearTimeout: forget } = globalThis;
globalThis.setTimeout = (run, after = 0, ...args) => {
  const timer = later(() => {
    due.delete(timer);
    run(...args);
  }, after);
  if (after < 200) due.add(timer);
  return timer;
};
globalThis.clearTimeout = (timer) => {
  due.delete(timer);
  forget(timer);
};
/**
 * Until when the page is on its way to where a key has sent it. While somebody drags to an edge of the window, Chrome scrolls
 * by itself, and doesn't always say when that is over.
 */
let scrollsUntil = 0;
addEventListener('scroll', () => (scrollsUntil = performance.now() + 2000));
addEventListener('scrollend', () => (scrollsUntil = 0));
/** Gives the browser time to tell of what it did, and the view to answer. */
async function settle() {
  await new Promise((done) =>
    later(() => requestAnimationFrame(() => later(done, 20)), 0)
  );
  while (due.size || performance.now() < scrollsUntil)
    await new Promise((done) => later(done, 5));
}

/** How high a page is for a key that goes by one. */
const pageHeight = () =>
  Math.min(Math.trunc(view.dom.getBoundingClientRect().height), innerHeight);

/** Whether a point is on something that is selected, as the view asks. */
function isSelected(x, y) {
  const page = getSelection();
  if (view.view.state.selection.empty) return false;
  if (!page.rangeCount) return true;
  return [...page.getRangeAt(0).getClientRects()].some(
    (r) => r.left <= x && r.right >= x && r.top <= y && r.bottom >= y
  );
}
/** The bar of a component that is a block. The program draws that, and hears itself what somebody does there. */
const BAR = '.jsx-block > .jsx-controls';
export const isOnBar = (x, y) =>
  Boolean(document.elementFromPoint(x, y)?.closest(BAR));
/** What gives the document room on all sides, while everything in it stays where it is. */
const room = new CSSStyleSheet();
const ROOM = 20_000;
/**
 * The place in the document that is closest to a point outside of it. A drag selects up to there, but Chrome only says it for
 * points in the window that are on the document.
 */
function closestAt(x, y) {
  const within = [
    Math.min(Math.max(x, 0), innerWidth - 1),
    Math.min(Math.max(y, 0), innerHeight - 1),
  ];
  const by = [within[0] - x, within[1] - y];
  room.replaceSync(
    `body .ProseMirror { padding: ${ROOM}px; margin: -${ROOM}px; z-index: 1; translate: ${by[0]}px ${by[1]}px }`
  );
  document.adoptedStyleSheets = [room];
  const found = document.caretPositionFromPoint(...within);
  document.adoptedStyleSheets = [];
  return found;
}
/** The position that Chrome itself has for a point, or nothing where nobody can select. */
function caretAt(x, y) {
  if (isOnBar(x, y)) return null;
  const isWithin = isInside(x, y);
  const found = isWithin
    ? document.caretPositionFromPoint(x, y)
    : closestAt(x, y);
  const { offsetNode: node, offset } = found;
  return view.view.docView.posFromDOM(node, offset, -1);
}
/** What the view and Chrome find at a point of the window. */
const pointAt = ([x, y]) => ({
  x,
  y,
  hit: view.view.posAtCoords({ left: x, top: y }),
  caret: caretAt(x, y),
  selected: isSelected(x, y),
  over: isInside(x, y),
});

export const isInside = (x, y) =>
  view.dom.contains(document.elementFromPoint(x, y));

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

/**
 * What is selected. While an input method writes, that is what the page shows: ProseMirror doesn't always take in where the
 * input method has the cursor.
 */
function selected() {
  const { view: editor } = view;
  if (!editor.composing) return view.state.selection;
  const { anchorNode, anchorOffset, focusNode, focusOffset } = getSelection();
  const anchor = editor.posAtDOM(anchorNode, anchorOffset);
  return {
    type: 'text',
    anchor,
    head: editor.posAtDOM(focusNode, focusOffset),
  };
}

/** What there is now, and what is at some points. A press beside the document takes the focus away until the button is up. */
export async function look(points = [], isPressed = false) {
  await settle();
  if (!isPressed && !view.view.hasFocus()) {
    view.view.focus();
    await settle();
  }
  time += 1000;
  const { doc, storedMarks } = view.state;
  return {
    doc: doc.toJSON(),
    selection: selected(),
    marks: storedMarks?.map((mark) => mark.toJSON()) ?? null,
    pageHeight: pageHeight(),
    atTop: scrollY < 1,
    atBottom: scrollY + innerHeight > document.documentElement.scrollHeight - 1,
    points: points.map(pointAt),
    edges: plain(view.dom.getBoundingClientRect()),
    hidden: hidden(view.view),
    decorated: decorated(),
    canDrag,
    ...texts(view.view),
  };
}
