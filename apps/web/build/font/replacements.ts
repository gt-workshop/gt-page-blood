/** The rules by which a font puts glyphs in the place of others, in its table `GSUB`. */
import { Layout, type Rule } from './layout.ts';
import { classes, cover, covered, type Piece, type View } from './pieces.ts';

export const readReplacements = (table: Buffer) => new Layout(table, 7, read);

function read(kind: number, rule: View): Rule[] {
  if (kind === 1) return [single(rule)];
  if (kind === 4) return [ligatures(rule)];
  if (kind === 5 || kind === 6) return rows(kind, rule).map(within);
  throw new Error(`Nothing here reads replacements of the kind ${kind}`);
}

/** One glyph becomes another. */
function single(rule: View): Rule {
  const from = covered(rule.to(1));
  const to =
    rule.number(0) === 1
      ? from.map((glyph) => (glyph + rule.number(2)) & 0xffff)
      : rule.list(2);
  const all = new Map(from.map((glyph, i) => [glyph, to[i]!]));
  return {
    kind: 1,
    adds: (glyphs) =>
      Array.from(glyphs).flatMap((glyph) => all.get(glyph) ?? []),
    write(glyphs) {
      const own = glyphs.filter((glyph) => all.has(glyph));
      if (!own.length) return;
      return [2, cover(own), own.length, ...own.map((one) => all.get(one)!)];
    },
  };
}

/** Glyphs in a row become one. */
function ligatures(rule: View): Rule {
  const sets = rule.tables(2);
  const all = covered(rule.to(1)).flatMap((first, i) =>
    sets[i]!.tables(0).map((one) => ({
      first,
      // The number of glyphs counts the first one too.
      others: one.numbers(2, one.number(1) - 1),
      to: one.number(0),
    }))
  );
  const fitting = (glyphs: Set<number>) =>
    all.filter(
      ({ first, others }) =>
        glyphs.has(first) && others.every((glyph) => glyphs.has(glyph))
    );
  return {
    kind: 4,
    adds: (glyphs) => fitting(glyphs).map(({ to }) => to),
    write(glyphs) {
      const own = Map.groupBy(fitting(new Set(glyphs)), ({ first }) => first);
      if (!own.size) return;
      const sets = Array.from(own.values(), (ones): Piece => [
        ones.length,
        ...ones.map(({ to, others }) => [to, others.length + 1, ...others]),
      ]);
      return [1, cover(Array.from(own.keys())), own.size, ...sets];
    },
  };
}

/** Says which glyphs can stand at a place. */
type Test = (glyph: number) => boolean;
/** Glyphs in a row, with others before and after them. */
type Row = {
  before: Test[];
  glyphs: Test[];
  after: Test[];
  /** Which lookups run at which of the glyphs: a place and a lookup by turns. */
  runs: number[];
};

const is =
  (number: number): Test =>
  (glyph) =>
    glyph === number;
const among = (view: View): Test => {
  const all = new Set(covered(view));
  return (glyph) => all.has(glyph);
};
const ofClass = (view: View) => {
  const all = classes(view);
  return (number: number): Test =>
    (glyph) =>
      (all.get(glyph) ?? 0) === number;
};

/** Reads rows, which fonts write in several ways. */
function rows(kind: number, rule: View): Row[] {
  const format = rule.number(0);
  if (kind === 5 && format === 3) {
    const [length, count] = [rule.number(1), rule.number(2)];
    const glyphs = Array.from({ length }, (_, i) => among(rule.to(3 + i)));
    const runs = rule.numbers(3 + length, count * 2);
    return [{ before: [], glyphs, after: [], runs }];
  }
  if (kind === 5) throw new Error('Nothing here reads such rows of glyphs');
  if (format === 3) {
    const parts = new Parts(rule, 1);
    const next = () => parts.next().map((i) => among(rule.to(i)));
    const [before, glyphs, after] = [next(), next(), next()];
    return [{ before, glyphs, after, runs: parts.runs() }];
  }
  // These name single glyphs or classes, and the first one has a set of rows.
  const first = covered(rule.to(1));
  const [before, own, after] =
    format === 1 ? [is, is, is] : [2, 3, 4].map((i) => ofClass(rule.to(i)));
  const start = (i: number): Test =>
    format === 1
      ? is(first[i]!)
      : (glyph) => own!(i)(glyph) && first.includes(glyph);
  const at = format === 1 ? 2 : 5;
  return rule.list(at).flatMap((_, i) => {
    const set = rule.maybe(at + 1 + i);
    return (set?.tables(0) ?? []).map((one) => {
      const parts = new Parts(one, 0);
      const next = (test: (number: number) => Test, missing = 0) =>
        parts.next(missing).map((i) => test(one.number(i)));
      return {
        before: next(before!),
        glyphs: [start(i), ...next(own!, 1)],
        after: next(after!),
        runs: parts.runs(),
      };
    });
  });
}

/** Lists that come one after the other, each after its length. */
class Parts {
  private readonly view: View;
  private at: number;

  constructor(view: View, at: number) {
    this.view = view;
    this.at = at;
  }

  /** Where the numbers of the next list are. Some can be missing at its start. */
  next(missing = 0): number[] {
    const length = this.view.number(this.at) - missing;
    const first = this.at + 1;
    this.at = first + length;
    return Array.from({ length }, (_, i) => first + i);
  }

  runs(): number[] {
    return this.view.numbers(this.at + 1, this.view.number(this.at) * 2);
  }
}

/** Runs other lookups on glyphs in a row. */
function within({ before, glyphs: own, after, runs }: Row): Rule {
  const parts = [before, own, after];
  const pairs = Array.from({ length: runs.length / 2 }, (_, i) => ({
    place: runs[i * 2]!,
    lookup: runs[i * 2 + 1]!,
  }));
  return {
    kind: 6,
    runs(glyphs) {
      const all = Array.from(glyphs);
      const isThere = parts.flat().every((test) => all.some(test));
      return isThere ? pairs.map(({ lookup }) => lookup) : [];
    },
    write(glyphs, numbers) {
      const left = parts.map((tests) =>
        tests.map((test) => glyphs.filter(test))
      );
      if (left.flat().some((ones) => !ones.length)) return;
      // A row that runs nothing stays: it keeps the next ones from being tried.
      const own = pairs.flatMap(({ place, lookup }) => {
        const number = numbers.get(lookup);
        return number === undefined ? [] : [place, number];
      });
      const lists = left.flatMap((part): Piece => [
        part.length,
        ...part.map(cover),
      ]);
      return [3, ...lists, own.length / 2, ...own];
    },
  };
}
