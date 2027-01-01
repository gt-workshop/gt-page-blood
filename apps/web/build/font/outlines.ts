/** The outlines of glyphs, and how they vary with the weight. */

/** The streams of numbers in `glyf`, as WOFF2 writes that table: how many contours each glyph has, and so on. */
const STREAMS = 7;
const [CONTOURS, POINTS, FLAGS, PLACES, PARTS, BOXES, HINTS] = [
  0, 1, 2, 3, 4, 5, 6,
] as const;
const HEADER = 8 + STREAMS * 4;
/** What a part of a composed glyph says about itself. */
const WORDS = 0x1;
const SCALE = 0x8;
const MORE = 0x20;
const TWO_SCALES = 0x40;
const MATRIX = 0x80;
const HINTED = 0x100;

export class Outlines {
  private readonly table: Buffer;
  private readonly count: number;
  private readonly streams: Buffer[] = [];
  /** Which glyphs have contours that overlap, if the font says so. */
  private readonly overlaps: Buffer;
  /** Where each glyph ends in each stream. */
  private readonly ends: number[][] = [];
  /** The glyphs that others are put together from. */
  private readonly parts = new Map<number, number[]>();

  constructor(table: Buffer) {
    this.table = table;
    this.count = table.readUInt16BE(4);
    let start = HEADER;
    for (let i = 0; i < STREAMS; i++) {
      const length = table.readUInt32BE(8 + i * 4);
      this.streams.push(table.subarray(start, (start += length)));
    }
    this.overlaps = table.subarray(start);
    const at = [0, 0, 0, 0, 0, this.marks, 0];
    for (let glyph = 0; glyph < this.count; glyph++) {
      this.pass(glyph, at);
      this.ends.push(at.slice());
    }
  }

  /** How long the list is that says which glyphs have a box of their own. */
  private get marks() {
    return Math.ceil(this.count / 32) * 4;
  }

  /** Moves past a glyph in every stream. */
  private pass(glyph: number, at: number[]) {
    const [contours, points, flags, places, parts, boxes] = this.streams;
    const next = (stream: Buffer, which: number) => {
      const first = stream[at[which]!++]!;
      if (first === 253) return stream.readUInt16BE((at[which]! += 2) - 2);
      if (first === 255) return stream[at[which]!++]! + 253;
      if (first === 254) return stream[at[which]!++]! + 506;
      return first;
    };
    const count = contours!.readInt16BE(at[CONTOURS]!);
    at[CONTOURS]! += 2;
    let isHinted = count > 0;
    if (count > 0) {
      let all = 0;
      for (let i = 0; i < count; i++) all += next(points!, POINTS);
      for (let i = 0; i < all; i++) {
        const kind = flags![at[FLAGS]!++]! & 127;
        at[PLACES]! += kind < 84 ? 1 : kind < 120 ? 2 : kind < 124 ? 3 : 4;
      }
    } else if (count < 0) {
      const own: number[] = [];
      let flag = MORE;
      while (flag & MORE) {
        flag = parts!.readUInt16BE(at[PARTS]!);
        own.push(parts!.readUInt16BE(at[PARTS]! + 2));
        at[PARTS]! += 4 + (flag & WORDS ? 4 : 2);
        if (flag & SCALE) at[PARTS]! += 2;
        else if (flag & TWO_SCALES) at[PARTS]! += 4;
        else if (flag & MATRIX) at[PARTS]! += 8;
        isHinted ||= (flag & HINTED) !== 0;
      }
      this.parts.set(glyph, own);
    }
    if (isHinted) at[HINTS]! += next(places!, PLACES);
    if (isSet(boxes!, glyph)) at[BOXES]! += 8;
  }

  /** Adds the glyphs that these are put together from. */
  addParts(glyphs: Set<number>) {
    // A set goes on with what is added to it meanwhile.
    for (const glyph of glyphs)
      for (const part of this.parts.get(glyph) ?? []) glyphs.add(part);
  }

  /** The table without the outlines of all other glyphs, which are empty then. */
  keep(glyphs: Set<number>): Buffer {
    const kept = this.streams.map((): Buffer[] => []);
    const [contours, marks] = [
      Buffer.alloc(this.streams[CONTOURS]!.length),
      Buffer.alloc(this.marks),
    ];
    const overlaps = Buffer.alloc(this.overlaps.length);
    kept[BOXES]!.push(marks);
    for (const glyph of Array.from(glyphs).sort((a, b) => a - b)) {
      const end = this.ends[glyph]!;
      const start = this.ends[glyph - 1] ?? [0, 0, 0, 0, 0, this.marks, 0];
      for (const [i, stream] of this.streams.entries()) {
        const own = stream.subarray(start[i], end[i]);
        if (i === CONTOURS) contours.set(own, start[i]);
        else kept[i]!.push(own);
      }
      if (isSet(this.streams[BOXES]!, glyph)) set(marks, glyph);
      if (isSet(this.overlaps, glyph)) set(overlaps, glyph);
    }
    kept[CONTOURS]!.push(contours);
    const streams = kept.map((parts) => Buffer.concat(parts));
    const head = Buffer.from(this.table.subarray(0, HEADER));
    for (const [i, { length }] of streams.entries())
      head.writeUInt32BE(length, 8 + i * 4);
    return Buffer.concat([head, ...streams, overlaps]);
  }
}

const isSet = (marks: Buffer, glyph: number) =>
  ((marks[glyph >> 3] ?? 0) & (128 >> (glyph & 7))) !== 0;
const set = (marks: Buffer, glyph: number) => {
  marks[glyph >> 3]! |= 128 >> (glyph & 7);
};

/** The table `gvar`, without how all other glyphs vary. */
export function keepVariations(table: Buffer, glyphs: Set<number>): Buffer {
  const count = table.readUInt16BE(12);
  const isLong = (table.readUInt16BE(14) & 1) === 1;
  const start = table.readUInt32BE(16);
  const width = isLong ? 4 : 2;
  const place = (i: number) =>
    isLong
      ? table.readUInt32BE(20 + i * 4)
      : table.readUInt16BE(20 + i * 2) * 2;
  const shared = table.subarray(
    table.readUInt32BE(8),
    table.readUInt32BE(8) + table.readUInt16BE(6) * table.readUInt16BE(4) * 2
  );
  const head = Buffer.from(table.subarray(0, 20 + (count + 1) * width));
  const own: Buffer[] = [];
  let length = 0;
  for (let glyph = 0; glyph <= count; glyph++) {
    if (isLong) head.writeUInt32BE(length, 20 + glyph * 4);
    else head.writeUInt16BE(length / 2, 20 + glyph * 2);
    if (glyph === count || !glyphs.has(glyph)) continue;
    const data = table.subarray(start + place(glyph), start + place(glyph + 1));
    own.push(data);
    length += data.length;
  }
  head.writeUInt32BE(head.length, 8);
  head.writeUInt32BE(head.length + shared.length, 16);
  return Buffer.concat([head, shared, ...own]);
}
