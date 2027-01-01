// The original's pictures that somebody drags, in a window that is made up. See layout.mjs.
import { imageDrag } from '../../../../../apps/page/src/editor/imageDrag.ts';
import { state } from '../../../../doc/test/original.mjs';

const { EditorState } = state;

globalThis.HTMLElement = class {
  style = {};
  dataset = {};
  heard = {};
  constructor(box) {
    this.box = box;
  }
  getBoundingClientRect() {
    return this.box;
  }
  addEventListener(name, hear) {
    this.heard[name] = hear;
  }
  setPointerCapture() {}
  remove() {}
};
globalThis.HTMLImageElement = class extends HTMLElement {};
globalThis.getComputedStyle = ({ scrolls }) => ({
  overflowY: scrolls ? 'auto' : 'visible',
});
// Nothing scrolls here by itself.
globalThis.requestAnimationFrame = globalThis.cancelAnimationFrame = () => {};
globalThis.window = { addEventListener() {} };

const pixels = (length) => Number(/^(.*)px$/.exec(length)[1]);

/**
 * Drags the image at a position over some points and drops it. Gives what the page asked for and showed at each point, as
 * far as an image could land there, and the edit if there is one.
 */
export function drag(layout, doc, from, points) {
  const shown = [];
  globalThis.document = {
    createElement: (tag) =>
      tag === 'img' ? new HTMLImageElement() : new HTMLElement(),
    body: { append: (...nodes) => shown.push(...nodes) },
  };
  const image = new HTMLImageElement(layout.boxes.get(from) ?? layout.paper);
  let asked;
  let edit;
  const view = {
    state: EditorState.create({ doc }),
    editable: true,
    dom: Object.assign(new HTMLElement(layout.paper), {
      parentElement: Object.assign(new HTMLElement(layout.window), {
        scrolls: true,
      }),
    }),
    posAtDOM: () => from,
    nodeDOM: (pos) =>
      pos === from
        ? image
        : layout.boxes.has(pos)
          ? new HTMLElement(layout.boxes.get(pos))
          : null,
    posAtCoords: (at) =>
      (asked = { at: [at.left, at.top], hit: layout.hit(at) }).hit,
    focus() {},
    dispatch: (tr) => (edit = tr),
  };
  const press = {
    target: image,
    button: 0,
    isPrimary: true,
    pointerId: 1,
    clientX: -1000,
    clientY: -1000,
  };
  imageDrag().props.handleDOMEvents.pointerdown(view, press);
  const steps = [];
  const go = (name, { x, y }) => {
    asked = undefined;
    image.heard[name]({ pointerId: 1, clientX: x, clientY: y });
    const line = shown[1];
    const [left, top] = line.hidden
      ? []
      : line.style.translate.split(' ').map(pixels);
    steps.push({
      x,
      y,
      asked,
      line: line.hidden ? null : [left, top, pixels(line.style.width)],
    });
  };
  for (const point of points) go('pointermove', point);
  go('pointerup', points.at(-1));
  return { steps, edit };
}
