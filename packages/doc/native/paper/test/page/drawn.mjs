// A document in the original's view, with the elements of GT Page around it, and where everything in it is.
import {
  AllSelection,
  EditorState,
  NodeSelection,
  Plugin,
  TextSelection,
} from 'prosemirror-state';
import { DecorationSet, EditorView } from 'prosemirror-view';
import { selectedImages } from 'app/editor/pageDocument.ts';
import { googleImageView, schema } from 'app/editor/schema.ts';
import { randomLook, original } from '../../../../decorations/test/looks.mjs';
import { randomNodePosition } from '../../../../decorations/test/edits.mjs';
import {
  Chance,
  randomDocument,
  randomRange,
} from '../../../../test/random.mjs';
import { longer } from '../../../test/page/longer.mjs';
import { barOf, dresses, wear, withGroups } from './groups.mjs';
import { withPhotos } from './photos.mjs';
import { withPictures } from './pictures.mjs';

export { tables } from './tables.mjs';

const FONTS = [
  '16px "Katagami Text"',
  'italic 16px "Katagami Text"',
  '16px "Katagami Mono"',
];
/** Waits for the fonts of the app. */
export const ready = () =>
  Promise.all(FONTS.map((font) => document.fonts.load(font)));

function documentOf(c) {
  const plain = withPictures(c, longer(c, randomDocument(c), c.is(0.3)));
  return withPhotos(c, c.is(0.4) ? withGroups(c, plain) : plain);
}

const characters = new Intl.Segmenter();

/** A document for a seed, with decorations, and how a window shows it. */
export function random(seed) {
  const c = new Chance(seed);
  const doc = documentOf(c);
  const sets = [];
  while (c.is(0.4)) {
    const set = [];
    while (c.is(0.7)) {
      const [from, to] = randomRange(c, doc);
      set.push({ look: randomLook(c), from, to, number: c.below(5) });
    }
    sets.push(set);
  }
  const at = randomNodePosition(c, doc);
  const isChosen = c.is(0.2) && NodeSelection.isSelectable(doc.nodeAt(at));
  return {
    doc: doc.toJSON(),
    sets,
    dresses: dresses(c, doc),
    ...(isChosen && { chosen: at }),
    width: c.pick([1200, 900 + c.below(400), 320 + c.below(700)]),
    height: 800,
    dark: c.is(0.3),
  };
}
/**
 * The same for a picture, where some text is selected in every second one. Some of that is a passage from a note, which has
 * a stronger color. The focus is where something is selected. Nothing begins or ends inside of a letter or an emoji, since
 * Chrome draws the halves of one in another way, and counts the letters behind an emoji wrong that two elements share.
 */
export function pictured(seed) {
  const c = new Chance(seed + 1);
  const question = random(seed);
  const doc = schema.nodeFromJSON(question.doc);
  for (const it of question.sets.flat()) {
    it.from = letterAt(doc, it.from);
    it.to = letterAt(doc, it.to);
  }
  // In the app, the controls in a line are never higher than it. If they were, Chrome's line around a component would go
  // around them too.
  for (const dress of question.dresses)
    if (doc.nodeAt(dress.at).isInline)
      dress.size[1] = Math.min(dress.size[1], 12);
  if (question.chosen !== undefined) return { ...question, focus: true };
  const ends = randomRange(c, doc).map((at) => doc.resolve(letterAt(doc, at)));
  const some = c.is(0.2)
    ? new AllSelection(doc)
    : TextSelection.between(...ends);
  if (some.empty || some instanceof NodeSelection || c.is(0.5)) return question;
  const images = selectedImages(EditorState.create({ doc, selection: some }))
    .find()
    .map(({ from, to }) => ({ look: 'SelectedImage', from, to, number: 0 }));
  return {
    ...question,
    sets: [...question.sets, images],
    selected: { from: some.from, to: some.to },
    match: c.is(0.5),
    focus: true,
  };
}

/**
 * Where the letter starts that a position is in, or the position itself if it is in none. All signs belong to their letter,
 * also the vowels of Burmese that are characters of their own for Unicode: Chrome draws one twice if a mark begins with it.
 */
function letterAt(doc, pos) {
  const at = doc.resolve(pos);
  if (!at.textOffset) return pos;
  const { text } = at.parent.child(at.index());
  const letter = [...characters.segment(text)].findLast(
    ({ index, segment }) => index <= at.textOffset && !/^\p{M}/u.test(segment)
  );
  return pos - at.textOffset + (letter?.index ?? 0);
}

let view;
/** The elements around a document, from the outermost, as the trial program has them too. */
const AROUND = [
  'workspace',
  'body',
  'real-page',
  'page-workspace',
  'editor-area',
  'scroll-page',
  'page-content',
  'paper',
  'writing-surface',
];
/** Puts elements with these classes into each other, and gives the innermost. */
function around(classes) {
  let inside = document.body;
  for (const name of classes) {
    const element = document.createElement('div');
    element.className = name;
    inside = inside.appendChild(element);
  }
  return inside;
}

/** A component as the app draws it, before it has its controls. */
const component = (node) => {
  const tag = node.isInline ? 'span' : 'div';
  const dom = document.createElement(tag);
  const bar = document.createElement(tag);
  const content = document.createElement(tag);
  dom.className = node.isInline ? 'jsx-inline' : 'jsx-block';
  bar.className = 'jsx-controls';
  bar.contentEditable = 'false';
  content.className = 'jsx-body';
  dom.append(bar, content);
  return { dom, contentDOM: content };
};

/** What a question selects: a node, some text, everything or nothing. */
function selectionOf(doc, { chosen, selected }) {
  if (chosen !== undefined) return NodeSelection.create(doc, chosen);
  if (!selected) return undefined;
  const { from, to } = selected;
  return from ? TextSelection.create(doc, from, to) : new AllSelection(doc);
}

/** Shows what a question asks for. Its positions are those of the original. */
export async function show({
  doc,
  sets = [],
  dresses = [],
  dark,
  ...question
}) {
  view?.destroy();
  document.body.textContent = '';
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  const outer = around(AROUND);
  outer.toggleAttribute('data-match-selected', Boolean(question.match));
  outer.style.setProperty('--empty-body', '"Start writing"');
  const node = schema.nodeFromJSON(doc);
  const plugins = sets.map((set) => {
    const marks = set.map(({ look, from, to, number }) =>
      original(look, from, to, number)
    );
    const all = DecorationSet.create(node, marks);
    return new Plugin({ props: { decorations: () => all } });
  });
  const selection = selectionOf(node, question);
  view = new EditorView(outer, {
    state: EditorState.create({ doc: node, plugins, selection }),
    nodeViews: {
      mdx_component: component,
      mdx_span: component,
      google_image: googleImageView,
    },
  });
  if (question.focus) view.focus();
  // The view would take what is written on its elements for somebody's edits.
  view.domObserver.stop();
  for (const dress of dresses) wear(view.nodeDOM(dress.at), dress);
  const coming = [...document.images].filter((it) => !it.src.endsWith('/late'));
  await Promise.allSettled(coming.map((image) => image.decode()));
  return places();
}

/** The corner of the document, from which everything is counted. */
let corner = { x: 0, y: 0 };
const plain = ({ x, y, width, height }) => [
  x - corner.x,
  y - corner.y,
  width,
  height,
];
/** Whether anything around a node hides it, such as a tab that isn't open. */
const isSeen = (node) =>
  (node.nodeType === Node.TEXT_NODE ? node.parentNode : node).checkVisibility();
/** Whether a picture is a block of its own, and not in the line of a text. */
const isBlock = (it) =>
  it.matches('img') &&
  !view.state.doc.resolve(view.posAtDOM(it, 0)).parent.inlineContent;
/** What is in the lines of a document: texts, pictures and ends of lines, each with its rectangles. */
function* inLines() {
  const walk = document.createTreeWalker(
    view.dom,
    NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT,
    (it) =>
      it.className === 'jsx-controls'
        ? NodeFilter.FILTER_REJECT
        : NodeFilter.FILTER_ACCEPT
  );
  const range = document.createRange();
  while (walk.nextNode()) {
    const it = walk.currentNode;
    if (!isSeen(it)) continue;
    if (it.nodeType === Node.TEXT_NODE) {
      range.selectNodeContents(it);
      yield [it.data, [...range.getClientRects()].map(plain)];
    } else if (/\b(ProseMirror-(separator|trailingBreak))\b/.test(it.className))
      continue;
    else if (it.matches('br, img') && !isBlock(it))
      yield [`<${it.localName}>`, [...it.getClientRects()].map(plain)];
  }
}

/** The room for the document in the element around it, where the margins of its first and its last block are too. */
function room() {
  const surface = view.dom.parentNode;
  const end = surface.parentNode.appendChild(document.createElement('div'));
  const { paddingLeft, paddingTop } = getComputedStyle(surface.parentNode);
  const { x, y } = surface.parentNode.getBoundingClientRect();
  const top = y + parseFloat(paddingTop);
  const height = end.getBoundingClientRect().y - top;
  end.remove();
  return { x: x + parseFloat(paddingLeft), y: top, height };
}

/**
 * What is at so many random points, once the document is scrolled by a random way: the tag, the classes and the start of the
 * element there, and of the mark around it. After each point come the four pixels beside it.
 */
export function pointAt(seed, count) {
  const c = new Chance(seed);
  const scroller = document.querySelector('.scroll-page');
  scroller.scrollTop = c.below(scroller.scrollHeight);
  const corner = room();
  const isElsewhere = notInOurs();
  const pixel = 1 / devicePixelRatio;
  const points = randomPoints(c, count)
    .filter(([x, y]) => !isElsewhere(x, y))
    .flatMap(([x, y]) => [
      [x, y],
      [x - pixel, y],
      [x + pixel, y],
      [x, y - pixel],
      [x, y + pixel],
    ]);
  return {
    corner: [corner.x, corner.y],
    points,
    elements: points.map(([x, y]) => namedAt(x, y)),
    hits: points.map(([x, y]) => hitAt(x, y)),
  };
}
/** Points in what can be seen of the document. Half of them are at the edges of something. */
function randomPoints(c, count) {
  const { x, y, width, height } = view.dom.getBoundingClientRect();
  const [top, bottom] = [Math.max(y, 0), Math.min(y + height, innerHeight)];
  const rects = [...view.dom.querySelectorAll('*')].flatMap((element) =>
    [...element.getClientRects()].filter((r) => r.bottom > 0 && r.top < bottom)
  );
  const beside = () => c.pick([-1, -0.5, 0, 0.5, 1]);
  const one = () => {
    const r = rects.length && c.is(0.5) ? c.pick(rects) : undefined;
    if (!r) return [x + width * c.next(), top + (bottom - top) * c.next()];
    return [
      c.pick([r.left, r.right, r.left + r.width * c.next()]) + beside(),
      c.pick([r.top, r.bottom, r.top + r.height * c.next()]) + beside(),
    ];
  };
  // The mouse is always on a pixel of the screen.
  const whole = (n) => Math.floor(n * devicePixelRatio) / devicePixelRatio;
  return Array.from({ length: count }, () => one().map(whole)).filter(
    ([x, y]) => x > 0 && y > 0 && x < innerWidth - 1 && y < innerHeight - 1
  );
}
/** The position that ProseMirror finds at a point, where the innermost node around the point starts, and the side. */
function hitAt(left, top) {
  // Close to the document, ProseMirror looks by itself.
  if (!view.dom.contains(document.elementFromPoint(left, top))) return false;
  if (startsInEmoji(document.caretPositionFromPoint(left, top)?.offsetNode))
    return false;
  try {
    const found = view.posAtCoords({ left, top });
    return found && [found.pos, found.inside, found.affinity];
  } catch {
    // ProseMirror can't say anything about some elements, such as those of closed components.
    return false;
  }
}
/**
 * Whether a mark or a part of the document begins in the middle of an emoji, and with it a text. Chrome draws the emoji in
 * the text before, and then counts all letters of this one wrong.
 */
function startsInEmoji(text) {
  if (text?.nodeType !== Node.TEXT_NODE) return false;
  let block = text.parentNode;
  while (!block.pmViewDesc?.node?.isBlock) block = block.parentNode;
  const range = new Range();
  range.setStart(block, 0);
  range.setEnd(text, 0);
  const before = range.toString().length;
  const all = characters.segment(block.textContent);
  return (all.containing(before)?.index ?? before) !== before;
}
/**
 * What Chrome says about the element at a point, and about the mark around it. What the program draws into the controls of
 * a component isn't an element of the document. In a line, ours are as large as that.
 */
function namedAt(x, y) {
  const top = document.elementFromPoint(x, y);
  if (!top || top === view.dom || !view.dom.contains(top)) return null;
  const controls = top.closest('.jsx-controls');
  const found = top.matches('span.jsx-controls')
    ? top.parentElement
    : (controls ?? top);
  const named = (element) => [
    element.localName,
    element.className,
    view.posAtDOM(element, 0),
  ];
  const mark = found.closest('[data-issue]');
  return [named(found), mark && named(mark)];
}
/** Says whether something is at a point that ours doesn't have, which is a rounded corner. */
function notInOurs() {
  const isIn = (r, x, y) =>
    x >= r.left - 1 && x <= r.right && y >= r.top - 1 && y <= r.bottom;
  const round = [...view.dom.querySelectorAll('*')].flatMap((element) => {
    const radius = parseFloat(getComputedStyle(element).borderRadius);
    return radius > 0
      ? [...element.getClientRects()].map((r) => ({ r, radius }))
      : [];
  });
  const isInCorner = ({ r, radius }, x, y) =>
    isIn(r, x, y) &&
    Math.min(x - r.left, r.right - x) <= radius &&
    Math.min(y - r.top, r.bottom - y) <= radius;
  return (x, y) => round.some((one) => isInCorner(one, x, y));
}

/** Where all blocks are and every line of each text, from the corner of that room. */
export function places() {
  const area = room();
  corner = area;
  const own = view.dom.getBoundingClientRect();
  const [blocks, bars] = [[], []];
  view.state.doc.descendants((node, pos) => {
    const dom = view.nodeDOM(pos);
    if (node.isText || !isSeen(dom)) return false;
    if (/^mdx_(component|span)$/.test(node.type.name) && isSeen(barOf(dom))) {
      const rect = plain(barOf(dom).getBoundingClientRect());
      // An empty bar in a line has a place that nobody sees.
      if (rect[2]) bars.push([pos, ...rect]);
    }
    if (node.isBlock)
      blocks.push([pos, ...plain(dom.getBoundingClientRect()), node.type.name]);
  });
  return {
    left: area.x,
    top: area.y,
    width: own.width,
    // From the margin of the first block on, which is outside of the element.
    height: own.bottom - area.y,
    below: area.y + area.height - own.bottom,
    blocks,
    bars,
    texts: [...inLines()],
  };
}

/**
 * Where a picture can be another one than Chrome's, each place with its sides in points and how much of 255 a color can be
 * off there:
 * - Chrome's small picture in front of the words of one that can't be shown.
 * - the ends of lines in a mark. If nothing else is in the line, it depends on where the paper is whether Chrome shows that
 *   they are selected: it only does so between two pixels.
 * - the line under a link that somebody wants to delete, while its block is selected as a whole. Chrome gives it the color of
 *   the letters then.
 * - letters of other scripts that are made bold because their font has no bold ones. Chrome smooths their edges in another way.
 */
export function exceptions() {
  const isInMark = (it) => getComputedStyle(it).display === 'inline';
  const isBold = (it) => getComputedStyle(it).fontWeight > 400;
  const box = (it) => it.getBoundingClientRect();
  const missing = [...view.dom.querySelectorAll('img')]
    .filter((it) => it.complete && !it.naturalWidth)
    .map(box);
  const breaks = [...view.dom.querySelectorAll('br')]
    .filter((it) => isInMark(it.parentNode))
    .map(box);
  const chosen = view.dom.querySelectorAll(
    '.ProseMirror-selectednode a .google-delete'
  );
  const struck = [...chosen].flatMap((it) => [...it.getClientRects()]);
  return [
    ...missing.map(({ x, y }) => [x - 1, y - 1, x + 20, y + 20, 255]),
    ...[...inTexts(/\n/g, isInMark), ...breaks].map((it) => wider(it, 1, 0.5)),
    ...struck.map((it) => wider(it, 0, 0.25)),
    ...[...inTexts(FOREIGN, isBold)].map((it) => wider(it, 0.25, 0.5, 128)),
  ];
}
/** The sides of a rectangle with so much more of its height beside it and over it, and how much a color can be off. */
const wider = ({ x, y, right, bottom, height }, beside, over, off = 255) => [
  x - height * beside,
  y - height * over,
  right + height * beside,
  bottom + height * over,
  off,
];
/** Letters that our fonts don't have. */
const FOREIGN =
  /[^\p{scx=Latin}\p{scx=Greek}\p{scx=Cyrillic}\p{scx=Common}]+/gu;
/** The places of what a pattern finds in the texts of some elements. */
function* inTexts(pattern, isMeant) {
  const walk = document.createTreeWalker(view.dom, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  while (walk.nextNode()) {
    const text = walk.currentNode;
    if (!isMeant(text.parentNode)) continue;
    for (const { 0: letters, index } of text.data.matchAll(pattern)) {
      range.setStart(text, index);
      range.setEnd(text, index + letters.length);
      yield* range.getClientRects();
    }
  }
}
