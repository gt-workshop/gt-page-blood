// Finds out how two captures differ, and says it in a few lines.
import { differ } from './picture.mjs';

/** Which lines of `a` and `b` don't match, as runs: [fromA, toA, fromB, toB]. After Myers. */
export function changes(a, b) {
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--;
    endB--;
  }
  const n = endA - start;
  const m = endB - start;
  if (!n && !m) return [];
  if (!n || !m) return [[start, endA, start, endB]];
  const most = Math.min(n + m, 3000);
  const reach = new Int32Array(2 * most + 2);
  const steps = [];
  let found = false;
  for (let d = 0; d <= most && !found; d++) {
    steps.push(reach.slice(most - d, most + d + 2));
    for (let k = -d; k <= d; k += 2) {
      const at = most + k;
      let x =
        k === -d || (k !== d && reach[at - 1] < reach[at + 1])
          ? reach[at + 1]
          : reach[at - 1] + 1;
      while (x < n && x - k < m && a[start + x] === b[start + x - k]) x++;
      reach[at] = x;
      if (x >= n && x - k >= m) {
        found = true;
        break;
      }
    }
  }
  if (!found) return [[start, endA, start, endB]];
  const runs = [];
  let x = n;
  let y = m;
  for (let d = steps.length - 1; d >= 0; d--) {
    const k = x - y;
    const was = steps[d];
    const at = (key) => was[key + d] ?? 0;
    const down = k === -d || (k !== d && at(k - 1) < at(k + 1));
    const from = down ? k + 1 : k - 1;
    const x0 = d ? at(from) : 0;
    const y0 = x0 - from;
    if (!d) break;
    const isNew = down;
    const run = isNew
      ? [start + x0, start + x0, start + y0, start + y0 + 1]
      : [start + x0, start + x0 + 1, start + y0, start + y0];
    const last = runs[0];
    if (last && last[0] === run[1] && last[2] === run[3]) {
      last[0] = run[0];
      last[2] = run[2];
    } else runs.unshift(run);
    x = x0;
    y = y0;
  }
  return runs;
}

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

/** How two captures of the same moment differ, and in which parts. Gives nothing if they don't. */
export function compare(original, other) {
  const parts = [];
  const said = [];
  const full = [];
  const picture = differ(original.picture, other.picture);
  if (picture) {
    parts.push('picture');
    const { left, top, right, bottom } = picture.box;
    said.push(
      `${'picture'.padEnd(14)}${picture.count} ${picture.count === 1 ? 'pixel differs' : 'pixels differ'}, from ${left}, ${top} to ${right}, ${bottom}${picture.most < 32 ? `, by ${picture.most} of 255 at most` : ''}${picture.sizes ? `, and it is ${picture.sizes[1].width} × ${picture.sizes[1].height} instead of ${picture.sizes[0].width} × ${picture.sizes[0].height}` : ''}`
    );
  }
  for (const name of Object.keys(original.parts)) {
    const found = describe(original.parts[name], other.parts[name]);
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
