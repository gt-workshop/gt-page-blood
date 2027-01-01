// Places in the page as text, so that those of two views can be compared.

/** The way from an element to a place inside of it: the index at every step, and the offset at the end. */
export function path(around, node, offset) {
  if (!node) return 'nowhere';
  if (!around.contains(node)) return 'outside';
  const steps = [offset];
  for (let at = node; at !== around; at = at.parentNode)
    steps.unshift([...at.parentNode.childNodes].indexOf(at));
  return steps.join('/');
}
/** The selection of the page as two ways. With `isLoose`, a place right behind a text is the end of that text. */
export function selected(around, isLoose) {
  const { anchorNode, anchorOffset, focusNode, focusOffset } =
    document.getSelection();
  const way = (node, offset) => {
    const before = isLoose ? node?.childNodes[offset - 1] : null;
    return before?.nodeType === Node.TEXT_NODE
      ? path(around, before, before.length)
      : path(around, node, offset);
  };
  return `${way(anchorNode, anchorOffset)} to ${way(focusNode, focusOffset)}`;
}
/** The node in an element with a number, when they are counted from the start. */
export function nodeIn(around, index) {
  const walker = document.createTreeWalker(around);
  for (let i = 0; i < index; i++) walker.nextNode();
  return walker.currentNode;
}
export function countNodes(around) {
  const walker = document.createTreeWalker(around);
  let count = 1;
  while (walker.nextNode()) count++;
  return count;
}
