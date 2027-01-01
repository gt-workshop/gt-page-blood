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
