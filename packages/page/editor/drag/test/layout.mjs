// Where the blocks of a document are in a window, which is made up: one below the other, with what is in them further in.
import { randomPosition } from '../../../../doc/test/random.mjs';

/** Browsers count in such parts of a pixel. */
const some = (c, most) => c.below(most * 64) / 64;
const boxOf = (left, top, width, height) => ({
  left,
  top,
  width,
  height,
  right: left + width,
  bottom: top + height,
});

export class Layout {
  /** The box of each block, by the position where the block starts. */
  boxes = new Map();

  constructor(c, doc) {
    this.chance = c;
    this.doc = doc;
    const [left, top, width] = [
      some(c, 400),
      some(c, 300) - 150,
      200 + some(c, 800),
    ];
    this.paper = boxOf(
      left,
      top,
      width,
      this.#place(doc, 0, left, top + some(c, 20), width) + some(c, 20) - top
    );
    // What scrolls around it: most of it can be seen.
    const from = c.is(0.6) ? top - some(c, 60) : top + some(c, 200);
    this.window = boxOf(0, from, left + width + some(c, 50), 60 + some(c, 700));
  }

  /** Puts what is in a node below each other, and says where that ends. `start` is the position of the first. */
  #place(node, start, left, top, width) {
    const c = this.chance;
    let end = top;
    node.forEach((child, offset) => {
      const at = start + offset;
      const from = end + some(c, 30);
      const isSmall = child.isTextblock || child.isLeaf;
      end = isSmall
        ? from + some(c, 60)
        : this.#place(
            child,
            at + 1,
            left + some(c, 30),
            from + some(c, 12),
            width - 40
          ) + some(c, 12);
      // Not all of them are equally wide, and a few have no element of their own.
      const inset = c.is(0.3) ? some(c, 40) : 0;
      if (child.isBlock && !c.is(0.04))
        this.boxes.set(
          at,
          boxOf(left + inset, from, width - 2 * inset, end - from)
        );
    });
    return end;
  }

  /** A point of the window, most often at a block. */
  point() {
    const { chance: c, paper, window } = this;
    const around =
      c.is(0.15) || !this.boxes.size
        ? c.pick([paper, window])
        : c.pick([...this.boxes.values()]);
    const at = (from, size) => from - 12 + some(c, Math.ceil(size) + 24);
    return {
      x: c.is(0.1) ? some(c, 1600) - 200 : at(around.left, around.width),
      y: at(around.top, around.height),
    };
  }

  /** The position that a browser gives for a point, and the innermost node that it is in, or -1. */
  hit({ left, top }) {
    const { chance: c, doc } = this;
    if (c.is(0.02)) return null;
    if (c.is(0.05))
      return {
        pos: randomPosition(c, doc),
        inside: c.pick([-1, ...this.boxes.keys()]),
      };
    let [node, start, inside] = [doc, 0, -1];
    for (;;) {
      let [next, gap] = [undefined, start];
      node.forEach((child, offset) => {
        const box = this.boxes.get(start + offset);
        if (box && top > box.bottom) gap = start + offset + child.nodeSize;
        if (box && top >= box.top && top <= box.bottom)
          next = [child, start + offset, box];
      });
      if (!next) return { pos: gap, inside };
      const [child, at, box] = next;
      inside = at;
      if (child.isLeaf)
        return {
          pos:
            left + top > box.left + (box.top + box.bottom) / 2
              ? at + child.nodeSize
              : at,
          inside,
        };
      if (child.isTextblock)
        return { pos: at + 1 + randomPosition(c, child), inside };
      [node, start] = [child, at + 1];
    }
  }
}
