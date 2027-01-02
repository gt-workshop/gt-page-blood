// Where the lines of a document are in the page, and every place for the cursor in them.

const clusters = new Intl.Segmenter('en', { granularity: 'grapheme' });
const range = document.createRange();
export const plain = ({ left, top, right, bottom }) => ({
  left,
  top,
  right,
  bottom,
});

/** The lines of one textblock. */
class Lines {
  constructor(start) {
    this.start = start;
    this.lines = [];
    this.isOver = true;
  }
  /**
   * The line for something at a place. It is the next one when that is below the one before. Letters say how high a line
   * with them is, and have about half of what is left of that above them.
   */
  lineFor(rect, pos, height) {
    const last = this.lines.at(-1);
    // What has no height stands on the line.
    const isInLast =
      !this.isOver &&
      rect.top < last.bottom + (rect.top === rect.bottom ? 1 : -2);
    const line = isInLast
      ? last
      : { from: pos, to: pos, top: rect.top, bottom: rect.bottom, runs: [] };
    if (!isInLast) this.lines.push(line);
    this.isOver = false;
    const top = height
      ? rect.top - Math.floor((height - rect.bottom + rect.top) / 2)
      : rect.top;
    line.top = Math.min(line.top, top);
    line.bottom = Math.max(line.bottom, height ? top + height : rect.bottom);
    return line;
  }
  add(rect, run, height) {
    const line = this.lineFor(rect, run.from, height);
    line.to = run.to;
    line.runs.push({ ...plain(rect), ...run });
  }
  /** One cluster of a text, which ends at `x`. Every text has a run of its own, because Chrome rounds where it starts. */
  addCluster(rect, from, to, height, x, isFirst) {
    const line = this.lineFor(rect, from, height);
    line.to = to;
    const last = line.runs.at(-1);
    const stop = { pos: to, x };
    if (
      !isFirst &&
      last &&
      !last.fixed &&
      last.stops &&
      last.to === from &&
      last.top === rect.top &&
      Math.abs(last.right - rect.left) < 0.1
    ) {
      last.to = to;
      last.right = rect.right;
      last.stops.push(stop);
    } else
      line.runs.push({
        ...plain(rect),
        from,
        to,
        stops: [{ pos: from, x: rect.left }, stop],
      });
  }
  /** What ends a line: the cursor can be before it, which is the same place as the end of a text there. */
  addBreak(rect, pos, height, x = rect.left) {
    const last = this.isOver ? undefined : this.lines.at(-1).runs.at(-1);
    const end = last?.stops?.at(-1);
    if (end?.pos === pos) end.x = x;
    this.add(
      { ...plain(rect), right: rect.left },
      { from: pos, to: pos, stops: [{ pos, x }] },
      height
    );
    this.isOver = true;
  }
  /** Whether the line has text before a position. */
  hasTextBefore(pos) {
    return (
      !this.isOver &&
      this.lines
        .at(-1)
        .runs.some((r) => r.from < pos && r.stops && r.right > r.left)
    );
  }
}

const lineHeight = (element) =>
  Number.parseFloat(getComputedStyle(element).lineHeight);
/** Where a letter ends. Chrome says its right side in 64ths of a pixel, rounded up, and the place behind it rounded down. */
function endOf(node, offset, { right, top }) {
  range.setStart(node, offset);
  range.collapse(true);
  const behind = [...range.getClientRects()].find((r) => r.top === top);
  return behind ? (behind.left + right) / 2 : right;
}
function addText(lines, node, pos) {
  const height = lineHeight(node.parentElement);
  let start = 0;
  for (const { segment, index } of clusters.segment(node.data)) {
    range.setStart(node, index);
    range.setEnd(node, index + segment.length);
    const rects = [...range.getClientRects()];
    const rect = rects.find((r) => r.width > 0) ?? rects.at(-1);
    if (!rect) continue;
    const at = pos + index;
    if (segment === '\n') {
      // Where only spaces are before it in the line, Chrome has the cursor half a pixel further to the right.
      const isAlone =
        /^ *$/.test(node.data.slice(start, index)) &&
        !lines.hasTextBefore(pos + start);
      const { left } = rects[0];
      lines.addBreak(rects[0], at, height, isAlone ? left + 0.5 : left);
      start = index + 1;
    } else {
      const x = endOf(node, index + segment.length, rect);
      lines.addCluster(rect, at, at + segment.length, height, x, !index);
    }
  }
}
/** Adds everything in an element that is in the lines of a textblock. */
function addAll(view, lines, element) {
  for (const node of element.childNodes) {
    if (node.nodeType === 3) addText(lines, node, view.posAtDOM(node, 0));
    else if (node.classList.contains('ProseMirror-separator')) {
      const rect = node.getBoundingClientRect();
      const pos = view.posAtDOM(
        node.parentNode,
        [...node.parentNode.childNodes].indexOf(node)
      );
      lines.add(rect, { from: pos, to: pos, stops: [{ pos, x: rect.left }] });
    } else if (node.nodeName === 'BR') {
      const isHack = node.classList.contains('ProseMirror-trailingBreak');
      const pos = isHack
        ? lines.end
        : view.posAtDOM(
            node.parentNode,
            [...node.parentNode.childNodes].indexOf(node)
          );
      const height = lineHeight(node.parentElement);
      lines.addBreak(node.getBoundingClientRect(), pos, height);
    } else if (node.classList.contains('jsx-inline')) {
      const from = node.pmViewDesc.posBefore;
      const bar = node.firstChild;
      const body = node.lastChild;
      lines.add(
        bar.getBoundingClientRect(),
        {
          from,
          to: from + 1,
          fixed: true,
          isBeside: body.firstChild?.nodeName === 'BR',
          hasWords: true,
        },
        lineHeight(bar)
      );
      if (body.hasChildNodes()) addAll(view, lines, body);
      else {
        // Nobody can click into it, but the cursor can be there.
        const { left, top, bottom } = body.getBoundingClientRect();
        const pos = from + 1;
        lines.add(
          { left, top, right: left, bottom },
          { from: pos, to: pos, fixed: true, stops: [{ pos, x: left }] }
        );
      }
    } else if (node.contentEditable === 'false') {
      const { posBefore, posAfter } = node.pmViewDesc;
      // The cursor behind it is in the text there, or else beside it.
      const isBeside = !view.state.doc.resolve(posAfter).nodeAfter?.isText;
      lines.add(node.getBoundingClientRect(), {
        from: posBefore,
        to: posAfter,
        fixed: true,
        isBeside,
      });
    } else addAll(view, lines, node);
  }
}

/** All lines of the document that can be seen, and the boxes of its blocks. */
export function texts(view) {
  const found = { texts: [], boxes: [] };
  view.state.doc.descendants((node, pos) => {
    if (!node.isBlock) return false;
    const dom = view.nodeDOM(pos);
    if (!dom.checkVisibility()) return false;
    found.boxes.push({
      ...plain(dom.getBoundingClientRect()),
      from: pos,
      to: pos + node.nodeSize,
    });
    if (!node.isTextblock) return true;
    const lines = new Lines(pos + 1);
    lines.end = pos + 1 + node.content.size;
    addAll(view, lines, dom.pmViewDesc.contentDOM);
    const { left, right } = dom.getBoundingClientRect();
    found.texts.push({ start: lines.start, left, right, lines: lines.lines });
    return false;
  });
  return found;
}
