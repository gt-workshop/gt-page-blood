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
  /**
   * What is shown of the lines of a text. Chrome says twice where one is that ends with dots: first with all of its
   * letters, and then with those that are left. What comes after them in the line, such as words that run the other way, has
   * a place too.
   */
  const shownOf = (rects) => {
    const cut = rects.findIndex((rect, i) => {
      const whole = rects[i - 1];
      return (
        whole?.top === rect.top &&
        rect.width > 0 &&
        rect.left >= whole.left &&
        rect.right <= whole.right
      );
    });
    if (cut < 0) return rects;
    const isShown = ({ top }, i) =>
      i !== cut - 1 && (i <= cut || top !== rects[cut].top);
    return rects.filter(isShown);
  };
  /** What comes after the last line that a passage may have has a place too. Its first line can reach into the padding. */
  const endOf = (node) => {
    const style = getComputedStyle(node);
    return style.webkitLineClamp === 'none'
      ? undefined
      : node.getBoundingClientRect().bottom -
          parseFloat(style.borderBottomWidth) -
          parseFloat(style.paddingBottom);
  };
  function visit(node, depth, isHidden = false, end = Infinity) {
    if (node.nodeType === Node.TEXT_NODE) {
      if (!node.data) return;
      const range = document.createRange();
      range.selectNodeContents(node);
      const lines = [...range.getClientRects()].filter(({ top }) => top < end);
      const rect = isHidden ? undefined : around(shownOf(lines));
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
          isHidden || (hides(node) && child.localName !== 'summary'),
          endOf(node) ?? end
        );
  }
  const root = document.querySelector('#root');
  for (const child of document.body.childNodes)
    if (child === root) for (const own of root.childNodes) visit(own, 0);
    else visit(child, 0);
  return out;
}
