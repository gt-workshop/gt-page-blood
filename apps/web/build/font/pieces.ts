/**
 * Tables that point to others, as `GSUB` and `GPOS` have them: numbers of two
 * bytes, and between them the places of other tables, counted from the start
 * of the one that names them.
 */

/** A table to write. Each one inside it is written after it, and named by its place. */
export type Piece = (number | Piece)[];

/** The tables inside one that are equal are written once. */
export function write(piece: Piece): Buffer {
  const own = Buffer.alloc(piece.length * 2);
  const parts: Buffer[] = [own];
  const places = new Map<string, number>();
  let end = own.length;
  for (const [i, one] of piece.entries()) {
    if (typeof one === 'number') {
      own.writeUInt16BE(one, i * 2);
      continue;
    }
    const part = write(one);
    const key = part.toString('latin1');
    if (!places.has(key)) {
      places.set(key, end);
      parts.push(part);
      end += part.length;
    }
    own.writeUInt16BE(places.get(key)!, i * 2);
  }
  return Buffer.concat(parts);
}

/** A table to read. Its numbers count from 0. */
export class View {
  readonly table: Buffer;
  readonly start: number;

  constructor(table: Buffer, start = 0) {
    this.table = table;
    this.start = start;
  }

  number(i: number): number {
    return this.table.readUInt16BE(this.start + i * 2);
  }

  numbers(i: number, length: number): number[] {
    return Array.from({ length }, (_, k) => this.number(i + k));
  }

  /** Numbers that come after how many there are. */
  list(i: number): number[] {
    return this.numbers(i + 1, this.number(i));
  }

  /** The table whose place is here, if there is one. */
  maybe(i: number): View | undefined {
    const place = this.number(i);
    return place ? new View(this.table, this.start + place) : undefined;
  }

  to(i: number): View {
    const view = this.maybe(i);
    if (!view) throw new Error('A table that has to be there is missing');
    return view;
  }

  /** Tables whose places come after how many there are. */
  tables(i: number): View[] {
    return this.list(i).map((_, k) => this.to(i + 1 + k));
  }

  /** Four letters, which take as much as two numbers. */
  name(i: number): string {
    const at = this.start + i * 2;
    return this.table.toString('latin1', at, at + 4);
  }
}

/** Glyphs that follow each other, with a number for all of them. */
type Group = [first: number, last: number, number: number];

const groups = (view: View, i: number): Group[] =>
  Array.from(
    { length: view.number(i) },
    (_, k) => view.numbers(i + 1 + k * 3, 3) as Group
  );

/** The glyphs that a table is about, in their order. */
export function covered(view: View): number[] {
  if (view.number(0) === 1) return view.list(1);
  return groups(view, 1).flatMap(([first, last]) =>
    Array.from({ length: last - first + 1 }, (_, i) => first + i)
  );
}

/** Writes glyphs, which have to be in order. */
export function cover(glyphs: number[]): Piece {
  const found: Group[] = [];
  for (const [i, glyph] of glyphs.entries()) {
    const last = found.at(-1);
    if (last?.[1] === glyph - 1) last[1] = glyph;
    else found.push([glyph, glyph, i]);
  }
  return found.length * 3 < glyphs.length
    ? [2, found.length, ...found.flat()]
    : [1, glyphs.length, ...glyphs];
}

/** The class of each glyph. All that it doesn't have are in class 0. */
export function classes(view: View): Map<number, number> {
  const all = new Map<number, number>();
  if (view.number(0) === 1)
    for (const [i, one] of view.list(2).entries())
      all.set(view.number(1) + i, one);
  else
    for (const [first, last, one] of groups(view, 1))
      for (let glyph = first; glyph <= last; glyph++) all.set(glyph, one);
  return all;
}

/** Writes the classes of glyphs, which have to be in order. */
export function classify(all: [glyph: number, one: number][]): Piece {
  const found: Group[] = [];
  let before: Group | undefined;
  for (const [glyph, one] of all) {
    // Glyphs between two of a class are never there, so they can be in it too.
    if (before?.[2] === one) before[1] = glyph;
    else found.push((before = [glyph, glyph, one]));
  }
  const named = found.filter(([, , one]) => one);
  return [2, named.length, ...named.flat()];
}
