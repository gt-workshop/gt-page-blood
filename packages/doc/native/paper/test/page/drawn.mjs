// A document in the original's view, with the elements of GT Page around it, and where everything in it is.
import { NodeSelection, Plugin, EditorState } from 'prosemirror-state';
import { DecorationSet, EditorView } from 'prosemirror-view';
import { googleImageView, schema } from 'app/editor/schema.ts';
import { randomLook, original } from '../../../../decorations/test/looks.mjs';
import { randomNodePosition } from '../../../../decorations/test/edits.mjs';
import {
  Chance,
  randomDocument,
  randomRange,
} from '../../../../test/random.mjs';
import { longer } from '../../../test/page/longer.mjs';

const FONTS = [
  '16px "Katagami Text"',
  'italic 16px "Katagami Text"',
  '16px "Katagami Mono"',
];
/** Waits for the fonts of the app. */
export const ready = () =>
  Promise.all(FONTS.map((font) => document.fonts.load(font)));

/** What isn't laid out as in Chrome yet, and letters that other fonts have: small ones are half a pixel wider in ours. */
const LATER = new Set([
  'google_image',
  'google_table',
  'image',
  'mdx_component',
  'mdx_span',
]);
const ELSEWHERE = /[\u3000-\u9fff\u{1f000}-\u{1ffff}]/u;
/** A document that has nothing of that, unless everything is wanted. */
function documentOf(c, hasAll) {
  for (;;) {
    const doc = longer(c, randomDocument(c), c.is(0.3));
    let isDone = !ELSEWHERE.test(doc.textContent);
    doc.descendants((node) => {
      isDone &&= !LATER.has(node.type.name);
      return isDone;
    });
    if (hasAll || isDone) return doc;
  }
}

/** A document for a seed, with decorations, and how a window shows it. */
export function random(seed, hasAll = false) {
  const c = new Chance(seed);
  const doc = documentOf(c, hasAll);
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
    ...(isChosen && { chosen: at }),
    width: c.pick([1200, 900 + c.below(400), 320 + c.below(700)]),
    height: 800,
    dark: c.is(0.3),
  };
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

/** A component as the app draws it, without controls. */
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

/** Shows what a question asks for. Its positions are those of the original. */
export async function show({ doc, sets = [], chosen, dark }) {
  view?.destroy();
  document.body.textContent = '';
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  const outer = around(AROUND);
  outer.setAttribute('data-match-selected', '');
  outer.style.setProperty('--empty-body', '"Start writing"');
  const node = schema.nodeFromJSON(doc);
  const plugins = sets.map((set) => {
    const marks = set.map(({ look, from, to, number }) =>
      original(look, from, to, number)
    );
    const all = DecorationSet.create(node, marks);
    return new Plugin({ props: { decorations: () => all } });
  });
  const selection =
    chosen === undefined ? undefined : NodeSelection.create(node, chosen);
  view = new EditorView(outer, {
    state: EditorState.create({ doc: node, plugins, selection }),
    nodeViews: {
      mdx_component: component,
      mdx_span: component,
      google_image: googleImageView,
    },
  });
  await Promise.allSettled([...document.images].map((image) => image.decode()));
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
/** What is in the lines of a document: texts, pictures and ends of lines, each with its rectangles. */
function* inLines() {
  const walk = document.createTreeWalker(
    view.dom,
    NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT
  );
  const range = document.createRange();
  while (walk.nextNode()) {
    const it = walk.currentNode;
    if (it.nodeType === Node.TEXT_NODE) {
      range.selectNodeContents(it);
      yield [it.data, [...range.getClientRects()].map(plain)];
    } else if (/\b(ProseMirror-(separator|trailingBreak))\b/.test(it.className))
      continue;
    else if (it.matches('br, img:not(.ProseMirror > img, li > img)'))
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

/** Where all blocks are and every line of each text, from the corner of that room. */
export function places() {
  const area = room();
  corner = area;
  const blocks = [];
  view.state.doc.descendants((node, pos) => {
    if (!node.isBlock) return false;
    const rect = view.nodeDOM(pos).getBoundingClientRect();
    blocks.push([pos, ...plain(rect), node.type.name]);
    return !node.isTextblock;
  });
  return {
    left: area.x,
    top: area.y,
    height: area.height,
    blocks,
    texts: [...inLines()],
  };
}
