/** Which glyph a character has: the table `cmap`. */

const LAST = 0xffff;

export function readCharacters(table: Buffer): Map<number, number> {
  const all = new Map<number, number>();
  for (let i = 0; i < table.readUInt16BE(2); i++) {
    const part = table.subarray(table.readUInt32BE(8 + i * 8));
    const format = part.readUInt16BE(0);
    if (format === 4) readShort(part, all);
    if (format === 12) readLong(part, all);
  }
  return all;
}

/** The characters up to U+FFFF. */
function readShort(part: Buffer, all: Map<number, number>) {
  const size = part.readUInt16BE(6);
  for (let at = 14; at < 14 + size; at += 2) {
    const start = at + 2 + size;
    const offset = start + size * 2;
    const from = part.readUInt16BE(offset);
    for (
      let character = part.readUInt16BE(start);
      character <= part.readUInt16BE(at) && character < LAST;
      character++
    ) {
      const index = character - part.readUInt16BE(start);
      const found = from
        ? part.readUInt16BE(offset + from + index * 2)
        : character;
      const glyph = found && (found + part.readUInt16BE(start + size)) & LAST;
      if (glyph) all.set(character, glyph);
    }
  }
}

/** Any characters, in groups that follow each other. */
function readLong(part: Buffer, all: Map<number, number>) {
  for (let i = 0; i < part.readUInt32BE(12); i++) {
    const at = 16 + i * 12;
    const start = part.readUInt32BE(at);
    for (let one = start; one <= part.readUInt32BE(at + 4); one++)
      all.set(one, part.readUInt32BE(at + 8) + one - start);
  }
}

/** Writes characters up to U+FFFF. */
export function writeCharacters(all: Map<number, number>): Buffer {
  /** Characters in a row whose glyphs are in a row too: the first, the last, and how far the glyphs are from them. */
  const runs: [first: number, last: number, distance: number][] = [];
  for (const [character, glyph] of Array.from(all).sort(([a], [b]) => a - b)) {
    const run = runs.at(-1);
    const distance = (glyph - character) & LAST;
    if (run?.[1] === character - 1 && run[2] === distance) run[1] = character;
    else runs.push([character, character, distance]);
  }
  runs.push([LAST, LAST, 1]);
  const count = runs.length;
  const power = Math.floor(Math.log2(count));
  const search = 2 ** (power + 1);
  // One table, for Windows, with characters of Unicode.
  const head = [0, 1, 3, 1, 0, 12];
  const sizes = [count * 2, search, power, count * 2 - search];
  const numbers = [
    ...head,
    4,
    16 + count * 8,
    0,
    ...sizes,
    ...runs.map(([, last]) => last),
    0,
    ...runs.map(([first]) => first),
    ...runs.map(([, , distance]) => distance),
    ...runs.map(() => 0),
  ];
  const table = Buffer.alloc(numbers.length * 2);
  for (const [i, number] of numbers.entries())
    table.writeUInt16BE(number, i * 2);
  return table;
}
