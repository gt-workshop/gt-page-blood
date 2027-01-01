// Finds out how two captures differ, and says it in a few lines.
import { changes } from './changes.mjs';
import { named } from './names.mjs';
import { differ, FAINT } from './picture.mjs';

/** What makes two lists of lines comparable, for parts in which something may differ that nobody notices. */
const PAIRED = {
  page: named,
  frames: named,
  clipboard: named,
  accessibility: spaced,
};
/** A focus or a selection in a part that is left out of the run. */
const isLeftOut = ([line]) => line === '(left out)';

const indent = (line) => line.length - line.trimStart().length;
const shorten = (text, size) =>
  text.length > size ? `${text.slice(0, size - 1)}…` : text;

/** The elements around a line, from the outside in, without their attributes. */
function around(lines, index) {
  const path = [];
  let depth = index < lines.length ? indent(lines[index]) : 0;
  for (let i = index - 1; i >= 0 && depth; i--) {
    const own = indent(lines[i]);
    if (own >= depth) continue;
    depth = own;
    path.unshift(lines[i].trim().split(' ')[0]);
  }
  return path.slice(-3).join(' > ');
}

/** If one line became another, only what is different in it, by words outside of quotes. */
function narrowed(before, after) {
  const words = (line) =>
    line.trim().match(/(?:[^\s"]|"(?:[^"\\]|\\.)*")+/g) ?? [];
  const one = words(before);
  const two = words(after);
  if (one[0] !== two[0] || one.length < 3 || two.length < 3) return undefined;
  const gone = one.filter((word) => !two.includes(word));
  const came = two.filter((word) => !one.includes(word));
  return [
    `${one[0]} … ${gone.join(' ') || '(nothing)'}`,
    `${two[0]} … ${came.join(' ') || '(nothing)'}`,
  ];
}

/**
 * A browser puts a space between two pieces of an accessible name, or none, depending on whether somebody listens to
 * the element around one of them. So lines that differ in nothing else are made the same. What the text and the labels
 * of the elements say is compared in `page`, with its spaces.
 */
export function spaced(...lists) {
  const known = new Map();
  return lists.map((lines) =>
    lines.map((line) => {
      const words = `${indent(line)} ${line.replaceAll(/\s+/g, '')}`;
      return known.getOrInsert(words, line);
    })
  );
}

/** The differences between two lists of lines, each as a few lines of text. */
export function describe(a, b) {
  return changes(a, b).map(([fromA, toA, fromB, toB]) => {
    const gone = a.slice(fromA, toA);
    const came = b.slice(fromB, toB);
    const place = around(gone.length ? a : b, gone.length ? fromA : fromB);
    const pair =
      gone.length === 1 && came.length === 1
        ? narrowed(gone[0], came[0])
        : undefined;
    return {
      place,
      gone: pair ? [pair[0]] : gone.map((line) => line.trim()),
      came: pair ? [pair[1]] : came.map((line) => line.trim()),
    };
  });
}

const SHOWN = 3;
const WIDTH = 150;

/** A part of a capture that differs, in a few lines. */
function summary(name, found) {
  const said = [];
  for (const { place, gone, came } of found.slice(0, SHOWN)) {
    said.push(`${name.padEnd(14)}${place ? `in ${place}` : ''}`.trimEnd());
    for (const [sign, lines] of [
      ['-', gone],
      ['+', came],
    ]) {
      for (const line of lines.slice(0, SHOWN))
        said.push(`  ${sign} ${shorten(line, WIDTH)}`);
      if (lines.length > SHOWN)
        said.push(`  ${sign} … ${lines.length - SHOWN} more lines`);
    }
  }
  if (found.length > SHOWN)
    said.push(`${name.padEnd(14)}… and ${found.length - SHOWN} more places`);
  return said;
}

/** How two pictures differ, in one line. */
function inPicture({ count, clear, most, box, sizes }) {
  const { left, top, right, bottom } = box;
  const said = [
    `${count} ${count === 1 ? 'pixel differs' : 'pixels differ'}, from ${left}, ${top} to ${right}, ${bottom}`,
  ];
  if (most <= FAINT) said.push(`by ${most} of 255 at most`);
  else if (clear * 2 < count)
    said.push(`${count - clear} of them by ${FAINT} of 255 at most`);
  if (sizes) {
    const [one, two] = sizes.map(({ width, height }) => `${width} × ${height}`);
    said.push(`and it is ${two} instead of ${one}`);
  }
  return said.join(', ');
}

/**
 * So few pixels can have another shade that nobody sees, because of the order in which a browser puts its layers together,
 * such as at the corners of the ring around the focus, or in the shadow of a row that a finger holds.
 */
const FEW = 100;
/** Once two fingers have made a page larger, its round edges and shadows can have another shade by this much of 255. */
const BLURRED = 63;
function isSeen({ count, most, sizes }, wasLarger) {
  if (sizes) return true;
  return wasLarger ? most > BLURRED : most > FAINT || count > FEW;
}

/** How two captures of the same moment differ, and in which parts. Gives nothing if they don't. */
export function compare(original, other) {
  const parts = [];
  const said = [];
  const full = [];
  // While a page is larger, the browser doesn't draw it the same way each time.
  const differing =
    !original.isLarger && differ(original.picture, other.picture);
  const picture =
    differing && isSeen(differing, original.wasLarger) ? differing : undefined;
  if (picture) {
    parts.push('picture');
    said.push(`${'picture'.padEnd(14)}${inPicture(picture)}`);
  }
  for (const name of Object.keys(original.parts)) {
    const one = original.parts[name];
    const two = other.parts[name];
    if (isLeftOut(one) || isLeftOut(two)) continue;
    // Nobody sees what a finger points at unless it looks different.
    if (name === 'pointed' && !picture) continue;
    const found = describe(...(PAIRED[name]?.(one, two) ?? [one, two]));
    if (!found.length) continue;
    parts.push(name);
    said.push(...summary(name, found));
    full.push(`# ${name}`);
    for (const { place, gone, came } of found)
      full.push(
        `in ${place || 'the whole'}`,
        ...gone.map((line) => `- ${line}`),
        ...came.map((line) => `+ ${line}`),
        ''
      );
  }
  return said.length ? { parts, said, full, picture } : undefined;
}
