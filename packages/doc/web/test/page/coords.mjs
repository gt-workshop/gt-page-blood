// Where random documents are in the window, which positions are at its points, and what scrolls.
import { randomPosition } from '../../../test/random.mjs';
import {
  randomFeatures,
  randomLongDocument,
  randomTransaction,
} from './draw.mjs';
import { Ours } from './ours.mjs';
import { same } from './same.mjs';
import { Theirs } from './theirs.mjs';

/**
 * A box that scrolls, in the same place as the others. Browsers that keep what is in sight in its place would do that a
 * moment later, and not at the same time in all boxes.
 */
function box(root) {
  const made = root.appendChild(document.createElement('div'));
  made.style.cssText =
    'position: absolute; left: 20px; top: 20px; width: 600px; height: 500px; overflow: auto; overflow-anchor: none; background: white';
  return made;
}
/** What each of the views says while it is in front of the other. */
const ask = (views, question) =>
  views.map((view, i) => {
    view.dom.parentNode.style.zIndex = '1';
    const answer = question(view, i);
    view.dom.parentNode.style.zIndex = '0';
    return answer;
  });

function compare(c, views) {
  // Only one of them can have the focus.
  const drawn = ask(views, (view) => {
    view.focus();
    return view.dom.outerHTML;
  });
  same('The HTML', ...drawn);
  const doc = views[1].view.state.doc;
  for (let i = 0; i < 8; i++) {
    const pos = randomPosition(c, doc);
    const side = c.pick([-1, 1]);
    const places = ask(views, (view) => view.coordsAt(pos, side));
    same(`Where ${pos} is with side ${side}`, ...places);
    const near = c.is(0.6);
    const x = near ? places[1].left + c.below(30) - 15 : c.below(640);
    const y = near ? places[1].top + c.below(40) - 10 : c.below(540);
    same(`What is at ${x}, ${y}`, ...ask(views, (view) => view.hitAt(x, y)));
  }
  const many = Array.from({ length: 12 }, () => randomPosition(c, doc));
  if (c.is(0.7)) many.sort((a, b) => a - b);
  same(
    `How high ${many} are`,
    ...ask(views, (view) => view.topsAt(many).map((top) => top.toFixed(3)))
  );
  const ways = ['Up', 'Down', 'Backward', 'Forward'];
  const isIn = c.is(0.5);
  const edges = ask(views, (view) => {
    document.getSelection().removeAllRanges();
    if (isIn) document.getSelection().collapse(view.dom, 0);
    view.focus();
    return ways.map((way) => view.isAtEdge(way));
  });
  same('Whether the cursor is at the edge', ...edges);
}

export function coords(c, root, story) {
  const doc = randomLongDocument(c);
  const options = { editable: c.is(0.9), marks: randomFeatures(c, doc) };
  story.push({ doc: String(doc), ...options });
  const boxes = [box(root), box(root)];
  const views = [
    new Ours(boxes[0], doc, options),
    new Theirs(boxes[1], doc, options),
  ];
  for (let i = 0; i < 4; i++) {
    compare(c, views);
    const top = c.below(400);
    const tr = randomTransaction(c, views[1].view.state);
    if (c.is(0.5)) tr.scrollIntoView();
    const marks = randomFeatures(c, tr.doc);
    const { steps, selection, scrolledIntoView } = tr;
    story.push({
      steps,
      selection,
      scrolledIntoView,
      top,
      marks,
      doc: String(tr.doc),
      before: boxes[1].innerHTML,
    });
    const places = ask(views, (view, i) => {
      boxes[i].scrollTop = top;
      document.getSelection().removeAllRanges();
      view.focus();
      view.make(tr, marks);
      return [boxes[i].scrollLeft, boxes[i].scrollTop, scrollX, scrollY];
    });
    same('Where the page is scrolled to', ...places);
  }
  for (const view of views) view.destroy();
}
