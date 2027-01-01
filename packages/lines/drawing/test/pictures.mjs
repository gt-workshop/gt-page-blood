// Lets our program draw paragraphs as chrome.mjs does, and says how two pictures differ.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FONTS } from '../../native/test/chrome.mjs';
import { root, write } from '../../native/test/ours.mjs';

/** What `lines.drawing.trial` reads about the colors and the lines of a paragraph. */
function inksOf(p) {
  const out = [['at', ...p.at]];
  // A span has the offset of the one around it unless it says another one.
  const offsets = [null];
  const add = (span, paint) => {
    const { color, fill, stroke } = paint ?? {};
    if (color) out.push(['color', span, ...color]);
    if (fill) out.push(['fill', span, ...fill]);
    offsets.push(stroke?.offset ?? offsets.at(-1));
    if (!stroke) return;
    const offset = offsets.at(-1) ?? 'auto';
    if (stroke.under) out.push(['stroke', span, 0, offset, ...stroke.color]);
    if (stroke.through) out.push(['stroke', span, 1, offset, ...stroke.color]);
  };
  add(0, p.paint);
  // The color of the text of an element goes to the elements in it.
  const colors = [p.paint?.color];
  let span = 0;
  for (const part of p.parts) {
    if (part.open) {
      colors.push(part.open.paint?.color ?? colors.at(-1));
      // Chrome shows those that are only marked in a light gray: see `build` in chrome.mjs.
      const { marked, paint = marked && { fill: [238, 238, 238] } } = part.open;
      add(++span, { ...paint, color: colors.at(-1) });
    } else if (part.close) {
      colors.pop();
      offsets.pop();
    }
  }
  return out;
}

/** A picture of these paragraphs, each of which has its place in `at`, as the program that `build` made draws them. */
export function draw(program, paragraphs, width, height, scale = 2) {
  const dir = mkdtempSync(join(tmpdir(), 'drawing-'));
  try {
    const file = join(dir, 'paragraphs.txt');
    const picture = join(dir, 'picture.png');
    writeFileSync(
      file,
      paragraphs.map((p) => write(p, scale, inksOf(p))).join('')
    );
    const fonts = join(root, 'apps/page/public/fonts');
    const names = [FONTS.text, FONTS.italic, FONTS.mono];
    execFileSync(program, [file, fonts, ...names, width, height, picture]);
    return readFileSync(picture);
  } finally {
    rmSync(dir, { recursive: true });
  }
}

/**
 * Puts things into rows on pictures of this size, each at a place in `at`, which isn't always on a whole pixel. Gives those
 * of each picture. `sizeOf` says how large one is, and those that are too large are left out.
 */
export function sheetsOf(things, sizeOf, width, height, r) {
  const ROOM = 30;
  const sheets = [];
  let [x, y, high] = [ROOM, ROOM, 0];
  for (const thing of things) {
    const [w, h] = sizeOf(thing).map((size) => Math.ceil(size) + 2 * ROOM);
    if (w > width || h > height) continue;
    if (x + w > width) [x, y, high] = [ROOM, y + high, 0];
    if (!sheets.length || y + h > height) {
      sheets.push([]);
      [x, y, high] = [ROOM, ROOM, 0];
    }
    thing.at = [x + r.of([0, 0.25, 0.5, 0.75]), y + r.of([0, 0.25, 0.5])];
    thing.box = [x - ROOM / 2, y - ROOM / 2, w - ROOM, h - ROOM];
    sheets.at(-1).push(thing);
    x += w;
    high = Math.max(high, h);
  }
  return sheets;
}

/** How many pixels in a box of one picture are of another color in a second one, and how many have any color there. */
export function differenceIn([x, y, width, height], one, other, scale = 2) {
  let [different, drawn] = [0, 0];
  for (let v = y * scale; v < (y + height) * scale; v++)
    for (let u = x * scale; u < (x + width) * scale; u++) {
      const at = (v * one.width + u) * 4;
      const [a, b] = [one, other].map((p) => p.pixels.subarray(at, at + 3));
      if (b.some((c) => c < 200)) drawn++;
      if (a.some((c, i) => Math.abs(c - b[i]) > 24)) different++;
    }
  return { different, drawn };
}
