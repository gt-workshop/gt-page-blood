// Compares where everything is in the original and in the native window.
import { noise } from '../noise.mjs';

/** By less than this, in points, two places only differ in how they were rounded. */
const NEAR = 0.07;

/** The classes that count. */
const counted = (classes) =>
  classes
    .split(' ')
    .filter((one) => !noise.classes.includes(one))
    .join(' ');
/** Elements that only divide a long list, as pairs: the class of the list, and that of its parts. */
const parts = noise.wrappers
  .map((selector) => selector.match(/^\.([\w-]+) > \.([\w-]+)$/))
  .filter(Boolean);
const isPart = (text, around) =>
  parts.some(
    ([, list, part]) =>
      text.split(' ').includes(part) && around.text.split(' ').includes(list)
  );

/** The lines of ./read.mjs as a tree. Texts beside each other are one. */
function grow(lines) {
  const path = [{ tag: 'window', text: '', children: [] }];
  for (const [depth, tag, said, rect] of lines) {
    path.length = depth + 1;
    const around = path[depth];
    const text = tag ? counted(said) : said;
    if (tag && isPart(text, around)) {
      path.push(around);
      continue;
    }
    const before = around.children.at(-1);
    if (!tag && before && !before.tag) {
      before.text += text;
      before.rect = joinedRect(before.rect, rect);
      continue;
    }
    const node = { tag, text, rect: rect ?? undefined, around, children: [] };
    around.children.push(node);
    path.push(node);
  }
  return path[0];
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

/** What is in the document belongs to its own view, and only one of the two sides knows what is in an icon. */
const isClosed = ({ tag, text }) =>
  tag === 'svg' || /(^| )writing-surface( |$)/.test(text);
const seen = (node) =>
  isClosed(node)
    ? []
    : node.children.filter((child) => child.tag || child.rect);

const words = ({ tag, text, children }) =>
  tag ? children.map(words).join('') : text;
/** Says which one it is. */
export function called(node) {
  if (!node.tag) return `“${node.text.trim().slice(0, 40)}”`;
  const name = `${node.tag}${node.text
    .split(' ')
    .filter(Boolean)
    .map((one) => `.${one}`)
    .join('')}`;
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
const inside = (rect, around) =>
  around ? [rect[0] - around[0], rect[1] - around[1], rect[2], rect[3]] : rect;
const plain = (rect) => rect.map((value) => Number(value.toFixed(2))).join(' ');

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

/** Whether an element has one of these classes. */
const isOneOf = ({ tag, text }, classes) =>
  Boolean(tag) && classes.some((one) => text.split(' ').includes(one));

/**
 * Compares two lists of ./read.mjs. Gives how many things have a place, how many of those are at another one, and what
 * differs, in words. What only moved with the thing around it isn't named. Elements with the classes in `without` are
 * left out with all that is in them.
 */
export function comparePlaces(original, native, without = []) {
  const found = { count: 0, moved: 0, said: [], tree: grow(original) };
  const counting = (node) =>
    seen(node).filter((child) => !isOneOf(child, without));
  function visit(a, b) {
    for (const [one, two] of pairs(counting(a), counting(b))) {
      if (!one || !two) {
        const only = one ?? two;
        if (!only.rect) continue;
        found.count++;
        found.moved++;
        found.said.push(
          `${called(only)} is only in ${one ? 'the original' : 'the native window'}, at ${plain(only.rect)}`
        );
        continue;
      }
      if (one.rect || two.rect) found.count++;
      if (!one.tag && one.text !== two.text)
        found.said.push(`${called(two)} should be ${called(one)}`);
      if (!one.rect !== !two.rect) {
        found.moved++;
        found.said.push(
          `${called(one)} can only be seen in ${one.rect ? 'the original' : 'the native window'}`
        );
        continue;
      }
      visit(one, two);
      if (!one.rect || isSame(one.rect, two.rect)) continue;
      if (isCutOff(one, two, a.rect)) continue;
      found.moved++;
      if (!isSame(inside(one.rect, a.rect), inside(two.rect, b.rect)))
        found.said.push(
          `${called(one)} is at ${plain(two.rect)} and should be at ${plain(one.rect)}`
        );
    }
  }
  visit(found.tree, grow(native));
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
      if (child.rect && isOneOf(child, classes)) out.push(child.rect);
      visit(child);
    }
  })(tree);
  return out;
}
