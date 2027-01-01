// Where the lines of a document are in the page, and every place for the cursor in them.

const clusters = new Intl.Segmenter('en', { granularity: 'grapheme' });
const range = document.createRange();
const plain = ({ left, top, right, bottom }) => ({ left, top, right, bottom });

/** The lines of one textblock. */
class Lines {
  constructor(start) {
    this.start = start;
    this.lines = [];
    this.isOver = true;
  }
  /** The line for something at a place. It is the next one when that is below the one before. */
  lineFor(rect, pos) {
    const last = this.lines.at(-1);
    // What has no height stands on the line.
    const isInLast =
      !this.isOver &&
      rect.top < last.bottom + (rect.top === rect.bottom ? 1 : -2);
    if (isInLast) return last;
    const line = { from: pos, to: pos, bottom: rect.bottom, runs: [] };
    this.lines.push(line);
    this.isOver = false;
    return line;
  }
  add(rect, run) {
    const line = this.lineFor(rect, run.from);
    line.bottom = Math.max(line.bottom, rect.bottom);
    line.to = run.to;
    line.runs.push({ ...plain(rect), ...run });
  }
  /** One cluster of a text. */
  addCluster(rect, from, to) {
    const line = this.lineFor(rect, from);
    line.bottom = Math.max(line.bottom, rect.bottom);
    line.to = to;
    const last = line.runs.at(-1);
    const stop = { pos: to, x: rect.right };
    if (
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
  /** What ends a line: the cursor can be before it. */
  addBreak(rect, pos) {
    this.add(
      { ...plain(rect), right: rect.left },
      { from: pos, to: pos, stops: [{ pos, x: rect.left }] }
    );
    this.isOver = true;
  }
}

function addText(lines, node, pos) {
  for (const { segment, index } of clusters.segment(node.data)) {
    range.setStart(node, index);
    range.setEnd(node, index + segment.length);
    const rects = [...range.getClientRects()];
    const rect = rects.find((r) => r.width > 0) ?? rects.at(-1);
    if (!rect) continue;
    if (segment === '\n') lines.addBreak(rects[0], pos + index);
    else lines.addCluster(rect, pos + index, pos + index + segment.length);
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
      lines.addBreak(node.getBoundingClientRect(), pos);
    } else if (node.classList.contains('jsx-inline')) {
      const from = node.pmViewDesc.posBefore;
      lines.add(node.firstChild.getBoundingClientRect(), {
        from,
        to: from + 1,
        fixed: true,
      });
      const body = node.lastChild;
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
      lines.add(node.getBoundingClientRect(), {
        from: posBefore,
        to: posAfter,
        fixed: true,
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
