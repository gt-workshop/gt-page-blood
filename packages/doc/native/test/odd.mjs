// What Chrome does oddly with some keys in rare places. Ours does something else there on purpose, so that somebody who
// presses keys at random leaves them out. Each of these has its reason, and all others have to do the same as in Chrome.
import { schema, state } from '../../test/original.mjs';

const isPicture = (node) => node?.type.name === 'google_image';
const isComponent = (node) => node?.type.name === 'mdx_span';

/** In front of a component that starts a line. */
const isBeforeStart = ({ nodeBefore, nodeAfter }) =>
  isComponent(nodeAfter) &&
  (!nodeBefore || (!nodeBefore.isText && !isComponent(nodeBefore)));
/** Whether the first thing in a document is the text of a block, and not a picture, a rule or the controls of a component. */
const startsWithText = (node) =>
  node.isTextblock ||
  (node.type.name !== 'mdx_component' &&
    node.childCount > 0 &&
    startsWithText(node.firstChild));

const textOf = (node) =>
  node.textBetween(0, node.content.size, '\ufffc', '\ufffc');
/** Both nodes that each end of what is selected is between. */
const beside = ({ $from, $to }) =>
  [$from, $to]
    .flatMap(({ nodeBefore, nodeAfter }) => [nodeBefore, nodeAfter])
    .filter(Boolean);

const ODD = [
  // Where Control-K joins two blocks, Chrome loses pictures, gives the text that comes along the size that it had, and makes
  // a space of each end of a line in it. Where the second one is in another component or list item, ProseMirror reads more of
  // the page again and loses such things there, too. And Chrome has rules of its own for what is left of several blocks that
  // are selected. Ours joins them as Backspace does.
  (key, { $from, $to, empty }, doc) => {
    if (key !== 'Control+k') return false;
    if (!$from.sameParent($to) || !$from.parent.isTextblock) return true;
    if (!empty || $to.parentOffset < $to.parent.content.size) return false;
    const next = doc.resolve($to.after()).nodeAfter;
    if (!next) return $to.depth > 1;
    if (next.type.name === 'horizontal_rule') return false;
    return !next.sameMarkup($to.parent) || /[\n\ufffc]/.test(textOf(next));
  },
  // In front of the controls of a component that starts a line, Chrome doesn't know that line. Its keys for both ends of a
  // line lead to the end of the document or into the line above.
  (key, { $from, $to }) =>
    /^(Home|End|(Meta|Control)\+(Shift\+)?Arrow(Left|Right))$/.test(key) &&
    (isBeforeStart($from) || isBeforeStart($to)),
  // Chrome has no place before what comes first if that isn't text. With it selected as a whole, its keys do nothing, or
  // select something else although nothing moves.
  (key, { from, jsonID }, doc) =>
    jsonID !== 'text' && from === 0 && !startsWithText(doc),
  // Beside a picture in the text that has marks of its own, Chrome has no cursor.
  (key, selected) =>
    beside(selected).some((node) => isPicture(node) && node.marks.length > 0),
  // Beside any other, the cursor is as high as the letters or as the line, depending on how it came there, and a page can end
  // a line earlier for it.
  (key, selected) =>
    /PageUp|PageDown|^Control\+(Shift\+)?v$/.test(key) &&
    beside(selected).some(isPicture),
  // Option with Up only goes to the other side of a picture, and not to the start of the paragraph.
  (key, { $from }) => key === 'Alt+ArrowUp' && isPicture($from.nodeBefore),
  // From what is selected right behind a picture, Up stays in the same line if a component comes first. No document of
  // somebody has both.
  (key, { $from, empty }) =>
    key === 'ArrowUp' &&
    !empty &&
    isPicture($from.nodeBefore) &&
    isComponent($from.nodeAfter),
  // Option with Page Up does nothing when a picture is selected that comes right after another one.
  (key, { $from, node }) =>
    key === 'Alt+PageUp' && node?.isLeaf && $from.nodeBefore?.isLeaf,
  // When somebody types over the start of a text that has a line through or below it and other marks, Chrome takes the
  // marks away from what is left.
  (key, { $from, $to, empty }) =>
    key.length === 1 &&
    !empty &&
    $from.textOffset === 0 &&
    $to.textOffset > 0 &&
    $to.nodeAfter.marks.length > 1 &&
    $to.nodeAfter.marks.some(({ type }) =>
      /^(strike|underline)$/.test(type.name)
    ),
  // A space typed over everything in a code block is gone again right away.
  (key, { $from, $to, empty }) =>
    key === ' ' &&
    !empty &&
    $from.sameParent($to) &&
    $from.parent.type.spec.code &&
    $to.pos - $from.pos === $from.parent.content.size,
  // Where Control-T swaps two bold letters, the cursor goes to the end of the bold text, and at the end of a link they aren't
  // in it any more.
  (key, selected) =>
    key === 'Control+t' && beside(selected).some((n) => n.marks.length > 0),
  // When Control-H deletes one of two equal letters, ProseMirror takes the second one for it, which can be at the end of a
  // comment or link. Text that is typed next isn't in that then.
  (key, { $from: { nodeBefore, nodeAfter }, empty }) =>
    key === 'Control+h' &&
    empty &&
    nodeBefore?.isText &&
    nodeAfter?.isText &&
    nodeBefore.text.at(-1) === nodeAfter.text[0],
];

/** Whether a key does something odd where this is selected. */
export function isOdd(key, { doc, selection }) {
  const all = schema.nodeFromJSON(doc);
  const selected = state.Selection.fromJSON(all, selection);
  return ODD.some((isIt) => isIt(key, selected, all));
}
