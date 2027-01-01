// What Chrome does oddly with some keys in rare places. Ours does something else there on purpose, so that somebody who
// presses keys at random leaves them out. Each of these has its reason, and all others have to do the same as in Chrome.
import { schema, state } from '../../test/original.mjs';

const isPicture = (node) => node?.type.name === 'google_image';
const isComponent = (node) => node?.type.name === 'mdx_span';
const isBreak = (node) => node?.type.name === 'hard_break';
const textOf = (node) =>
  node.textBetween(0, node.content.size, '\ufffc', '\ufffc');
/** Both nodes that each end of what is selected is between. */
const beside = ({ $from, $to }) =>
  [$from, $to]
    .flatMap(({ nodeBefore, nodeAfter }) => [nodeBefore, nodeAfter])
    .filter(Boolean);
/** The textblock that a position is in, which can be in a component there. */
const blockOf = ($pos) => $pos.node(depthOf($pos));
const depthOf = ($pos) => {
  let depth = $pos.depth;
  while (isComponent($pos.node(depth))) depth--;
  return depth;
};
/** Whether the first thing in a document is the text of a block, and not a picture, a rule or the controls of a component. */
const startsWithText = (node) =>
  node.isTextblock
    ? !isComponent(node.firstChild)
    : node.type.name !== 'mdx_component' &&
      node.childCount > 0 &&
      startsWithText(node.firstChild);

/** Whether a text starts in front of a position. */
const hasTextBefore = (doc, pos) => {
  let found = false;
  doc.nodesBetween(0, pos, (node) => {
    if (node.isTextblock) found = true;
  });
  return found;
};

/** In front of a component that starts a line, or at the start of its text. */
const startsLine = ($pos) => {
  const { parent, parentOffset, doc } = $pos;
  const isInside = isComponent(parent) && !parentOffset;
  const at = isInside ? doc.resolve($pos.before()) : $pos;
  const { nodeBefore, nodeAfter } = at;
  return (
    isComponent(nodeAfter) &&
    (!nodeBefore || isBreak(nodeBefore) || nodeBefore.text?.endsWith('\n'))
  );
};
/** Whether all of a component's text is selected, which can be none. */
const isWhole = ({ $from, $to }) =>
  isComponent($from.parent) &&
  $from.sameParent($to) &&
  !$from.parentOffset &&
  $to.parentOffset === $to.parent.content.size;
const isEmpty = (node) => isComponent(node) && !node.childCount;
/** Whether a component in a block has a line break at its start or its end. */
const hasBreakAtEdge = (block) => {
  let found = false;
  block.descendants((node) => {
    if (isComponent(node) && [node.firstChild, node.lastChild].some(isBreak))
      found = true;
  });
  return found;
};
const hasCells = (table) => {
  let found = false;
  table.descendants((node) => {
    if (node.type.name === 'google_cell') found = true;
  });
  return found;
};
const deletes = (key) => /(Backspace|Delete)$|^Control\+[dhk]$/.test(key);
const isPage = (key) => /PageUp|PageDown|^Control\+(Shift\+)?v$/.test(key);
/** Whether a key goes line by line, which those for a paragraph or a page do as well. */
const goesByLines = (key) =>
  isPage(key) ||
  /^((Alt\+)?(Shift\+)?Arrow(Up|Down)|Control\+(Shift\+)?[np])$/.test(key);
/** The letters that Control-T swaps: one on each side, or at the end of a line both before the cursor. */
const swapped = ({ $from }) => {
  const { nodeBefore, nodeAfter, parent, parentOffset } = $from;
  const isOne = nodeBefore?.isText && [...nodeBefore.text].length === 1;
  const at = isOne ? parentOffset - nodeBefore.nodeSize : 0;
  return [nodeBefore, nodeAfter, at ? parent.childBefore(at).node : null];
};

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
    if (next.type.name === 'horizontal_rule') return !$to.parentOffset;
    return (
      !next.sameMarkup($to.parent) ||
      /[\n\ufffc]/.test(textOf($to.parent) + textOf(next))
    );
  },
  // In front of a component that starts a line, Chrome doesn't know that line. Its keys for both ends of a line lead to the
  // end of the document or into the line above, and Control-K only goes into the component.
  (key, { $from, $to }) =>
    /^(Home|End|(Meta|Control)\+(Shift\+)?Arrow(Left|Right)|Meta\+Backspace|Control\+k)$/.test(
      key
    ) &&
    (startsLine($from) || startsLine($to)),
  // ProseMirror hides a picture in front of a break that starts a text or comes right after another one. Where what is selected
  // begins there, Chrome doesn't know the line either, and Command-Right leads to the end of the document.
  (key, { $from, anchor, head }) =>
    /^(Meta|Control)\+ArrowRight$/.test(key) &&
    anchor < head &&
    isBreak($from.nodeAfter) &&
    (!$from.parentOffset || isBreak($from.nodeBefore)),
  // Chrome has no place before what comes first if that isn't text. With it selected as a whole, or something else before the
  // first text, its keys do nothing, or select something else although nothing moves.
  (key, { from, jsonID }, doc) =>
    jsonID !== 'text' && !startsWithText(doc) && !hasTextBefore(doc, from),
  // Beside a picture in the text that has marks of its own, Chrome has no cursor.
  (key, selected) =>
    beside(selected).some((node) => isPicture(node) && node.marks.length > 0),
  // Beside any other, the cursor is as high as the letters or as the line, depending on how it came there, and a page can end
  // a line earlier for it.
  (key, selected) => isPage(key) && beside(selected).some(isPicture),
  // Where a picture is alone in a line, Chrome doesn't always find that line. It goes to the end of the document then, and a
  // page ends above it.
  (key, { $from, $to }, doc, texts) => {
    if (!goesByLines(key)) return false;
    const starts = [$from, $to].map((at) => at.start(depthOf(at)));
    return texts.some(
      ({ start, lines }) =>
        (isPage(key) || starts.includes(start)) &&
        lines.some(
          ({ runs }) => runs.length === 1 && isPicture(doc.nodeAt(runs[0].from))
        )
    );
  },
  // Behind a line end that is the last of a text, ProseMirror selects the place again if a decoration ends there, too. Chrome
  // forgets its place in the line then.
  (key, { $head }, doc, texts, decorated) =>
    goesByLines(key) &&
    !$head.nodeAfter &&
    Boolean($head.nodeBefore?.text?.endsWith('\n')) &&
    decorated.some(({ to }) => to === $head.pos),
  // An object of Google without any words, which is only in documents made at random, takes no room. Where it starts a line,
  // its end does so too for Chrome, and Down stays there.
  (key, { node }) =>
    goesByLines(key) &&
    node?.type.name === 'google_object' &&
    !node.attrs.label,
  // With a whole cell, row or rule selected, or everything in a document that starts or ends with a table, Chrome doesn't know
  // the line either. Its keys for both ends of a line on Windows and Linux lead into the text before it or behind it.
  (key, { node, jsonID }, doc) =>
    /^(Shift\+)?(Home|End)$/.test(key) &&
    (/^(google_(cell|row)|horizontal_rule)$/.test(node?.type.name) ||
      (jsonID === 'all' &&
        [doc.firstChild, doc.lastChild].some(
          ({ type }) => type.name === 'google_table'
        ))),
  // A table without any cell is only in documents made at random. With Shift, Chrome starts from the text before it on systems
  // that know where a selection began.
  (key, { node }) => node?.type.name === 'google_table' && !hasCells(node),
  // ProseMirror hides a picture in front of a break that is all of a block. Where the break has a mark, Chrome has a place on
  // each side of where that starts, and a key for the next word can lead from one to the other.
  (key, { $head }) =>
    /^(Alt|Control)\+ArrowRight$/.test(key) &&
    !$head.parentOffset &&
    $head.parent.childCount === 1 &&
    isBreak($head.nodeAfter) &&
    $head.nodeAfter.marks.length > 0,
  // Option with Up only goes to the other side of a picture, and not to the start of the paragraph.
  (key, { $from }) => key === 'Alt+ArrowUp' && isPicture($from.nodeBefore),
  // Option with Page Up does nothing when a picture is selected that comes right after another one. In a document that doesn't
  // start with text, it goes to the words above the document.
  (key, { $from, node }, doc) =>
    (key === 'Alt+PageUp' && node?.isLeaf && $from.nodeBefore?.isLeaf) ||
    (/^Alt\+(Shift\+)?PageUp$/.test(key) && !startsWithText(doc)),

  // Behind a line break at the end of a component, the cursor is in it for some keys and behind it for others. So it is in
  // front of one that starts with a break.
  (key, { $from, $to }) =>
    [$from, $to].some((at) => hasBreakAtEdge(blockOf(at))),
  // Nobody can see the place in a component that has no text, so that only a program puts the cursor there. Where the
  // component is all of a paragraph, a page goes from there to the end of the document.
  (key, { $from, $to }) =>
    [$from, $to].some((at) => {
      const block = blockOf(at);
      const isAlone = isEmpty(block.firstChild) && block.childCount === 1;
      return isEmpty(at.parent) || (isAlone && /Page|^Control\+v$/.test(key));
    }),
  // What is selected up to the end of a text with such a component there ends right behind its controls if Chrome has put the
  // end there. So the lines above and below are entered a little further to the left.
  (key, { $from, $to, empty }) =>
    !empty &&
    goesByLines(key) &&
    [$from, $to].some((at) => isEmpty(at.nodeBefore) && !at.nodeAfter),
  // Where nothing of a document can be seen, which the app never lets happen, Chrome writes into a new paragraph before it.
  (key, { $from }, doc, texts) =>
    key.length === 1 && !texts.length && blockOf($from).isTextblock,
  // Chrome loses what somebody types in front of a component that starts a line, and a space over all of a component's text.
  // A space over what comes right behind one gets a component of its own.
  (key, selected) => {
    const { $from, empty } = selected;
    if (key.length > 1) return false;
    if (empty) return startsLine($from) && Boolean($from.nodeBefore);
    return key === ' ' && (isWhole(selected) || isComponent($from.nodeBefore));
  },
  // Chrome takes a component apart when its last letter goes, or its last word with Option and Delete. ProseMirror puts that
  // back then, in most cases with the text in it.
  (key, { $from, empty }, doc) => {
    if (!empty || !deletes(key)) return false;
    const { parent, parentOffset, nodeAfter } = $from;
    const next =
      nodeAfter || !isComponent(parent)
        ? nodeAfter
        : doc.resolve($from.after()).nodeAfter;
    if (key === 'Alt+Delete' && isComponent(next)) return true;
    if (!isComponent(parent)) return false;
    const isWord = !parentOffset && !/\s/.test(textOf(parent));
    return parent.content.size === 1 || (key === 'Alt+Delete' && isWord);
  },
  // When a paragraph that starts with a component is joined to the one before, ProseMirror reads the words of the controls as
  // text. Behind a component at the end of a heading, text that comes there gets the size that it had.
  (key, { $from, empty }, doc) => {
    if (!empty || !deletes(key)) return false;
    const [depth, { parent, parentOffset }] = [depthOf($from), $from];
    if (/Backspace$|^Control\+h$/.test(key))
      return isComponent(parent) && $from.pos === $from.start(depth) + 1;
    const next = doc.resolve($from.after(depth)).nodeAfter;
    if (!isComponent(parent)) return isComponent(next?.firstChild);
    return (
      parentOffset === parent.content.size &&
      (isComponent(next?.firstChild) || blockOf($from).type.name === 'heading')
    );
  },
  // Between two components, Control-K only moves the cursor into the first one.
  (key, { $from }) =>
    key === 'Control+k' &&
    isComponent($from.nodeBefore) &&
    isComponent($from.nodeAfter),
  // Around a component in another one, Chrome leaves the cursor in different places after it has deleted something.
  (key, { $from }) =>
    deletes(key) &&
    isComponent($from.parent) &&
    ($from.depth > depthOf($from) + 1 || isComponent($from.nodeAfter)),
  // A word that begins in a component can go on behind it. When it goes, ProseMirror reads the whole paragraph again and makes
  // a space of each end of a line in it.
  (key, { $from }) =>
    key === 'Alt+Delete' &&
    isComponent($from.parent) &&
    textOf(blockOf($from)).includes('\n'),
  // Option with Backspace only moves the cursor when a component is selected that comes right after another one.
  (key, { $from: { nodeBefore }, node }) =>
    key === 'Alt+Backspace' &&
    [nodeBefore, node].every((n) => n?.type.name === 'mdx_component'),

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
  // What somebody types behind an end of a line is in the text that comes next, also if that is a link, or in none of the
  // marks around if nothing comes. Behind a component that ends with one it goes in there, and a space into a component of its
  // own. The end of the line becomes a space then.
  (key, { $from: { nodeBefore, nodeAfter, textOffset } }) => {
    const isBehind = isComponent(nodeBefore);
    const before = isBehind ? nodeBefore.lastChild : nodeBefore;
    return (
      key.length === 1 &&
      !textOffset &&
      Boolean(before?.text?.endsWith('\n')) &&
      (isBehind || [before, nodeAfter].some((node) => node?.marks.length > 0))
    );
  },
  // A space typed over everything in a code block is gone again right away.
  (key, { $from, $to, empty }) =>
    key === ' ' &&
    !empty &&
    $from.sameParent($to) &&
    $from.parent.type.spec.code &&
    $to.pos - $from.pos === $from.parent.content.size,
  // Where Control-T swaps two bold letters, the cursor goes to the end of the bold text, and at the end of a link they aren't
  // in it any more. If only one is bold, ProseMirror can read the whole document again and lose every end of a line in it.
  (key, selected) =>
    key === 'Control+t' && swapped(selected).some((n) => n?.marks.length > 0),
  // When Control-H deletes one of two equal letters, ProseMirror takes the second one for it, which can be at the end of a
  // comment or link. Text that is typed next isn't in that then.
  (key, { $from: { nodeBefore, nodeAfter }, empty }) =>
    key === 'Control+h' &&
    empty &&
    nodeBefore?.isText &&
    nodeAfter?.isText &&
    nodeBefore.text.at(-1) === nodeAfter.text[0],
];

/**
 * Whether a key does something odd where this is selected. `texts` are the lines of each text, as Chrome has them, and
 * `decorated` is where decorations are.
 */
export function isOdd(key, { doc, selection, texts, decorated }) {
  const all = schema.nodeFromJSON(doc);
  const selected = state.Selection.fromJSON(all, selection);
  return ODD.some((isIt) => isIt(key, selected, all, texts, decorated));
}
