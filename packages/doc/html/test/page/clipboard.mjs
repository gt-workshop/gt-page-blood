// Copying and pasting, as ours and ProseMirror do it.
import {
  __parseFromClipboard as parseFromClipboard,
  EditorView,
} from 'prosemirror-view';
import { schema } from 'original/schema';
import { randomDocument } from './documents.mjs';
import { equal } from './equal.mjs';
import { fromProgram } from './programs.mjs';
import { randomSheet } from './sheets.mjs';
import { nodesIn, randomElement, WORDS, written } from './tree.mjs';

/** What the clipboard of ProseMirror asks a view for. Our app has no hooks of its own there. */
const view = { someProp: () => undefined, state: { schema } };
const serializeForClipboard = (slice) =>
  EditorView.prototype.serializeForClipboard.call(view, slice);

function randomSlice(c, doc) {
  const [a, b] = [c.below(doc.content.size + 1), c.below(doc.content.size + 1)];
  const slice = doc.slice(Math.min(a, b), Math.max(a, b), c.is(0.2));
  // Nobody can select half of a character.
  return /\\ud[89a-f]/.test(JSON.stringify(slice))
    ? randomSlice(c, doc)
    : slice;
}
export function copy(c, ask) {
  const slice = randomSlice(c, randomDocument(c));
  const { dom, text } = serializeForClipboard(slice);
  equal(
    ask({ ask: 'copy', slice }),
    JSON.stringify([dom.innerHTML, text]),
    slice
  );
}

/** A position that isn't in the middle of a character. */
function randomPlace(c, doc) {
  const at = c.below(doc.content.size + 1);
  return /[\ud800-\udbff]$/.test(doc.resolve(at).nodeBefore?.text ?? '')
    ? randomPlace(c, doc)
    : at;
}
const TABLES = [
  '<td>a</td><td>b</td>',
  '<tr><td>a</td></tr>',
  '<td colspan=2>x',
  '<TBODY><tr><th>a</th></tr></TBODY>',
  '<col><td>a</td>',
  '<b>x</b><td>y</td>',
  'text <tr><td>a',
];
const ENDS = [
  (html) => html,
  (html) => `<meta charset='utf-8'>${html}`,
  (html) =>
    `<html><head><title>T</title></head><body>\n<!--StartFragment-->${html}<!--EndFragment-->\n</body></html>`,
  (html) => ` <meta a>\n<meta b> ${html}`,
  (html) =>
    `<b style="font-weight:normal;" id="docs-internal-guid-1">${html}</b>`,
];
const CONTEXTS = [
  '[]',
  '["blockquote",null]',
  '["ordered_list",{"order":3},"list_item",null]',
  '["paragraph",null]',
  '["heading",{"level":2}]',
  '["nothing",null]',
  '["mdx_component",null]',
  '["google_table",null,"google_row",null,"google_cell",{"colspan":2}]',
  '{}',
  '["blockquote"]',
  'x',
  '["bullet_list",null,"list_item",null,"x",null]',
  '["text",null]',
  '["image",null]',
];

/** Whether what a sheet adds to a style ends up in a quote or a bracket that is open at its end. */
function staysOpen({ cssText }) {
  const { style } = document.createElement('i');
  style.cssText = `${cssText}z-index: 1`;
  return !style.zIndex;
}
function randomHtml(c) {
  const way = c.next();
  let html;
  if (c.is(0.2)) return fromProgram(c);
  if (way < 0.35) {
    html = serializeForClipboard(randomSlice(c, randomDocument(c))).dom
      .innerHTML;
    if (c.is(0.2)) html = html.replace(/ data-pm-slice="[^"]*"/, '');
    // Someone else can write anything there.
    if (c.is(0.3))
      html = html.replace(
        /data-pm-slice="[^"]*"/,
        () =>
          `data-pm-slice='${c.below(4)} ${c.below(4)}${c.pick(['', '', ' -1', ' -3', ' -', ' -2x'])} ${c.pick(CONTEXTS)}'`
      );
  } else if (way < 0.45) {
    html = c.pick(TABLES);
  } else {
    const element = randomElement(c);
    // A browser also takes sizes without a unit in there.
    for (const one of element.querySelectorAll('svg *, svg'))
      one.removeAttribute('style');
    const sheet = c.is(0.3) ? randomSheet(c) : '';
    if (sheet)
      for (const one of element.querySelectorAll('[style]'))
        if (staysOpen(one.style)) one.removeAttribute('style');
    html =
      sheet +
      element.innerHTML.replace(/\u00a0|&nbsp;/g, () =>
        c.pick([
          '&nbsp;',
          '<span>&nbsp;</span>',
          '<span class="Apple-converted-space">&nbsp;</span>',
        ])
      );
  }
  return c.pick(ENDS)(html);
}
/** What a browser reads in the HTML that our code asks it for. */
function readByBrowser(html) {
  const { body } = document.implementation.createHTMLDocument('title');
  body.innerHTML = html;
  return written(nodesIn(body));
}
export function paste(c, ask) {
  const doc = randomDocument(c);
  const at = randomPlace(c, doc);
  const html = c.is(0.7) ? randomHtml(c) : '';
  const text = c.is(0.5) ? c.some(() => c.pick(WORDS), 1, 0.7).join('') : '';
  const plain = c.is(0.2);
  const question = { ask: 'paste', doc, at, html, text, plain };
  // The HTML is read by the browser or by our code.
  if (html && c.is(0.5))
    question.nodes = readByBrowser(ask({ ask: 'source', html }));
  const ours = ask(question);
  let slice;
  try {
    slice = parseFromClipboard(view, text, html, plain, doc.resolve(at));
  } catch {
    // Some nodes that don't belong together are too much for the original. Then ours only has to answer.
    return;
  }
  equal(ours, slice ? JSON.stringify(slice) : 'nothing', question);
}
