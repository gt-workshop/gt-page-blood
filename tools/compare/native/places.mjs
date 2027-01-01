// Compares where everything is in the original and in the native window.
import { noise } from '../noise.mjs';

/** Both sides count in 128ths of a point, so what is closer than half of that is the same place. */
const NEAR = 0.004;

/** Selectors by their class and those of the ones that can be around them. */
const byClass = (selectors) =>
  selectors
    .map((selector) => selector.match(/^(.+) > \.([\w-]+)$/))
    .filter(Boolean)
    .map(([, around, own]) => ({
      around: [...around.matchAll(/\.([\w-]+)/g)].map(([, one]) => one),
      own,
    }));
/** Elements that only divide others into groups. */
const WRAPPERS = byClass(noise.wrappers);
/** Those that count as the last ones in what is around them. */
const LAST = byClass(noise.last);
const classesOf = (text) =>
  text
    .split(' ')
    .filter((one) => one && !noise.classes.includes(one))
    .map((one) => noise.names[one] ?? one);
const has = ({ tag, text }, name) =>
  Boolean(tag) && classesOf(text).includes(name);
const isOneOf = (list, node, outer) =>
  list.some(
    ({ around, own }) => has(node, own) && around.some((one) => has(outer, one))
  );

/** What somebody sees or clicks, whatever is drawn for it. */
const THINGS = new Set(
  (
    'a button input select textarea label summary ' +
    'img svg video iframe canvas hr progress'
  ).split(' ')
);

/**
 * The lines of ./read.mjs as a tree. Texts beside each other are one. `isSeen` says that somebody can see a thing itself,
 * and `holds` that there is such a thing in it. Only the original says what is drawn for an element, so `isKnown` and
 * `shows` are the same without that.
 */
function grow(lines) {
  const tree = { tag: 'window', text: '', children: [] };
  const path = [tree];
  for (const [depth, tag, text, rect, isDrawn = false] of lines) {
    path.length = depth + 1;
    const around = path[depth];
    const before = around.children.at(-1);
    if (!tag && before && !before.tag) {
      before.text += text;
      before.rect = joinedRect(before.rect, rect);
      continue;
    }
    if (isOneOf(WRAPPERS, { tag, text }, around)) {
      path.push(around);
      continue;
    }
    const node = {
      tag,
      text: tag ? classesOf(text).join(' ') : text,
      rect: rect ?? undefined,
      isKnown: !tag || THINGS.has(tag),
      children: [],
    };
    node.isSeen = node.isKnown || isDrawn;
    around.children.push(node);
    path.push(node);
  }
  takeControls(tree);
  (function look(node) {
    const isLast = (child) => isOneOf(LAST, child, node);
    if (node.children.some(isLast))
      node.children.sort((a, b) => isLast(a) - isLast(b));
    for (const child of node.children) look(child);
    const all = inside(node);
    node.holds = all.some((one) => (one.isSeen && one.rect) || one.holds);
    node.shows = all.some((one) => (one.isKnown && one.rect) || one.shows);
  })(tree);
  return tree;
}
function joinedRect(a, b) {
  if (!a || !b) return a ?? b ?? undefined;
  const [x, y] = [Math.min(a[0], b[0]), Math.min(a[1], b[1])];
  return [
    x,
    y,
    Math.max(a[0] + a[2], b[0] + b[2]) - x,
    Math.max(a[1] + a[3], b[1] + b[3]) - y,
  ];
}

/**
 * The controls of components stand in the document in Chrome, and behind it in the tree of a native window. So they are
 * taken out of both, and compared from top to bottom as far as they can be seen.
 */
function takeControls(tree) {
  const found = [];
  let sight;
  // One around all of them has no place.
  const isControls = (node) =>
    has(node, 'jsx-controls') || (node.tag === INSIDE && node.rect);
  (function visit(node) {
    if (has(node, 'scroll-page')) sight = node.rect;
    found.push(...node.children.filter(isControls));
    node.children = node.children.filter((child) => !isControls(child));
    node.children.forEach(visit);
  })(tree);
  const isInSight = ([x, y, w, h]) =>
    sight &&
    x < sight[0] + sight[2] &&
    x + w > sight[0] &&
    y < sight[1] + sight[3] &&
    y + h > sight[1];
  const children = found
    .filter(({ rect }) => rect && isInSight(rect))
    .toSorted((a, b) => a.rect[1] - b.rect[1] || a.rect[0] - b.rect[0])
    .map((node) => ({ ...node, tag: 'controls', text: '' }));
  tree.children.push({ tag: 'components', text: '', children });
}
/** What the tree of a window calls an element whose children are seen somewhere else. */
const INSIDE = 'inside';

/** What follows a dragged picture. In a window the document paints it, so only the pictures say whether it's right. */
const PAINTED = ['image-ghost', 'image-drop'];
/** What is in the document belongs to its own view, and only one of the two sides knows what is in an icon. */
const isClosed = (node) => node.tag === 'svg' || has(node, 'writing-surface');
const inside = (node) =>
  isClosed(node)
    ? []
    : node.children.filter((child) => child.tag || child.rect);

const words = ({ tag, text, children }) =>
  tag ? children.map(words).join('') : text;
/** Says which one it is. */
export function called(node) {
  if (!node.tag) return `“${node.text.trim().slice(0, 40)}”`;
  const name = [node.tag, ...classesOf(node.text)].join('.');
  const said = words(node).replaceAll(/\s+/g, ' ').trim();
  return said ? `${name} “${said.slice(0, 40)}”` : name;
}
const near = (a, b) => Math.abs(a - b) <= NEAR;
const isSame = (a, b) => a.every((value, i) => near(value, b[i]));
/** In Chrome a text that is cut off is still as wide as all of it, and here as wide as what can be seen. */
const isCutOff = (one, two, around) =>
  !one.tag &&
  around &&
  one.rect[0] + one.rect[2] > around[0] + around[2] + NEAR &&
  two.rect[0] + two.rect[2] <= around[0] + around[2] + NEAR &&
  [0, 1, 3].every((i) => near(one.rect[i], two.rect[i]));
/** With as many digits as it takes to tell two 128ths apart. */
const plain = (rect) => rect.map((value) => Number(value.toFixed(3))).join(' ');

/** Pairs what is the same in two lists, in their order. */
function pairs(a, b) {
  const key = ({ tag, text }) => (tag ? `${tag} ${text}` : 'text');
  const out = [];
  let [i, j] = [0, 0];
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && key(a[i]) === key(b[j])) {
      out.push([a[i++], b[j++]]);
      continue;
    }
    // The next two that are the same, with as little as possible left out.
    let found;
    const most = a.length - i + b.length - j;
    for (let skipped = 1; skipped < most && !found; skipped++)
      for (let k = 0; k <= skipped && !found; k++) {
        const [one, two] = [a[i + k], b[j + skipped - k]];
        if (one && two && key(one) === key(two))
          found = [i + k, j + skipped - k];
      }
    const [toI, toJ] = found ?? [a.length, b.length];
    while (i < toI) out.push([a[i++], undefined]);
    while (j < toJ) out.push([undefined, b[j++]]);
  }
  return out;
}

/** How far something is from where it should be. */
const stepOf = (one, two) => [0, 1].map((i) => two.rect[i] - one.rect[i]);
const stepsApart = (one, two) => one.map((value, i) => value - two[i]);
const inWords = ([x, y]) =>
  [
    near(y, 0) ? '' : `${plain([Math.abs(y)])} ${y > 0 ? 'lower' : 'higher'}`,
    near(x, 0)
      ? ''
      : `${plain([Math.abs(x)])} further ${x > 0 ? 'right' : 'left'}`,
  ]
    .filter(Boolean)
    .join(' and ');

/**
 * The notes of the writing checks that nobody can see. Of thousands of them, a native window draws those near to what is
 * seen.
 */
const isNoteOutOfSight = (node, height) =>
  has(node, 'note') &&
  Boolean(node.rect) &&
  (node.rect[1] >= height || node.rect[1] + node.rect[3] <= 0);

/**
 * Compares two lists of ./read.mjs. Gives how many things somebody can see, how many of those are at another place, and
 * what differs, in words. What only moved with the thing around it isn't named. An element that nobody can see itself
 * only counts when it takes all that is in it along. Elements with the classes in `without` are left out with all that is
 * in them.
 */
export function comparePlaces(original, native, without = []) {
  const found = { count: 0, moved: 0, said: [], tree: grow(original) };
  const height = found.tree.children.find(({ rect }) => rect)?.rect[3] ?? 0;
  const say = (text) => found.said.push(text);
  const differs = (text) => {
    found.count++;
    found.moved++;
    say(text);
  };
  const left = [...without, ...PAINTED];
  const isMeant = (node) =>
    !left.some((one) => has(node, one)) && !isNoteOutOfSight(node, height);
  const both = (a, b) =>
    pairs(inside(a).filter(isMeant), inside(b).filter(isMeant));
  /** The steps of the outermost things in an element that somebody can see. */
  const steps = (a, b) =>
    both(a, b).flatMap(([one, two]) => {
      if (!one || !two) return [];
      if (!one.isSeen) return steps(one, two);
      return one.rect && two.rect ? [stepOf(one, two)] : [];
    });

  /** `by` is the step of what is around these two, which was said already. */
  function visit(a, b, by, around) {
    for (const [one, two] of both(a, b)) {
      if (!one || !two) {
        const only = one ?? two;
        const isThere = only.isSeen || only.holds;
        if (only.rect && isThere)
          differs(
            `${called(only)} is only in ${one ? 'the original' : 'the native window'}, at ${plain(only.rect)}`
          );
        continue;
      }
      if (!one.tag && one.text !== two.text)
        say(`${called(two)} should be ${called(one)}`);
      if (one.isSeen ? !one.rect !== !two.rect : one.shows !== two.shows) {
        const isThere = one.isSeen ? one.rect : one.shows;
        differs(
          `${called(one)} can only be seen in ${isThere ? 'the original' : 'the native window'}`
        );
        continue;
      }
      if (!one.isSeen || !one.rect) {
        const all = steps(one, two);
        const isTogether =
          all.length > 1 &&
          !isSame(all[0], by) &&
          all.every((step) => isSame(step, all[0]));
        visit(one, two, isTogether ? all[0] : by, one.rect);
        if (isTogether)
          say(
            `All that is in ${called(one)} is ${inWords(stepsApart(all[0], by))} than it should be`
          );
        continue;
      }
      found.count++;
      const step = stepOf(one, two);
      visit(one, two, step, one.rect);
      if (isSame(one.rect, two.rect) || isCutOff(one, two, around)) continue;
      found.moved++;
      const isLarge = [2, 3].every((i) => near(one.rect[i], two.rect[i]));
      if (!isLarge || !isSame(step, by))
        say(
          `${called(one)} is at ${plain(two.rect)} and should be at ${plain(one.rect)}`
        );
    }
  }
  visit(found.tree, grow(native), [0, 0]);
  return found;
}

/** The smallest thing in a tree that has a point in it. */
export function below(tree, x, y) {
  let best;
  const size = ([, , w, h]) => w * h;
  (function visit(node) {
    for (const child of node.children) {
      if (child.rect) {
        const [left, top, w, h] = child.rect;
        const isIn = x >= left && x < left + w && y >= top && y < top + h;
        if (isIn && (!best || size(child.rect) <= size(best.rect)))
          best = child;
      }
      visit(child);
    }
  })(tree);
  return best;
}
/** Every rectangle of the things with one of these classes. */
export function rectsOf(tree, classes) {
  const out = [];
  (function visit(node) {
    for (const child of node.children) {
      if (child.rect && classes.some((one) => has(child, one)))
        out.push(child.rect);
      visit(child);
    }
  })(tree);
  return out;
}
