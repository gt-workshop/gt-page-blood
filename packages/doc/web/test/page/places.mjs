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
/** The selection of the page as two ways. */
export function selected(around) {
  const { anchorNode, anchorOffset, focusNode, focusOffset } =
    document.getSelection();
  return `${path(around, anchorNode, anchorOffset)} to ${path(around, focusNode, focusOffset)}`;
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
