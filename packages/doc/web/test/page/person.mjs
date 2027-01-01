// One view in a page of its own, which a person uses. Ours and the original's are in two pages that look the same.
import { pass } from './time.mjs';
import { schema } from 'app/editor/schema.ts';
import { Chance, randomDocument } from '../../../test/random.mjs';
import {
  copy,
  dragged,
  dropFrom,
  instead,
  paste,
  randomClipboard,
  randomForeign,
  randomLines,
  transferOf,
} from './clipboard.mjs';
import { randomFeatures, randomLongDocument } from './draw.mjs';
import { Ours } from './ours.mjs';
import { selected } from './places.mjs';
import { Theirs } from './theirs.mjs';

export { pass };
let view;
/** Whether something comes late in this scene, as in all with a document of their own. It sets the cursor once more. */
let isLate = false;

/** What the view has asked the program since somebody looked, and what the program does itself in the next step. */
let told = [];
let taken = '';
export function take(what) {
  taken = what;
}
const program = {
  event({ type }) {
    told.push(type);
    return taken === type;
  },
  paste(slice, isPlain, formats) {
    // A clipboard is empty once its event is over.
    told.push(
      `paste ${JSON.stringify([slice, isPlain, formats.filter(([, text]) => text)])}`
    );
    return taken === 'paste';
  },
  copied(slice) {
    told.push(`copied ${JSON.stringify(slice)}`);
    return taken === 'copied' ? instead() : slice;
  },
};

addEventListener('dragstart', (event) => told.push(`drags ${dragged(event)}`));
// Nothing leaves this page. In a document that nobody can edit, the browser would follow a link.
addEventListener('click', (event) => {
  const link = event.target.closest('a');
  if (!link) return;
  told.push(`clicks on ${link.href}, prevented: ${event.defaultPrevented}`);
  event.preventDefault();
});
// Without a focus, some keys would scroll the window, and how far depends on how fast the computer is.
addEventListener(
  'keydown',
  (event) => event.target === document.body && event.preventDefault()
);

const VIEWS = { ours: Ours, theirs: Theirs };
/** Shows a document in the place of the last one: a random one for a seed, or that of `json`, which has no marks. */
export async function start(kind, { seed = 1, json, editable = true }) {
  const c = new Chance(seed);
  const doc = json
    ? schema.nodeFromJSON(json)
    : c.is(0.5)
      ? randomDocument(c)
      : randomLongDocument(c);
  const marks = json ? [] : randomFeatures(c, doc);
  isLate = Boolean(json);
  // The original breaks when its view is gone before the end of what it has put off.
  await pass(1000);
  told = [];
  view?.destroy();
  document.activeElement?.blur();
  document.getSelection().removeAllRanges();
  document.body.replaceChildren(document.createElement('div'));
  const root = document.body.firstChild;
  view = new VIEWS[kind](root, doc, { editable, marks, program });
  return String(doc);
}
/** Points from which something can be dragged: on what is selected, and on pictures. */
function grips() {
  const selection = document.getSelection();
  const selected = selection.isCollapsed
    ? []
    : [...selection.getRangeAt(0).getClientRects()];
  const pictures = [
    ...view.dom.querySelectorAll('img:not(.ProseMirror-separator)'),
  ].map((n) => n.getBoundingClientRect());
  return [...selected, ...pictures]
    .map(({ left, right, top, bottom }) => [
      (left + right) / 2,
      (top + bottom) / 2,
    ])
    .filter(([x, y]) => x > 0 && y > 0 && x < innerWidth && y < innerHeight);
}
/**
 * The HTML of the view. Its element has classes for the focus and for the selection, and which of them comes first depends
 * on how soon the browser tells of a selection that somebody makes with the mouse.
 */
function html() {
  const { className, classList, outerHTML } = view.dom;
  return outerHTML.replace(className, [...classList].sort().join(' '));
}
/**
 * Waits until the window stands still. For some keys, Safari's engine scrolls it smoothly, and no test can stop the time for
 * that. A click before the end could hit something else in one of both views.
 */
async function rest() {
  for (let [frames, last] = [0, scrollY]; frames < 3; last = scrollY) {
    await new Promise(requestAnimationFrame);
    frames = scrollY === last ? frames + 1 : 0;
  }
}
/** What there is to see and to know some time after something was done, and where the document is in the window. */
export async function look(ms = 30) {
  await pass(ms);
  if (navigator.vendor.startsWith('Apple')) await rest();
  const { selection, storedMarks } = view.state;
  const asked = told.join('\n');
  told = [];
  const { left, top, width, height } = view.dom.getBoundingClientRect();
  return {
    box: { left, top, width, height: Math.min(height, 700), grips: grips() },
    document: JSON.stringify(nodeNow()),
    selection: JSON.stringify(selection),
    'marks for the next text': JSON.stringify(storedMarks ?? null),
    html: html(),
    // Once somebody has typed a letter into an empty block, WebKit has the cursor behind the text and a view in it.
    'selection of the page': selected(view.dom, isLate),
    focus: String(document.activeElement === view.dom),
    'what it asked': asked,
  };
}
/** Copies or cuts what is selected. */
export const copySelected = (type) => copy(view.dom, type);
/** Brings something random from elsewhere. Now and then, ours can only read it once it is there. */
function bring(seed, deed) {
  const c = new Chance(seed);
  const clipboard = randomClipboard(c);
  const isLate = Object.values(clipboard).some(Boolean) && c.is(0.3);
  if (isLate) view.setReads?.(false);
  const done = deed(clipboard, c);
  if (isLate) view.setReads?.(true);
  return done;
}
/** Pastes something random. */
export const pasteRandom = (seed) =>
  bring(seed, (clipboard, c) => paste(view.dom, clipboard, randomForeign(c)));
/** Pastes a text that ours can't read before `catchUp`. */
export async function pasteEarly(seed) {
  await pass(50);
  view.setReads?.(false);
  return paste(view.dom, { 'text/plain': randomLines(new Chance(seed)) });
}
/** Drops something random below the first block. Ours can't read it before `catchUp`. */
export async function dropEarly(seed) {
  await pass(50);
  const c = new Chance(seed);
  const { left, width, bottom } = view.dom.getBoundingClientRect();
  // Right below the block it would still go into its text.
  const from = view.dom.firstChild.getBoundingClientRect().bottom + 30;
  const to = Math.min(bottom, innerHeight);
  const point = [left + c.next() * width, from + c.next() * (to - from)];
  view.setReads?.(false);
  return dropFrom(randomClipboard(c), point);
}
export async function catchUp() {
  await pass(50);
  view.setReads?.(true);
  // Ours has asked about it later than the original.
  forget();
}
/** Leaves out of the next look what the view has asked so far. */
export function forget() {
  told = [];
}
/** The end of the first line. It is in sight then, and nobody has clicked for a while. */
export async function firstLine() {
  await pass(600);
  scrollTo(0, 0);
  const { right, top } = view.dom.firstChild.getBoundingClientRect();
  return [right - 5, top + 20];
}
export const leave = () => document.activeElement.blur();
/** Drops something random from another window at a point. */
export const dropRandom = (seed, point) =>
  bring(seed, (clipboard) => dropFrom(clipboard, point));
const nodeNow = () =>
  schema.nodeFromJSON(view.state.doc.toJSON?.() ?? view.state.doc);
/** Puts other decorations over the document, as a program does after its checks. */
export const mark = (seed) =>
  view.mark(randomFeatures(new Chance(seed), nodeNow()));
/** Puts these over the second block instead. */
export function markSecond(looks) {
  const { content, firstChild } = nodeNow();
  const [from, to] = [0, 1].map(
    (i) => firstChild.nodeSize + 1 + i * content.child(1).content.size
  );
  view.mark([looks.map((look) => ({ look, from, to, number: 1 })), [], []]);
}
/** Lets people edit the document, or only read it. */
export async function allow(on) {
  view.setEditable(on);
  // What nobody can edit loses the focus once the browser paints.
  for (let i = 0; i < 2; i++) await new Promise(requestAnimationFrame);
}

/** Changes the looks of what is selected, as a browser does for its own menu: with elements, or with styles. */
export function format(seed) {
  const c = new Chance(seed);
  if (document.activeElement !== view.dom) return 'nothing';
  document.execCommand('styleWithCSS', false, c.is(0.7));
  const how = c.pick([
    'bold',
    'italic',
    'underline',
    'strikeThrough',
    'removeFormat',
  ]);
  return `${how}: ${document.execCommand(how)}`;
}

/** Puts another word in the place of one, as a browser does when somebody chooses a correction. */
export function correct(seed) {
  const c = new Chance(seed);
  const words = [];
  const walker = document.createTreeWalker(view.dom, NodeFilter.SHOW_TEXT);
  while (walker.nextNode())
    for (const { index, 0: word } of walker.currentNode.data.matchAll(
      /\p{L}+/gu
    ))
      if (walker.currentNode.parentNode.isContentEditable)
        words.push([walker.currentNode, index, word.length]);
  if (!words.length || document.activeElement !== view.dom) return 'nothing';
  const [node, start, length] = c.pick(words);
  document.getSelection().setBaseAndExtent(node, start, node, start + length);
  const dataTransfer = transferOf({
    'text/plain': c.pick(['word', 'a', 'two words']),
  });
  const how = {
    inputType: 'insertReplacementText',
    dataTransfer,
    bubbles: true,
  };
  if (
    !view.dom.dispatchEvent(
      new InputEvent('beforeinput', { ...how, cancelable: true })
    )
  )
    return 'prevented';
  node.replaceData(start, length, dataTransfer.getData('text/plain'));
  document
    .getSelection()
    .collapse(node, start + dataTransfer.getData('text/plain').length);
  view.dom.dispatchEvent(new InputEvent('input', how));
  return 'corrected';
}
