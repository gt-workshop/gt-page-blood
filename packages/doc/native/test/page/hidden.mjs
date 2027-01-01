// Components that somebody has closed, and tabs that aren't open.

/** Closes a component by chance, or hides it as a whole. */
export function veil(c, dom) {
  const way = c.next();
  if (way < 0.3) dom.dataset.closed = '';
  else if (way < 0.45) dom.hidden = true;
}
/** Opens everything around a place of the page. */
export function reveal(node) {
  let at = node.nodeType === 1 ? node : node.parentElement;
  while ((at = at?.closest('.jsx-block'))) {
    delete at.dataset.closed;
    at.hidden = false;
    at = at.parentElement;
  }
}
/** What nobody can see of a document. */
export function hidden(view) {
  const found = [];
  view.state.doc.descendants((node, pos) => {
    if (node.type.name !== 'mdx_component') return !node.isTextblock;
    const [dom, to] = [view.nodeDOM(pos), pos + node.nodeSize];
    const isClosed = 'closed' in dom.dataset;
    if (dom.hidden) found.push({ from: pos, to });
    else if (isClosed && node.childCount)
      found.push({ from: pos + 1, to: to - 1 });
    return !dom.hidden && !isClosed;
  });
  return found;
}
