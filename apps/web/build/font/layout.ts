/** What a font does with glyphs beside each other: the frame of the tables `GSUB` and `GPOS`. */
import { type Piece, View, write } from './pieces.ts';

/** One thing that a font does with some glyphs. */
export type Rule = {
  /** The number that fonts have for what it does. */
  kind: number;
  /** The glyphs that it can put in the place of these. */
  adds?(glyphs: Set<number>): number[];
  /** The lookups that it runs on these. */
  runs?(glyphs: Set<number>): number[];
  /** The rule as far as it is about these glyphs, which are in order. `numbers` has the new ones of lookups. */
  write(glyphs: number[], numbers: Map<number, number>): Piece | undefined;
};

/** Rules of which the first one that fits is used. */
type Lookup = { flag: number; marks: number[]; rules: Rule[] };

/** What a browser uses on its own, and then what our styles ask for. Everything else has no effect. */
const FEATURES = new Set(
  `ccmp locl rlig rclt rvrn liga clig calt kern mark mkmk frac numr dnom
  tnum cv05`.split(/\s+/)
);

/** Says that a script has no feature which is always on. */
const NONE = 0xffff;
/** Says that a lookup passes over some marks. Which ones is in a number at its end. */
const PASSES_MARKS = 0x10;

export class Layout {
  private readonly view: View;
  private readonly far: number;
  private readonly read: (lookup: View) => Lookup;
  private readonly lookups = new Map<number, Lookup>();
  /** The features that are used, by their number in the font. */
  private readonly features = new Map<number, number[]>();

  /** `far` is the kind of the rules that only say where the real one is. */
  constructor(
    table: Buffer,
    far: number,
    read: (kind: number, rule: View) => Rule[]
  ) {
    this.view = new View(table);
    this.far = far;
    const list = this.view.to(3);
    for (let i = 0; i < list.number(0); i++)
      if (FEATURES.has(list.name(1 + i * 3)))
        this.features.set(i, list.to(3 + i * 3).list(1));
    this.read = (lookup) => {
      const [kind, flag, count] = lookup.numbers(0, 3);
      return {
        flag: flag!,
        marks: flag! & PASSES_MARKS ? [lookup.number(3 + count!)] : [],
        rules: lookup.tables(2).flatMap((rule) => {
          if (kind !== far) return read(kind!, rule);
          const place = table.readUInt32BE(rule.start + 4);
          return read(rule.number(1), new View(table, rule.start + place));
        }),
      };
    };
  }

  private lookup(one: number): Lookup {
    const known = this.lookups.get(one);
    if (known) return known;
    const lookup = this.read(this.view.to(4).to(1 + one));
    this.lookups.set(one, lookup);
    return lookup;
  }

  /** The lookups that can run in a text with these glyphs. */
  private running(glyphs: Set<number>): number[] {
    const all = new Set(Array.from(this.features.values()).flat());
    // A set goes on with what is added to it meanwhile.
    for (const one of all)
      for (const rule of this.lookup(one).rules)
        for (const other of rule.runs?.(glyphs) ?? []) all.add(other);
    return Array.from(all).sort((a, b) => a - b);
  }

  /** Adds every glyph that these can become. */
  grow(glyphs: Set<number>) {
    let size = 0;
    while (size < glyphs.size) {
      size = glyphs.size;
      for (const one of this.running(glyphs))
        for (const rule of this.lookup(one).rules)
          for (const glyph of rule.adds?.(glyphs) ?? []) glyphs.add(glyph);
    }
  }

  /** The table as far as it is about these glyphs. */
  write(glyphs: Set<number>): Buffer {
    const order = Array.from(glyphs).sort((a, b) => a - b);
    const all = new Map<number, number>();
    const stay = this.running(glyphs).filter((one) =>
      this.lookup(one).rules.some((rule) => rule.write(order, all))
    );
    for (const [i, one] of stay.entries()) all.set(one, i);
    const lookups = stay.map((one) => {
      const { flag, marks, rules } = this.lookup(one);
      const own = rules.flatMap((rule) => {
        const piece = rule.write(order, all);
        return piece ? [write(piece)] : [];
      });
      return { kind: rules[0]!.kind, flag, marks, rules: own };
    });
    const names = this.names(all);
    const { length } = write([1, 0, ...names, 0]);
    return Buffer.concat([
      write([1, 0, ...names, length]),
      ...writeLookups(lookups, this.far),
    ]);
  }

  /** The scripts and the features, where lookups have these new numbers. */
  private names(lookups: Map<number, number>): Piece {
    const [scripts, features] = [this.view.to(2), this.view.to(3)];
    const numbers = new Map<number, number>();
    const own = Array.from(this.features).flatMap(([i, runs]): Piece => {
      const left = runs.flatMap((one) => lookups.get(one) ?? []);
      if (!left.length) return [];
      numbers.set(i, numbers.size);
      return [...features.numbers(1 + i * 3, 2), [0, left.length, ...left]];
    });
    const language = (view: View): Piece => {
      const left = view.list(2).flatMap((one) => numbers.get(one) ?? []);
      const always = numbers.get(view.number(1)) ?? NONE;
      return [0, always, left.length, ...left];
    };
    return [
      named(scripts, 0, (script) => {
        const usual = script.maybe(0);
        return [usual ? language(usual) : 0, ...named(script, 1, language)];
      }),
      [numbers.size, ...own],
    ];
  }
}

/**
 * Writes lookups, and then all of their rules. Two bytes can be too few for
 * where a rule is, so each has a small table that says it with four.
 */
function writeLookups(
  lookups: { kind: number; flag: number; marks: number[]; rules: Buffer[] }[],
  far: number
): Buffer[] {
  const numbers = [lookups.length];
  let end = 2 + lookups.length * 2;
  for (const { marks, rules } of lookups) {
    numbers.push(end);
    end += (3 + marks.length + rules.length * 5) * 2;
  }
  for (const { kind, flag, marks, rules } of lookups) {
    const first = (3 + rules.length + marks.length) * 2;
    const places = rules.map((_, i) => first + i * 8);
    numbers.push(far, flag, rules.length, ...places, ...marks);
    for (const { length } of rules) {
      const distance = end - numbers.length * 2;
      numbers.push(1, kind, distance >>> 16, distance & 0xffff);
      end += length;
    }
  }
  return [write(numbers), ...lookups.flatMap(({ rules }) => rules)];
}

/** Tables with names, after how many there are. */
const named = (view: View, at: number, piece: (one: View) => Piece): Piece => [
  view.number(at),
  ...Array.from({ length: view.number(at) }, (_, i) => at + 1 + i * 3).flatMap(
    (one): Piece => [...view.numbers(one, 2), piece(view.to(one + 2))]
  ),
];
