/**
 * Takes the light weights out of a font. A font draws its letters in the regular
 * weight, and its table `gvar` says how far the points of each letter move up to
 * the lightest weight and how far up to the heaviest. Without the first half, all
 * others look as before. HarfBuzz can do this too, but it rounds the other half,
 * and then letters look different.
 * https://learn.microsoft.com/typography/opentype/spec/gvar
 */

/** Stands before the moves of a letter when all of them are for the same points. */
const SAME_POINTS = 0x8000;
/** The peak of the moves up to the heaviest weight. */
const HEAVIEST = 0x4000;

export function withoutLight(font: Buffer): Buffer {
  const count = font.readUInt16BE(4);
  const entry = Array.from({ length: count }, (_, i) => 12 + i * 16).find(
    (at) => font.toString('latin1', at, at + 4) === 'gvar'
  );
  if (!entry) throw new Error('This font has only one weight');
  const start = font.readUInt32BE(entry + 8);
  const length = font.readUInt32BE(entry + 12);
  const moves = heavier(font.subarray(start, start + length));
  const made = Buffer.from(font);
  made.writeUInt32BE(moves.length, entry + 12);
  // What is left of the old table behind it is lost when the font is packed.
  moves.copy(made, start);
  return made;
}

/** The table without what makes letters lighter. */
function heavier(table: Buffer): Buffer {
  const axes = table.readUInt16BE(4);
  const hasLongAddresses = table.readUInt16BE(14) & 1;
  if (axes !== 1 || hasLongAddresses)
    throw new Error('This font is stored in a way that we don’t read');
  const peaks = table.readUInt32BE(8);
  const isHeavier = (peak: number) =>
    table.readInt16BE(peaks + 2 * peak) === HEAVIEST;
  const letters = table.readUInt32BE(16);
  /** Where a letter starts. Where the last one ends is the start of one more. */
  const startOf = (letter: number) =>
    letters + 2 * table.readUInt16BE(20 + 2 * letter);

  const made = Buffer.from(table);
  let end = letters;
  for (let letter = 0; letter < table.readUInt16BE(12); letter += 1) {
    const moves = table.subarray(startOf(letter), startOf(letter + 1));
    end += heavierLetter(moves, isHeavier).copy(made, end);
    // Letters start at even addresses.
    if (end % 2) made[end++] = 0;
    made.writeUInt16BE((end - letters) / 2, 22 + 2 * letter);
  }
  return made.subarray(0, end);
}

/** The moves of one letter: how many there are, a head for each, their points and then how far those move. */
function heavierLetter(
  moves: Buffer,
  isHeavier: (peak: number) => boolean
): Buffer {
  if (!moves.length) return moves;
  const count = moves.readUInt16BE(0) - SAME_POINTS;
  const heads = Array.from({ length: count }, (_, i) =>
    moves.subarray(4 + 4 * i, 8 + 4 * i)
  );
  const start = moves.readUInt16BE(2);
  let end = start + sizeOfPoints(moves.subarray(start));
  const points = moves.subarray(start, end);
  const kept = heads
    .map((head) => {
      const size = head.readUInt16BE(0);
      end += size;
      return { head, body: moves.subarray(end - size, end) };
    })
    .filter(({ head }) => isHeavier(head.readUInt16BE(2) & 0xfff));
  if (!kept.length) return Buffer.alloc(0);
  const first = Buffer.alloc(4);
  first.writeUInt16BE(SAME_POINTS + kept.length, 0);
  first.writeUInt16BE(4 + 4 * kept.length, 2);
  return Buffer.concat([
    first,
    ...kept.map(({ head }) => head),
    points,
    ...kept.map(({ body }) => body),
  ]);
}

/** How many bytes the list of points at the start of these bytes takes. */
function sizeOfPoints(bytes: Buffer): number {
  let at = 1;
  let left = bytes[0]!;
  // A count can take two bytes.
  if (left & 0x80) left = ((left & 0x7f) << 8) + bytes[at++]!;
  while (left > 0) {
    const run = bytes[at]!;
    const count = (run & 0x7f) + 1;
    at += 1 + (run & 0x80 ? 2 * count : count);
    left -= count;
  }
  return at;
}
