// One view in a page of its own, which a person uses. Ours and the original's are in two pages that look the same.
import { schema } from 'app/editor/schema.ts';
import { Chance, randomDocument } from '../../../test/random.mjs';
import { randomFeatures, randomLongDocument } from './draw.mjs';
import { Ours } from './ours.mjs';
import { selected } from './places.mjs';
import { Theirs } from './theirs.mjs';

let view;
/** The time stands still until a test moves it, so that both views see the same one. */
let time = 1_800_000_000_000;
Date.now = () => time;
delete globalThis.Temporal;
export function pass(ms) {
  time += ms;
}

const VIEWS = { ours: Ours, theirs: Theirs };
/** Shows a document: a random one for a seed, or that of `json`. */
export function start(kind, { seed = 1, json, editable = true, isMarked = true }) {
  const c = new Chance(seed);
  const doc = json ? schema.nodeFromJSON(json) : c.is(0.5) ? randomDocument(c) : randomLongDocument(c);
  const marks = isMarked ? randomFeatures(c, doc) : [];
  const root = document.body.appendChild(document.createElement('div'));
  view = new VIEWS[kind](root, doc, { editable, marks });
  return String(doc);
}
/** Gives the browser time to tell of what it did, and the view to answer. */
const settle = () => new Promise((done) => setTimeout(() => requestAnimationFrame(() => setTimeout(done, 25)), 0));

/** What there is to see and to know after something was done. */
export async function look() {
  await settle();
  const { doc, selection, storedMarks } = view.state;
  return {
    document: JSON.stringify(schema.nodeFromJSON(doc.toJSON?.() ?? doc)),
    selection: JSON.stringify(selection),
    'marks for the next text': JSON.stringify(storedMarks ?? null),
    html: view.dom.outerHTML,
    'selection of the page': selected(view.dom),
    focus: String(document.activeElement === view.dom),
  };
}
/** Where the document is in the window. */
export function place() {
  const { left, top, width, height } = view.dom.getBoundingClientRect();
  return { left, top, width, height };
}
