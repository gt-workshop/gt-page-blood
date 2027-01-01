// Clipboards with something random on them, and events that bring one. The clipboard of the computer belongs to its user,
// so no test touches it.
import { Fragment, Slice } from 'prosemirror-model';
import { EditorView } from 'prosemirror-view';
import { schema } from 'app/editor/schema.ts';
import {
  randomDocument,
  randomRange,
  randomText,
} from '../../../test/random.mjs';

const nobody = { someProp: () => undefined, state: { schema } };
/** What the original puts on the clipboard for a piece of a random document. */
function copied(c) {
  const doc = randomDocument(c);
  const { dom, text } = EditorView.prototype.serializeForClipboard.call(
    nobody,
    doc.slice(...randomRange(c, doc), true)
  );
  return { html: dom.innerHTML, text };
}
const FOREIGN = [
  '<p>one</p><p>two</p>',
  '<b style="font-weight:normal;" id="docs-internal-guid-1"><p dir="ltr"><span style="font-weight:700">Google</span></p></b>',
  '<table><tr><td>a</td><td>b</td></tr></table>',
  '<td>only a cell</td>',
  '<ul><li>one<ul><li>inside</li></ul></li></ul>',
  '<a href="https://a.b">link</a><span>&nbsp;</span><i>x</i>',
  'just <em>text</em>',
  '<h1>Title</h1><pre>code\n  more</pre><hr>',
  '<img src="https://example.org/a.png" alt="A">',
  '<style>b { color: red }</style><b>styled</b>',
];
const LINES = [
  'one line',
  'one\ntwo',
  'one\r\n\r\ntwo\n',
  '\n',
  ' spaces  ',
  'https://a.b',
];
/** The formats on a random clipboard. */
export function randomClipboard(c) {
  const kind = c.next();
  if (kind < 0.35) {
    const { html, text } = copied(c);
    return { 'text/plain': text, 'text/html': html };
  }
  if (kind < 0.65)
    return {
      'text/plain': c.pick(LINES),
      'text/html': `<meta charset='utf-8'>${c.pick(FOREIGN)}`,
    };
  if (kind < 0.85)
    return { 'text/plain': c.is(0.5) ? c.pick(LINES) : randomText(c) };
  return c.is(0.3) ? {} : { 'text/uri-list': 'https://a.b/1\r\nhttps://a.b/2' };
}

function fill(transfer, formats) {
  for (const [name, text] of Object.entries(formats))
    transfer.setData(name, text);
  return transfer;
}
export const transferOf = (formats) => fill(new DataTransfer(), formats);
/** Sends an event with a clipboard of its own, and says what is on it then. */
function send(target, type, formats) {
  const event = new ClipboardEvent(type, {
    clipboardData: transferOf(formats),
    bubbles: true,
    cancelable: true,
  });
  const { clipboardData } = event;
  // Firefox gives the event an empty one instead.
  if (!clipboardData.types.length) fill(clipboardData, formats);
  target.dispatchEvent(event);
  return { event, now: inTransfer(clipboardData) };
}
const inTransfer = (transfer) =>
  Object.fromEntries(
    [...transfer.types].map((name) => [name, transfer.getData(name)])
  );
/**
 * HTML that says of a node around it whether it has the usual attributes. The original can only tell that for some, and
 * says what they are for the others.
 */
function withoutUsual(html) {
  const { body } = new DOMParser().parseFromString(html, 'text/html');
  const first = body.querySelector('[data-pm-slice]');
  const [, depth, around] =
    /^(.*?) (\[.*)$/.exec(first?.getAttribute('data-pm-slice')) ?? [];
  if (!around) return html;
  const names = JSON.parse(around);
  for (let i = 1; i < names.length; i += 2)
    if (
      JSON.stringify(names[i]) ===
      JSON.stringify(schema.nodes[names[i - 1]].defaultAttrs)
    )
      names[i] = null;
  return [html.replace(/data-pm-slice="[^"]*"/, 'data-pm-slice'), depth, names];
}
const withUsual = (formats) => ({
  ...formats,
  'text/html': withoutUsual(formats['text/html'] ?? ''),
});
/** Copies or cuts, and gives what is on the clipboard after that. */
export function copy(target, type) {
  const { event, now } = send(target, type, {
    'text/plain': 'what was there',
    'text/x-old': 'old',
  });
  return { isPrevented: event.defaultPrevented, now: withUsual(now) };
}
/** Pastes. When the view wants the browser to do it in an element that nobody sees, something gets there. */
export function paste(target, formats, html) {
  const { event } = send(target, 'paste', formats);
  const hidden = document.querySelector('[style*="-10000px"]');
  if (hidden?.localName === 'textarea')
    hidden.value = 'by the browser\nin lines';
  else if (hidden) hidden.innerHTML = html;
  return { isPrevented: event.defaultPrevented, hidden: hidden?.localName };
}
/** What a program makes of a slice that is copied, now and then. */
export const instead = () =>
  new Slice(
    Fragment.from(schema.node('paragraph', null, schema.text('instead'))),
    0,
    0
  );
export const randomForeign = (c) => c.pick(FOREIGN);
export const randomLines = (c) => c.pick(LINES);

/** What somebody has started to drag. */
export function dragged({ dataTransfer, defaultPrevented }) {
  const { effectAllowed } = dataTransfer;
  return JSON.stringify({
    isPrevented: defaultPrevented,
    effectAllowed,
    now: withUsual(inTransfer(dataTransfer)),
  });
}
/** Brings something from another window to a point of this one, and drops it there. */
export function dropFrom(formats, [clientX, clientY]) {
  const dataTransfer = transferOf(formats);
  const target = document.elementFromPoint(clientX, clientY) ?? document.body;
  return ['dragenter', 'dragover', 'drop'].map((type) => {
    const event = new DragEvent(type, {
      dataTransfer,
      clientX,
      clientY,
      bubbles: true,
      cancelable: true,
    });
    target.dispatchEvent(event);
    return event.defaultPrevented;
  });
}
