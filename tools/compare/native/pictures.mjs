// Compares two pictures that different programs have drawn. Their letters and edges are never the same to the last bit, so
// only what somebody could see counts.
import { readFileSync } from 'node:fs';
import { cut, decode, encode } from '../picture.mjs';

/** Up to this much of 255, an edge is only smoothed in another way. */
const FAINT = 8;
/** From this much on, a pixel has clearly another color, and from the second on nobody can miss it. */
const CLEAR = 48;
const STRONG = 128;
/** The side of a cell in points. Cells that differ and touch each other are one area. */
const CELL = 20;
/**
 * So many clear or strong pixels for each pixel that a point has make an area. A period has more strong ones, and smoothed
 * edges have hardly any.
 */
const LEAST = 10;
const LEAST_STRONG = 2;
/** How many points around the areas the parts of the pictures show. */
const AROUND = 48;
/** How often a picture is taken again at most. */
const TRIES = 5;

/**
 * Reads the picture of a window: its `file` and its pixels. Nobody can see through a window, so a picture with a pixel that
 * lets something through isn't finished, and `again` takes it once more. On GitHub's Macs, which are virtual ones, that
 * happens now and then.
 */
export async function readWhole(path, again) {
  for (let left = TRIES; ; left--) {
    const file = readFileSync(path);
    const picture = decode(file);
    if (!left || isWhole(picture)) return { file, ...picture };
    await again();
  }
}
function isWhole({ pixels }) {
  for (let i = 3; i < pixels.length; i += 4)
    if (pixels[i] !== 255) return false;
  return true;
}

/**
 * Where two pictures differ: the PNG file of the original, and that of the window, which is read already. `without` lists
 * rectangles in points that don't count. Gives the share of pixels that differ at all, the areas in points with what differs
 * clearly, and the window's picture, pale, with red where it isn't the same. `parts` are the same three pictures, cut to
 * those areas.
 */
export function comparePictures(original, b, { without = [], scale = 2 }) {
  const a = decode(original);
  if (a.width !== b.width || a.height !== b.height)
    return { share: 1, areas: [], sizes: [a, b] };
  const { width, height } = a;
  const skipped = new Uint8Array(width * height);
  for (const [x, y, w, h] of without) {
    const right = Math.min(width, Math.ceil((x + w) * scale));
    const bottom = Math.min(height, Math.ceil((y + h) * scale));
    for (let row = Math.max(0, Math.floor(y * scale)); row < bottom; row++)
      skipped.fill(
        1,
        row * width + Math.max(0, Math.floor(x * scale)),
        row * width + Math.max(0, right)
      );
  }
  const shown = Buffer.alloc(width * height * 4, 255);
  const side = CELL * scale;
  const [columns, rows] = [Math.ceil(width / side), Math.ceil(height / side)];
  const cells = new Uint32Array(columns * rows);
  const strong = new Uint32Array(columns * rows);
  let [count, all] = [0, 0];
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const at = i * 4;
      if (skipped[i]) {
        shown[at] = shown[at + 1] = shown[at + 2] = 235;
        continue;
      }
      all++;
      const by = Math.max(
        Math.abs(a.pixels[at] - b.pixels[at]),
        Math.abs(a.pixels[at + 1] - b.pixels[at + 1]),
        Math.abs(a.pixels[at + 2] - b.pixels[at + 2])
      );
      if (by > FAINT) {
        count++;
        shown[at] = 230;
        shown[at + 1] = shown[at + 2] = by > CLEAR ? 0 : 150;
        const cell = Math.floor(y / side) * columns + Math.floor(x / side);
        if (by > CLEAR) cells[cell]++;
        if (by > STRONG) strong[cell]++;
      } else
        for (let c = 0; c < 3; c++)
          shown[at + c] = 255 - ((255 - b.pixels[at + c]) >> 2);
    }
  const areas = joined(cells, strong, columns, rows)
    .filter(
      (one) =>
        one.count >= LEAST * scale ** 2 ||
        one.strong >= LEAST_STRONG * scale ** 2
    )
    .map(({ count: clear, left, top, right, bottom }) => ({
      count: clear,
      rect: [left, top, right - left, bottom - top].map(
        (value) => value * CELL
      ),
    }))
    .toSorted((one, two) => two.count - one.count);
  const difference = { width, height, pixels: shown };
  return {
    share: all ? count / all : 0,
    areas,
    picture: () => encode(difference),
    parts: () =>
      Object.entries({ original: a, native: b, difference }).map(
        ([kind, one]) => [kind, cut(one, around(areas, scale))]
      ),
  };
}

/** The place of all areas together in pixels, with a little around it. */
function around(areas, scale) {
  const sides = areas.map(({ rect: [x, y, w, h] }) => [x, y, x + w, y + h]);
  const first = (i) => Math.min(...sides.map((one) => one[i]));
  const last = (i) => Math.max(...sides.map((one) => one[i]));
  return {
    x: Math.round((first(0) - AROUND) * scale),
    y: Math.round((first(1) - AROUND) * scale),
    width: Math.round((last(2) - first(0) + 2 * AROUND) * scale),
    height: Math.round((last(3) - first(1) + 2 * AROUND) * scale),
  };
}

/** Cells that touch each other, as areas. */
function joined(cells, strong, columns, rows) {
  const known = new Uint8Array(cells.length);
  const areas = [];
  for (let first = 0; first < cells.length; first++) {
    if (!cells[first] || known[first]) continue;
    known[first] = 1;
    const area = {
      ...{ count: 0, strong: 0 },
      ...{ left: columns, top: rows, right: 0, bottom: 0 },
    };
    const next = [first];
    while (next.length) {
      const i = next.pop();
      const [x, y] = [i % columns, Math.floor(i / columns)];
      area.count += cells[i];
      area.strong += strong[i];
      area.left = Math.min(area.left, x);
      area.top = Math.min(area.top, y);
      area.right = Math.max(area.right, x + 1);
      area.bottom = Math.max(area.bottom, y + 1);
      for (
        let row = Math.max(0, y - 1);
        row <= Math.min(rows - 1, y + 1);
        row++
      )
        for (
          let column = Math.max(0, x - 1);
          column <= Math.min(columns - 1, x + 1);
          column++
        ) {
          const other = row * columns + column;
          if (!cells[other] || known[other]) continue;
          known[other] = 1;
          next.push(other);
        }
    }
    areas.push(area);
  }
  return areas;
}
