/** How wide glyphs are, and how that varies with the weight: the tables `hmtx` and `HVAR`. */
import { clearRows, variationKey } from './variations.ts';

/**
 * The widths of these glyphs, and how far they begin from the left. All others
 * get 0. Only the first `long` glyphs have a width of their own: after them,
 * all have that of the last one.
 */
export function keepWidths(
  table: Buffer,
  long: number,
  glyphs: Set<number>
): Buffer {
  const kept = Buffer.from(table);
  const count = long + (table.length - long * 4) / 2;
  for (let glyph = 0; glyph < count; glyph++) {
    // The last width is there for the others too.
    if (glyphs.has(glyph) || glyph === long - 1) continue;
    const isLong = glyph < long;
    const at = isLong ? glyph * 4 : (long + glyph) * 2;
    kept.fill(0, at, at + (isLong ? 4 : 2));
  }
  return kept;
}

/** How the widths of these glyphs vary. */
export function keepWidthVariations(
  table: Buffer,
  glyphs: Set<number>
): Buffer {
  const kept = Buffer.from(table);
  // It names a row of the store for each glyph. If widths don't vary, there is none.
  const list = table.readUInt32BE(8);
  if (!list) return kept;
  const [isLong, format] = [table[list] === 1, table[list + 1]!];
  const count = isLong
    ? table.readUInt32BE(list + 2)
    : table.readUInt16BE(list + 2);
  const start = list + (isLong ? 6 : 4);
  const size = ((format >> 4) & 3) + 1;
  const row = 2 ** ((format & 15) + 1);
  const used = new Set([0]);
  for (let glyph = 0; glyph < count; glyph++) {
    const at = start + glyph * size;
    if (!glyphs.has(glyph)) {
      kept.fill(0, at, at + size);
      continue;
    }
    const entry = table.readUIntBE(at, size);
    used.add(variationKey(Math.floor(entry / row), entry % row));
  }
  clearRows(kept.subarray(table.readUInt32BE(4)), used);
  return kept;
}
