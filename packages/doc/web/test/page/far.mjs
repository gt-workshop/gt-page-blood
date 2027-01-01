// Long documents in a low window. Ours lets the browser leave out what is far away, and the original has all of it. Nobody
// may see a difference: every block has to be in the same place, and everything else too.
import { schema } from 'app/editor/schema.ts';
import { randomPosition } from '../../../test/random.mjs';
import {
  randomFeatures,
  randomLongDocument,
  randomTransaction,
} from './draw.mjs';
import { Ours } from './ours.mjs';
import { same } from './same.mjs';
import { Theirs } from './theirs.mjs';

/** Many blocks, one below the other. */
export function randomVeryLongDocument(c) {
  const blocks = [];
  const count = 30 + c.below(60);
  while (blocks.length < count)
    randomLongDocument(c).forEach((block) => blocks.push(block));
  return schema.node('doc', null, blocks);
}
/**
 * The HTML of a view without what says that something is left out. The attributes and classes of each element come in the
 * order of their names, because what nobody sees can be selected before it gets its decorations.
 */
export const plain = (html) =>
  html
    .replace(/ ?--far-\w+: [^;"]*;/g, '')
    .replace(/(?<=<[\w-]+)(?: [\w-]+="[^"]*")+/g, (given) =>
      given
        .match(/ [\w-]+="[^"]*"/g)
        .map((one) => one.replace(/(?<=^ class=")[^"]*/, orderly))
        .filter((one) => !/^ (class|style)=" *"$/.test(one))
        .sort()
        .join('')
    );
const orderly = (classes) =>
  classes
    .split(' ')
    .filter((name) => name !== 'far')
    .sort()
    .join(' ');

/**
 * Whether browsers keep what somebody sees in its place when something above it changes. Safari may hold on to another block
 * in each of two documents, so it doesn't here, like older ones that can't.
 */
export const anchor = navigator.vendor.startsWith('Apple') ? 'none' : 'auto';
/** A box in which a document scrolls. Both are in the same place, one in front of the other. */
function box(root) {
  const made = root.appendChild(document.createElement('div'));
  made.style.cssText = `position: absolute; left: 20px; top: 10px; width: 600px; height: 130px; overflow: auto; overflow-anchor: ${anchor}; background: white`;
  return made;
}
const frame = () => new Promise(requestAnimationFrame);
/**
 * Lets the browser choose again what it keeps in its place when something above that changes. Otherwise it holds on to what
 * it has chosen when it laid out something after the last scrolling, which it does more often for ours.
 */
export function chooseAnchor(box) {
  const top = box.scrollTop;
  for (const at of [top ? top - 1 : 1, top]) box.scrollTop = at;
  for (const padding of ['1px', '']) {
    box.style.paddingBottom = padding;
    box.getBoundingClientRect();
  }
}

/** What is done how often. */
const OFTEN = 'scroll,scroll,nudge,nudge,edit,edit,widen,enlarge'.split(',');

/** What somebody does, or the browser, before all is compared again. */
const DEEDS = {
  scroll(c, views) {
    const top = c.below(views[1].box.scrollHeight);
    for (const { box } of views) box.scrollTop = top;
    return { top };
  },
  nudge(c, views) {
    const by = c.below(400) - 200;
    for (const { box } of views) box.scrollTop += by;
    return { by };
  },
  edit(c, views) {
    for (const { box } of views) chooseAnchor(box);
    const tr = randomTransaction(c, views[1].view.view.state);
    if (c.is(0.5)) tr.scrollIntoView();
    const marks = randomFeatures(c, tr.doc);
    for (const { view } of views) view.make(tr, marks);
    const { steps, selection, scrolledIntoView } = tr;
    return { steps, selection, scrolledIntoView };
  },
  widen(c, views) {
    const width = `${250 + c.below(450)}px`;
    for (const { box } of views) box.style.width = width;
    return { width };
  },
  enlarge(c, views) {
    const fontSize = `${12 + c.below(12)}px`;
    for (const { box } of views) box.style.fontSize = fontSize;
    return { fontSize };
  },
};

const isLeftOut = (block) => Boolean(block?.classList.contains('far'));
/** Throws if something near is left out, or something far is still there. */
function checkOut([ours, theirs]) {
  const blocks = [...ours.view.dom.children];
  const { doc, selection } = theirs.view.view.state;
  // These always stay: the first and the last block, and those around the ends of the selection.
  const held = [selection.anchor, selection.head].flatMap((pos) => {
    const at = doc.resolve(pos).index(0);
    return [at - 1, at, at + 1];
  });
  held.push(0, blocks.length - 1);
  const isFlat = (block) => block?.getBoundingClientRect().height === 0;
  for (const [at, block] of blocks.entries()) {
    const { top, bottom } = block.getBoundingClientRect();
    const windows = Math.max(-bottom, top - innerHeight) / innerHeight;
    const isOut = isLeftOut(block);
    if (isOut && windows < 1.99)
      throw new Error(`Block ${at} is near and left out`);
    const stays =
      held.includes(at) || blocks.slice(at - 1, at + 2).some(isFlat);
    if (!isOut && windows > 3.01 && !stays)
      throw new Error(`Block ${at} is far and not left out`);
  }
}
/** Whether two places or heights are more than the browsers' rounding apart. */
const isOff = (a, b) => Math.abs(a - b) > 0.1;
const heights = ({ view }) =>
  [...view.dom.children].map((block) => block.getBoundingClientRect().height);
/** The index of the block that is seen first in a box. */
function firstSeen({ view, box }) {
  const { top } = box.getBoundingClientRect();
  return [...view.dom.children].findIndex(
    (n) => n.getBoundingClientRect().bottom > top
  );
}
/**
 * Lays out both documents from scratch. When Firefox lays out only a part of a text again, letters that its font doesn't have
 * can come from another one than before, which are wider or higher. So where something is depends on all that was there.
 * Ours remembers how high what it leaves out is, and hears of it as it does of a font that arrives.
 *
 * Says whether a block was higher in one of them until now. Then they don't show the same where they are scrolled to.
 */
function layOutAgain(views) {
  const [ours, theirs] = views.map(heights);
  for (const { view, box } of views) {
    const { scrollTop } = box;
    const seen = view.dom.children[firstSeen({ view, box })];
    const top = seen.getBoundingClientRect().top;
    box.style.display = 'none';
    box.getBoundingClientRect();
    box.style.display = '';
    box.scrollTop = scrollTop;
    // What is above that can have another height now.
    box.scrollTop += seen.getBoundingClientRect().top - top;
  }
  document.fonts.dispatchEvent(new Event('loadingdone'));
  return ours.some((height, at) => isOff(height, theirs[at]));
}
const isFirefox = navigator.userAgent.includes('Firefox');
/** Looks again in every frame until nothing is wrong any more. What is wrong for too long is an error. */
async function soon(views, look) {
  let isElsewhere = false;
  for (let i = 0; ; i++) {
    await frame();
    if (isFirefox && i === 50) isElsewhere = layOutAgain(views);
    // By now ours knows how high everything is.
    if (isElsewhere && i === 100)
      views[0].box.scrollTop = views[1].box.scrollTop;
    try {
      return look();
    } catch (error) {
      if (i > 150) throw error;
    }
  }
}
/** Looks at something that has to be right at once. */
function now(views, look) {
  try {
    look();
  } catch (error) {
    if (!isFirefox) throw error;
    layOutAgain(views);
    look();
  }
}
/** Where every block is, and how far the document is scrolled. */
function places({ view, box }) {
  const all = [...view.dom.children].map((block) => {
    const { top, height } = block.getBoundingClientRect();
    return [top, height];
  });
  return { all, scrolled: box.scrollTop, height: box.scrollHeight };
}
/**
 * Throws if something isn't where it is in the original. Browsers round the places of what is far down. They also scroll by
 * whole pixels, so ours, which goes there in several steps, can end a pixel away. With `isScrolled`, it can be anywhere.
 */
function comparePlaces(what, views, isScrolled = false) {
  const [ours, theirs] = views.map(places);
  same(
    `${what}: how many blocks there are`,
    ours.all.length,
    theirs.all.length
  );
  const by = ours.scrolled - theirs.scrolled;
  const further = isScrolled || Math.abs(by) <= 1 ? by : 0;
  const at = theirs.all.findIndex(
    ([top, height], i) =>
      isOff(ours.all[i][0] + further, top) || isOff(ours.all[i][1], height)
  );
  if (at >= 0)
    same(
      `${what}: block ${at} of ${theirs.all.length}, scrolled to ${ours.scrolled} and ${theirs.scrolled}`,
      ours.all.slice(at, at + 2),
      theirs.all.slice(at, at + 2)
    );
  if (
    isOff(ours.scrolled - further, theirs.scrolled) ||
    Math.abs(ours.height - theirs.height) > 1
  )
    same(
      `${what}: how far it is scrolled`,
      [ours.scrolled, ours.height],
      [theirs.scrolled, theirs.height]
    );
}
/** How high each block of the original is. */
function theirHeights([, { view }]) {
  const all = heights({ view });
  return new Map([...view.dom.children].map((block, at) => [block, all[at]]));
}
/**
 * Whether a block that ours has left out has another height than before in the original, where it is the same element. Only
 * other decorations can do that.
 */
function haveOthersGrown(views, before) {
  const [ours, theirs] = views.map(({ view }) => [...view.dom.children]);
  const now = theirHeights(views);
  return theirs.some(
    (block, at) =>
      isLeftOut(ours[at]) &&
      isOff(now.get(block), before.get(block) ?? now.get(block))
  );
}
/** Throws if two lists of numbers differ by more than half a pixel. Browsers round them, each in a way of its own. */
function sameNumbers(what, ours, theirs) {
  const isOff = (value, i) => Math.abs(value - theirs[i]) > 0.5;
  if (ours.length !== theirs.length || ours.some(isOff))
    same(what, ours, theirs);
}
/** Whether a position is anywhere. Right before something that isn't shown, browsers say that everything is 0. */
const isSomewhere = ({ left, top, right, bottom }) =>
  [left, top, right, bottom].some((value) => value !== 0);
/** How far down the block is that is seen first in ours. */
function firstTops(views) {
  const at = firstSeen(views[0]);
  return views.map(
    ({ view }) => view.dom.children[at].getBoundingClientRect().top
  );
}
/** Some random positions in a document, and a side of each. */
const randomPlaces = (c, doc) =>
  Array.from({ length: 3 }, () => [randomPosition(c, doc), c.pick([-1, 1])]);
/**
 * Asks both where some positions are, while blocks are left out. It counts from a block that is seen, because the documents
 * may not be scrolled to the same place.
 */
function compareAnswers(what, asked, views) {
  for (const [pos, side] of asked) {
    const places = views.map(({ view }) => view.coordsAt(pos, side));
    if (!places.some(isSomewhere)) continue;
    // When the whole text gets smaller, a browser goes back to the new end of the document by itself. Ours hears of that in
    // the next frame, and doesn't know before how much room there is between the blocks at that place.
    if (isLeftOut(views[0].view.dom.children[firstSeen(views[0])])) continue;
    const from = firstTops(views);
    sameNumbers(
      `${what}: where ${pos} is with side ${side}`,
      ...places.map(({ left, top, right, bottom }, at) => [
        ...[left, right],
        ...[top - from[at], bottom - from[at]],
      ])
    );
  }
}

/** Throws if anything is different once all has come to rest. */
function compareAll(what, views) {
  checkOut(views);
  comparePlaces(what, views);
  const html = views.map(({ view }) => plain(view.dom.outerHTML));
  same(`${what}: the HTML`, ...html);
}

export async function far(c, root, story) {
  const doc = randomVeryLongDocument(c);
  const options = { editable: true, marks: randomFeatures(c, doc) };
  story.push({ doc: String(doc), ...options });
  const boxes = [box(root), box(root)];
  // In some documents, ours does as little as it can at a time for blocks that nobody sees.
  const far = { from: 0, calm: 1, piece: doc.childCount % 2 ? 0 : 8 };
  const views = [
    new Ours(boxes[0], doc, { ...options, far }),
    new Theirs(boxes[1], doc, options),
  ].map((view, i) => ({ view, box: boxes[i] }));
  await soon(views, () => compareAll('At the start', views));
  for (let i = 0; i < 8; i++) {
    const name = c.pick(OFTEN);
    const before = theirHeights(views);
    const done = DEEDS[name](c, views);
    const { doc } = views[1].view.view.state;
    const drawn = [...views[0].view.dom.children];
    story.push({ name, ...done, doc: String(doc) });
    if (name === 'scroll' || name === 'nudge') {
      // All rooms are known, so nobody may see anything move.
      await frame();
      now(views, () => comparePlaces(`Right after ${name}`, views));
    }
    const isMoving = name === 'widen' || name === 'enlarge';
    const isJumping =
      name === 'edit' && anchor === 'none' && haveOthersGrown(views, before);
    const asked = c.is(0.5) ? randomPlaces(c, doc) : [];
    now(views, () => compareAnswers(`After ${name}`, asked, views));
    const many = Array.from({ length: 12 }, () => randomPosition(c, doc))
      .filter((pos) => isSomewhere(views[1].view.coordsAt(pos, 1)))
      .sort((a, b) => a - b);
    // Of what is left out, ours has to find out first how high they are.
    views[0].view.topsAt(many);
    if (isMoving) {
      // The margins are others now, and then a browser doesn't keep what somebody sees in its place. Ours finds out later
      // how high the blocks above are, and for those it does.
      await soon(views, () => comparePlaces(`After ${name}`, views, true));
      const top = c.below(boxes[1].scrollHeight);
      for (const box of boxes) box.scrollTop = top;
    } else if (isJumping) {
      // So it is here, where a browser lets the text jump when decorations above make a line longer.
      await soon(views, () => comparePlaces(`After ${name}`, views, true));
      boxes[0].scrollTop = boxes[1].scrollTop;
    }
    await soon(views, () => {
      compareAll(`After ${name}`, views);
      const from = firstTops(views);
      const tops = views.map(({ view }, at) =>
        view.topsAt(many).map((top) => top - from[at])
      );
      sameNumbers(`After ${name}: how high ${many} are`, ...tops);
    });
    const later = randomPlaces(c, doc);
    now(views, () => compareAnswers(`After ${name} and a while`, later, views));
    // What comes later, such as decorations, belongs into the blocks that are there. The browser may hold on to one of them.
    if (drawn.some((block, at) => block !== views[0].view.dom.children[at]))
      throw new Error(`After ${name}: a block was drawn again later`);
  }
  for (const { view } of views) view.destroy();
}
