// Random documents, decorations, edits and selections, drawn by both views.
import { Fragment } from 'prosemirror-model';
import { AllSelection, NodeSelection, TextSelection } from 'prosemirror-state';
import {
  randomDocument,
  randomMarks,
  randomPosition,
  randomRange,
} from '../../../test/random.mjs';
import {
  randomEdit,
  randomNodePosition,
} from '../../../decorations/test/edits.mjs';
import { randomLook } from '../../../decorations/test/looks.mjs';
import { Ours } from './ours.mjs';
import { countNodes, nodeIn, path, selected } from './places.mjs';
import { same } from './same.mjs';
import { BROKEN, FEATURES, Theirs } from './theirs.mjs';

const WORDS = [
  'a',
  'long',
  'line',
  'of',
  'words',
  'שלום',
  'עולם',
  'مرحبا',
  '漢字',
  '12',
  ' ',
  '\n',
  'incomprehensibilities',
];
/** Some of them are read from right to left. */
export const randomWords = (c, count) =>
  Array.from({ length: count }, () =>
    c.pick(c.is(0.7) ? WORDS.slice(0, 5) : WORDS)
  ).join(' ');
/** The same document with longer texts, so that lines break. */
function longer(c, node) {
  if (node.isText) {
    if (c.is(0.6)) return node;
    return node.type.schema.text(
      randomWords(c, 1 + c.below(40)) + c.pick(['', ' ']),
      node.marks
    );
  }
  const inside = [];
  node.forEach((child) => inside.push(longer(c, child)));
  return node.copy(Fragment.from(inside));
}

export const randomLongDocument = (c) => longer(c, randomDocument(c));

/** Decorations for a document, a list for each feature. */
export function randomFeatures(c, doc) {
  const lists = Array.from({ length: FEATURES }, () => {
    const list = [];
    while (c.is(0.6)) {
      const [from, to] = randomRange(c, doc);
      list.push({ look: randomLook(c), from, to, number: c.below(5) });
    }
    return list;
  });
  doc.descendants((node, pos) => {
    if (node.isBlock && c.is(0.1))
      lists[0].push({
        look: 'SelectedImage',
        from: pos,
        to: pos + node.nodeSize,
        number: 0,
      });
  });
  return lists;
}
export function randomSelection(c, doc) {
  if (c.is(0.1)) return new AllSelection(doc);
  const pos = randomNodePosition(c, doc);
  if (c.is(0.2) && NodeSelection.isSelectable(doc.nodeAt(pos)))
    return NodeSelection.create(doc, pos);
  const from = randomPosition(c, doc);
  const to = c.is(0.5) ? from : randomPosition(c, doc);
  return TextSelection.between(doc.resolve(from), doc.resolve(to));
}
/** An edit that both views make. */
export function randomTransaction(c, state) {
  const tr = state.tr;
  if (c.is(0.8))
    for (const step of randomEdit(c, state.doc).steps) tr.step(step);
  tr.setSelection(randomSelection(c, tr.doc));
  if (c.is(0.1)) tr.setStoredMarks(randomMarks(c));
  return tr;
}

function compare(c, ours, theirs) {
  same('The HTML', ours.dom.outerHTML, theirs.dom.outerHTML);
  const { doc } = theirs.view.state;
  for (let i = 0; i < 5; i++) {
    const pos = c.below(doc.content.size + 1);
    const side = c.pick([-1, 0, 1]);
    const spots = [ours, theirs].map((view) =>
      path(view.dom, ...view.spotAt(pos, side))
    );
    same(`The place of ${pos} with side ${side}`, ...spots);
    const nodes = [ours, theirs].map((view) =>
      path(view.dom, view.nodeAt(pos), 0)
    );
    same(`The node at ${pos}`, ...nodes);
    const index = c.below(countNodes(ours.dom));
    const places = [ours, theirs].map((view) => nodeIn(view.dom, index));
    const offset = c.below(
      (places[0].nodeType === 3
        ? places[0].data.length
        : places[0].childNodes.length) + 1
    );
    const found = [ours, theirs].map((view, k) =>
      view.posAt(places[k], offset, side)
    );
    if (found[1] !== BROKEN)
      same(
        `The position of ${path(ours.dom, places[0], offset)} with side ${side}`,
        ...found
      );
  }
}
/** What a view selects in the page when it shows something while it has the focus, and the page's selection if `isIn`. */
function selectedBy(view, isIn, show) {
  document.getSelection().removeAllRanges();
  view.dom.focus();
  if (isIn) document.getSelection().collapse(view.dom, 0);
  show();
  const shown = selected(view.dom);
  view.dom.blur();
  return shown;
}

/** Draws a document, and changes it a few times. `story` gets what was done. */
export function draw(c, root, story) {
  const doc = c.is(0.5) ? randomDocument(c) : randomLongDocument(c);
  const options = { editable: c.is(0.8), marks: randomFeatures(c, doc) };
  story.push({ doc: String(doc), ...options });
  const places = [0, 1].map(() =>
    root.appendChild(document.createElement('div'))
  );
  const ours = new Ours(places[0], doc, options);
  const theirs = new Theirs(places[1], doc, options);
  compare(c, ours, theirs);
  for (let i = 0; i < 6; i++) {
    const tr = randomTransaction(c, theirs.view.state);
    const marks = c.is(0.3) ? theirs.marks : randomFeatures(c, tr.doc);
    const lists = marks ?? randomFeatures(c, tr.doc);
    const isIn = c.is(0.5);
    const { steps, selection, storedMarks } = tr;
    story.push({
      steps,
      selection,
      storedMarks,
      marks: lists,
      isIn,
      before: theirs.dom.innerHTML,
      doc: String(tr.doc),
    });
    const shown = [ours, theirs].map((view) =>
      selectedBy(view, isIn, () => view.make(tr, lists))
    );
    compare(c, ours, theirs);
    same('What is selected', ...shown);
    if (c.is(0.1)) {
      const on = c.is(0.5);
      const shown = [ours, theirs].map((view) =>
        selectedBy(view, isIn, () => view.setEditable(on))
      );
      compare(c, ours, theirs);
      same('What is selected after that', ...shown);
    }
  }
  ours.destroy();
  theirs.destroy();
  same('What is left', places[0].innerHTML, places[1].innerHTML);
}
