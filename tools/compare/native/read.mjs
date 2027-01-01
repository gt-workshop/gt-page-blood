// Runs in a page: says where each element and each text is, in the form in which the native window says it.
// Each line is how deep it is, its tag or nothing for a text, its class or the text, and its rectangle. At the end of an
// element is whether anything is drawn for itself, such as a border, and not only for what is in it.
export function read() {
  const out = [];
  const skipped =
    'script, style, template, noscript, link, meta, br.ProseMirror-trailingBreak, img.ProseMirror-separator';
  /** The smallest rectangle around all of them. */
  const around = (rects) => {
    const all = [...rects].filter(({ width, height }) => width || height);
    if (!all.length) return undefined;
    const left = Math.min(...all.map((rect) => rect.left));
    const top = Math.min(...all.map((rect) => rect.top));
    return [
      left,
      top,
      Math.max(...all.map((rect) => rect.right)) - left,
      Math.max(...all.map((rect) => rect.bottom)) - top,
    ];
  };
  const isClear = (color) => /[,/] ?0\)$/.test(color);
  const isDrawn = (node) => {
    const style = getComputedStyle(node);
    return (
      !isClear(style.backgroundColor) ||
      style.backgroundImage !== 'none' ||
      style.boxShadow !== 'none' ||
      ['Top', 'Right', 'Bottom', 'Left'].some(
        (side) =>
          parseFloat(style[`border${side}Width`]) &&
          !isClear(style[`border${side}Color`])
      )
    );
  };
  /** What a closed `details` holds has a place in Chrome too, though nobody can see it. */
  const hides = (node) => node.localName === 'details' && !node.open;
  function visit(node, depth, isHidden = false) {
    if (node.nodeType === Node.TEXT_NODE) {
      if (!node.data) return;
      const range = document.createRange();
      range.selectNodeContents(node);
      const rect = isHidden ? undefined : around(range.getClientRects());
      out.push([depth, '', node.data, rect]);
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE || node.matches(skipped)) return;
    const isThere = !isHidden && node.getClientRects().length > 0;
    const { x, y, width, height } = node.getBoundingClientRect();
    out.push([
      depth,
      node.localName,
      node.getAttribute('class') ?? '',
      isThere ? [x, y, width, height] : undefined,
      isThere && isDrawn(node),
    ]);
    if (node.localName !== 'svg')
      for (const child of node.childNodes)
        visit(
          child,
          depth + 1,
          isHidden || (hides(node) && child.localName !== 'summary')
        );
  }
  const root = document.querySelector('#root');
  for (const child of document.body.childNodes)
    if (child === root) for (const own of root.childNodes) visit(own, 0);
    else visit(child, 0);
  return out;
}
