/** The rules by which a font moves glyphs closer, and marks onto letters, in its table `GPOS`. */
import { Layout, type Rule } from './layout.ts';
import {
  classes,
  classify,
  cover,
  covered,
  type Piece,
  type View,
} from './pieces.ts';
import { variationKey } from './variations.ts';

/** `used` gets the rows of `GDEF` that say how the distances vary. */
export const readDistances = (table: Buffer, used: Set<number>) =>
  new Layout(table, 9, (kind, rule) => {
    const vary = variations(used);
    if (kind === 2)
      return [
        rule.number(0) === 1 ? pairs(rule, vary) : classPairs(rule, vary),
      ];
    if (kind === 4 || kind === 6) return [marks(kind, rule, vary)];
    throw new Error(`Nothing here reads distances of the kind ${kind}`);
  });

/** Says that a number varies with the weight. */
const VARIES = 0x8000;

/** Where `GDEF` says how a number varies, if it does. */
type Vary = (view: View | undefined) => Piece | number;

const variations =
  (used: Set<number>): Vary =>
  (view) => {
    if (!view) return 0;
    const [group, row, kind] = view.numbers(0, 3);
    if (kind !== VARIES) throw new Error('Nothing here reads such distances');
    used.add(variationKey(group!, row!));
    return [group!, row!, kind];
  };

/** Which values a pair has: a bit for each, where the upper four are about how the others vary. */
class Values {
  private readonly bits: number[];
  private readonly vary: Vary;

  constructor(formats: number[], vary: Vary) {
    this.vary = vary;
    this.bits = formats.flatMap((format) =>
      Array.from({ length: 8 }, (_, i) => i).filter((i) => format & (1 << i))
    );
  }

  get length() {
    return this.bits.length;
  }

  read(view: View, at: number): Piece {
    return this.bits.map((bit, i) =>
      bit < 4 ? view.number(at + i) : this.vary(view.maybe(at + i))
    );
  }
}

/** Pairs of two glyphs. Each first glyph has a set of second ones. */
function pairs(rule: View, vary: Vary): Rule {
  const formats = rule.numbers(2, 2);
  const values = new Values(formats, vary);
  const first = covered(rule.to(1));
  const sets = rule.tables(4);
  return {
    kind: 2,
    write(glyphs) {
      const all = new Set(glyphs);
      const own = first.flatMap((glyph, i) => {
        if (!all.has(glyph)) return [];
        const set = sets[i]!;
        const seconds = Array.from(
          { length: set.number(0) },
          (_, k) => 1 + k * (1 + values.length)
        ).filter((at) => all.has(set.number(at)));
        if (!seconds.length) return [];
        const list = seconds.flatMap((at): Piece => [
          set.number(at),
          ...values.read(set, at + 1),
        ]);
        return [{ glyph, piece: [seconds.length, ...list] }];
      });
      if (!own.length) return;
      const firsts = cover(own.map(({ glyph }) => glyph));
      const pieces = own.map(({ piece }) => piece);
      return [1, firsts, ...formats, own.length, ...pieces];
    },
  };
}

/** Pairs of two classes: a row for each first class, with values for each second one. */
function classPairs(rule: View, vary: Vary): Rule {
  const formats = rule.numbers(2, 2);
  const values = new Values(formats, vary);
  const all = new Set(covered(rule.to(1)));
  const [first, second] = [classes(rule.to(4)), classes(rule.to(5))];
  const width = rule.number(7);
  return {
    kind: 2,
    write(glyphs) {
      const own = glyphs.filter((glyph) => all.has(glyph));
      if (!own.length) return;
      const [rows, columns] = [used(own, first), used(glyphs, second)];
      return [
        2,
        cover(own),
        ...formats,
        classify(own.map((one) => [one, rows.indexOf(first.get(one) ?? 0)])),
        classify(
          glyphs.map((one) => [one, columns.indexOf(second.get(one) ?? 0)])
        ),
        rows.length,
        columns.length,
        ...rows.flatMap((row) =>
          columns.flatMap((column) =>
            values.read(rule, 8 + (row * width + column) * values.length)
          )
        ),
      ];
    },
  };
}

/** The classes of these glyphs. Each has its new number as its place, and class 0 stays. */
const used = (glyphs: number[], all: Map<number, number>) =>
  Array.from(new Set([0, ...glyphs.map((one) => all.get(one) ?? 0)])).sort(
    (a, b) => a - b
  );

/** Marks on letters, or on other marks. Both have points that meet, and there are several classes of them. */
function marks(kind: number, rule: View, vary: Vary): Rule {
  const [upper, lower] = [covered(rule.to(1)), covered(rule.to(2))];
  const count = rule.number(3);
  const [uppers, lowers] = [rule.to(4), rule.to(5)];
  return {
    kind,
    write(glyphs) {
      const all = new Set(glyphs);
      const marks = upper.flatMap((glyph, i) => {
        if (!all.has(glyph)) return [];
        const [one, at] = [uppers.number(1 + i * 2), uppers.to(2 + i * 2)];
        return [{ glyph, one, point: point(at, vary) }];
      });
      const ones = Array.from(new Set(marks.map(({ one }) => one))).sort(
        (a, b) => a - b
      );
      const bases = lower.flatMap((glyph, i) => {
        if (!all.has(glyph)) return [];
        const points = ones.map((one) => {
          const at = lowers.maybe(1 + i * count + one);
          return at ? point(at, vary) : 0;
        });
        return points.some(Boolean) ? [{ glyph, points }] : [];
      });
      if (!bases.length) return;
      return [
        1,
        cover(marks.map(({ glyph }) => glyph)),
        cover(bases.map(({ glyph }) => glyph)),
        ones.length,
        [
          marks.length,
          ...marks.flatMap(({ one, point }) => [ones.indexOf(one), point]),
        ],
        [bases.length, ...bases.flatMap(({ points }) => points)],
      ];
    },
  };
}

/** A point of a glyph, which can move with the weight. */
function point(view: View, vary: Vary): Piece {
  const format = view.number(0);
  if (format < 3) return view.numbers(0, 2 + format);
  return [...view.numbers(0, 3), ...[3, 4].map((i) => vary(view.maybe(i)))];
}
