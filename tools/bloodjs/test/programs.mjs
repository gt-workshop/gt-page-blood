// Random functions in Blood for `random.test.mjs`. They keep numbers, texts, structs, lists and options in variables, lend
// them to other functions and to blocks, change them in loops and say what is in them. All that a function does depends
// on a seed that it gets, so that one program can be asked many questions.

/** What the functions work with. Everything that is lent here comes back changed. */
export const WORKSHOP = `
@derive(Copy, Eq, Show) struct Spot { x: u64, y: u64, on: bool = false }
@derive(Eq, Show) struct Bag { n: u64 = 0, name: str = "", items: Vec<u64> = [], spot: Spot = Spot { x: 1, y: 2 }, maybe: Option<u64> = .None }
@derive(Eq, Show) enum Kind { Empty, Count(u64), Pair { a: u64, b: str }, Many(Vec<u64>) }
@derive(Eq, Show) struct Shop { bags: Vec<Bag> = [], main: Bag = Bag {}, kind: Kind = .Empty, rows: Vec<Vec<u64>> = [] }
@derive(Copy, Eq, Show) enum Way { Up, Down, By(u64) }
struct Odd { n: u64 }
struct Late { by: u64 }
struct Glance { bag: view Bag, at: u64 }
trait Sized {
    fn size(x: Self) -> u64
    fn wide(x: Self) -> u64 { (x.size() * 2 + 1) % 997 }
}
impl Sized for u64 { fn size(x: Self) -> u64 { x % 50 } }
impl Sized for Spot { fn size(x: Self) -> u64 { (x.x + x.y) % 997 } }
impl Sized for Bag { fn size(x: Self) -> u64 { (x.n + x.items.len()) % 997 } fn wide(x: Self) -> u64 { x.n % 997 } }
impl<T: Sized> Sized for Vec<T> { fn size(x: Self) -> u64 { let t: u64 = 0; for item in x { t = (t + T.wide(item)) % 997 }; t } }

fn roll(mut seed: u64, n: u64) -> u64 { seed = (seed * 48271) % 2147483647; (seed / 7) % n }
fn bump(mut n: u64, by: u64) -> u64 { n = (n + by) % 997; n }
fn turn(mut p: Spot) -> bool { p = Spot { x: p.y, y: p.x, on: !p.on }; p.on }
fn shift(mut p: Spot, by: u64) -> u64 { p.x = (p.x + by) % 997; p.x }
fn add(mut xs: Vec<u64>, x: u64) -> u64 { if xs.len() > 9 { xs.clear() }; xs.push(x); xs.len() }
fn alter(mut b: Bag, by: u64) -> u64 { b.n = (b.n + by) % 997; let _ = add(mut b.items, b.n); let _ = shift(mut b.spot, by); b.n }
fn extend(mut w: str, more: str) -> bool { if w.len() > 12 { w = "" }; w.push(more); w.len() > 6 }
fn vary(mut k: Kind, by: u64) -> u64 {
    let was = std.mem.replace(mut k, .Empty)
    k = match move was {
        .Empty => .Count(by)
        .Count(n) => if n % 3 == 0 { .Empty } else { .Count((n + by) % 997) }
        .Pair { a, b } => { b.push("p"); if b.len() > 5 { .Many([by]) } else { .Pair { a: a + 1, b } } }
        .Many(xs) => { xs.push(by); if xs.len() > 4 { .Pair { a: by, b: "m" } } else { .Many(xs) } }
    }
    by
}
fn total(xs: Vec<u64>) -> u64 { let t: u64 = 0; for x in xs { t = (t * 3 + x) % 997 }; t }
fn sum_of(b: Bag) -> u64 { (b.n + total(b.items) + b.spot.x + (b.maybe ?? 5)) % 997 }
fn made(n: u64) -> Vec<u64> { [i * 5 % 7 for i in 0..n % 6] }
fn bagged(n: u64, w: str) -> Bag { Bag { n, name: w.clone(), items: made(n), maybe: odd(n) } }
fn kind(n: u64) -> Kind { match n % 4 { 0 => .Empty, 1 => .Count(n), 2 => .Pair { a: n, b: "k$n" }, _ => .Many(made(n)) } }
fn odd(n: u64) -> Option<u64> { if n % 2 == 0 { .None } else { .Some(n) } }
fn must(n: u64) -> u64 fails { Odd } { if n % 3 == 0 { fail Odd { n } }; n }
fn same_or<T: Clone>(x: Option<T>, other: T) -> T { if x is .Some(v) { v.clone() } else { other.clone() } }
fn grown(move b: Bag) -> Bag { b.n = (b.n + 1) % 997; if b.items.len() < 9 { b.items.push(b.n % 7) }; b }
fn sorted(move xs: Vec<u64>) -> Vec<u64> { xs.sort(); xs }
fn inside(b: Bag) -> view Vec<u64> from { b } { b.items }
fn glance(b: Bag) -> Glance from { b } { Glance { bag: b, at: 1 } }
fn best(xs: Vec<Bag>) -> Option<view Bag> from { xs } {
    let out: Option<view Bag> = .None
    for x in xs { if out is .Some(o) && o.n >= x.n { continue }; out = .Some(x) }
    out
}
fn cut(w: str, n: u64) -> view str from { w } { w[0..std.num.min(n, w.len())] }
fn noted(m: Map<u64, u64>) -> str { let out = ""; for (k, v) in m.entries() { out.push("$k:$v,") }; out }
fn sizes<T: Sized>(xs: Vec<T>) -> u64 { let t: u64 = 0; for x in xs { t = (t * 2 + T.size(x)) % 997 }; t }
fn hard(n: u64) -> u64 fails { Odd, Late } { if n % 4 == 1 { fail Odd { n } }; if n % 4 == 3 { fail Late { by: n / 4 } }; n }
fn nested(b: Bag) -> Option<u64> { let n = b.maybe?; if n > 50 { return .None }; .Some((n + total(b.items)) % 997) }
fn way(n: u64) -> Way { match n % 3 { 0 => .Up, 1 => .Down, _ => .By(n % 997) } }
/// js: numbers
@derive(Copy, Eq, Show) enum Side { North, East, South, West, Inside }
fn side(n: u64) -> Side { match n % 5 { 0 => .North, 1 => .East, 2 => .South, 3 => .West, _ => .Inside } }
fn go(mut w: Way, n: u64) -> u64 {
    match w {
        .Up => { w = .Down; 1 }
        .Down => { w = .By(n % 997); 2 }
        .By(k) => { if k > 5 { w = .Up } else { w = .By(k + 1) }; k }
    }
}
fn sum(xs: [u64]) -> u64 { let t: u64 = 0; for x in xs { t = (t * 5 + x) % 997 }; t }
fn letters(w: str) -> u64 { let n: u64 = 0; for i in 0..w.len() { if w.byte(i) >= 'c' { n += 1 } }; n }
fn twice(f: || -> u64) -> u64 { let a = f(); (a * 31 + f()) % 997 }
fn each(xs: Vec<u64>, f: |u64| -> ()) { for x in xs { f(x) } }
fn until(n: u64, f: |u64| -> bool) -> u64 { for i in 0..n { if f(i) { return i } }; n }
fn work<T: std.Storable, R>(mut x: T, f: |mut T| -> R) -> R { f(mut x) }
fn both<T: std.Storable>(mut a: T, mut b: T, f: |mut T, mut T| -> ()) { f(mut a, mut b) }
// The JavaScript of these names an argument twice, in another order, or not at all.
/// js: (#0 === #1 ? 0 : #0 < #1 ? #0 + 1 : #1 + 2)
fn nearer(a: u64, b: u64) -> u64 { if a == b { 0 } else if a < b { a + 1 } else { b + 2 } }
/// js: (#1 * 3 + #0)
fn swapped(a: u64, b: u64) -> u64 { b * 3 + a }
/// js: #1
fn second(_a: u64, b: u64) -> u64 { b }
/// js: (#0.length > 2 ? #0 : #1 + #0)
fn padded(w: str, more: str) -> str { if w.len() > 2 { w.clone() } else { "$more$w" } }
`;

/** The variants of a type that is numbers in JavaScript. */
const SIDES = ['.North', '.East', '.South', '.West', '.Inside'];

/** What a function that waits says about it. */
export const WAITS = 'needs { std.tasks.Tasks }';
/** The functions that pause in a program that waits, and those that only call one of them. */
const PAUSING =
  'roll bump turn shift add alter extend vary total made odd must grown sorted hard way go sum'.split(
    ' '
  );
const CALLING = ['sum_of', 'bagged', 'kind', 'nested', 'asked'];
/** The same program where nearly every call pauses, so that all functions wait for what they call. */
export const waiting = (program) =>
  `fn pause() ${WAITS} { let _ = all { 1u64, 2u64 } }
${program.replace(
  /^(fn (\w+)(?:<[^>]*>)?\([^\n]*?\) -> [^\n{]*?)( fails \{[^}]*\})? \{/gm,
  (all, head, name, fails = '') => {
    const pauses = PAUSING.includes(name);
    if (!pauses && !CALLING.includes(name) && !/^f\d+(?:_\w+)?$/.test(name))
      return all;
    return `${head} ${WAITS}${fails} {${pauses ? ' pause();' : ''}`;
  }
)}`;

const TYPES = [
  ...['u64', 'u64', 'u64', 'bool', 'str', 'Spot', 'Spot', 'Bag', 'Bag'],
  ...['Kind', 'Vec<u64>', 'Vec<u64>', 'Vec<u64>', 'Vec<Bag>', 'Vec<Spot>'],
  ...['Option<u64>', 'Option<Bag>', 'Vec<str>', 'Shop', 'Vec<Vec<u64>>'],
  ...['(u64, str)', '(Vec<u64>, u64)', 'Map<u64, u64>', 'i64', 'i64', 'Way'],
];
/** The parts of a value that have a name. */
const PARTS = {
  Spot: { x: 'u64', y: 'u64', on: 'bool' },
  Bag: {
    ...{ n: 'u64', name: 'str', items: 'Vec<u64>', spot: 'Spot' },
    maybe: 'Option<u64>',
  },
  Shop: { bags: 'Vec<Bag>', main: 'Bag', kind: 'Kind', rows: 'Vec<Vec<u64>>' },
  '(u64, str)': { 0: 'u64', 1: 'str' },
  '(Vec<u64>, u64)': { 0: 'Vec<u64>', 1: 'u64' },
};
const isCopied = (type) =>
  ['u64', 'i64', 'bool', 'Spot', 'Way', 'Option<u64>'].includes(type);
/** A clone of a view is another view. */
const copyOf = ({ code, own }) =>
  `${code}.${own.isView && code === own.name ? 'to_owned' : 'clone'}()`;
/** Whether one of two expressions changes what the other one names. */
const meet = (a, b) => changes(a, b) || changes(b, a);
const changes = (a, b) =>
  Array.from(a.matchAll(/\bmut (\w+)/g), ([, name]) => name).some((name) =>
    b.match(/\w+/g)?.includes(name)
  );
/** How a text shows what is in a place. */
const shown = (type, code) =>
  type === 'Map<u64, u64>' ? `noted(${code})` : code;

/** Writes one function. */
class Writer {
  constructor(seed, gives = 'str') {
    this.state = seed >>> 0 || 1;
    this.names = 0;
    /** The variables that can be seen, each `{ name, type, isFixed, depth }`. Nobody can change a fixed one. */
    this.scope = [];
    /** Those that an expression can't name now, because they are lent, and those that it can't change. */
    this.lent = new Set();
    this.held = new Set();
    /** How many loops are around, what the innermost gives when it is left, and blocks that are given to a function. */
    this.loops = 0;
    this.gives = undefined;
    this.blocks = 0;
    this.depth = 0;
    /** What the function itself gives: a text, maybe a number, or a number if it doesn't fail. */
    this.answer = gives;
    /** The function that this one can call, besides those of the workshop. */
    this.helper = undefined;
  }
  roll(n) {
    this.state = (Math.imul(this.state, 1103515245) + 12345) >>> 0;
    return (this.state >>> 8) % n;
  }
  pick(list) {
    return list[this.roll(list.length)];
  }
  is(share) {
    return this.roll(1000) < share * 1000;
  }
  fresh(word) {
    return `${word}${this.names++}`;
  }

  /** The variables of a type and the parts of others that have it, as code. */
  places(type, { toChange = false } = {}) {
    const all = [];
    const walk = (own, code, of) => {
      // A list whose places are in use has to stay as long as it is.
      const isKept = toChange && own.index && code === own.name;
      if (of === type && !isKept) all.push({ code, own });
      for (const [name, part] of Object.entries(PARTS[of] ?? {}))
        walk(own, `${code}.${name}`, part);
      // A place in a list that is as long as it was.
      if (own.index && code === own.name && of.startsWith('Vec<'))
        walk(
          { ...own, index: undefined },
          `${code}[${own.index}]`,
          of.slice(4, -1)
        );
    };
    for (const own of this.scope) {
      if (own.isGone || this.lent.has(own.name)) continue;
      if (toChange && (own.isFixed || this.held.has(own.name))) continue;
      walk(own, own.name, own.type);
    }
    return all;
  }
  /** What `make` gives while nobody can name these variables, or change them. */
  while(set, names, make) {
    const added = names.filter((name) => !set.has(name));
    for (const name of added) set.add(name);
    const made = make();
    for (const name of added) set.delete(name);
    return made;
  }

  /** An expression of a type that gives a value of its own. */
  value(type, deep = 2) {
    const own = this.places(type);
    if (own.length && this.is(0.5)) {
      const place = this.pick(own);
      return isCopied(type) ? place.code : copyOf(place);
    }
    const least = {
      u64: () => this.pick(['0', '1', '2', '3', '5', '8', 'roll(mut seed, 9)']),
      bool: () => this.pick(['true', 'false', 'roll(mut seed, 2) == 0']),
      str: () => this.pick(['""', '"a"', '"bc"', '"d"']),
      Spot: () => `Spot { x: ${this.roll(9)}, y: ${this.roll(9)} }`,
      Bag: () => `Bag { n: ${this.roll(9)}, name: "b" }`,
      Kind: () => `kind(${this.roll(9)})`,
      'Option<u64>': () =>
        this.pick(['Option<u64>.None', `odd(${this.roll(9)})`]),
      'Option<Bag>': () => 'Option<Bag>.None',
      i64: () => this.pick(['0', '3', '-2', '-7', '5']),
      Shop: () => `Shop { main: Bag { n: ${this.roll(9)} } }`,
      '(u64, str)': () => `(${this.roll(9)}, "t")`,
      '(Vec<u64>, u64)': () => `([${this.roll(9)}], ${this.roll(9)})`,
      'Map<u64, u64>': () => 'Map.new()',
      Way: () => this.pick(['Way.Up', 'Way.Down', `Way.By(${this.roll(9)})`]),
    }[type];
    if (deep <= 0) return least ? least() : '[]';
    const u = () => this.value('u64', deep - 1);
    const c = () => this.value('bool', deep - 1);
    // Where nothing around says which type a number has.
    const n = () => this.typed('u64', deep - 1);
    const some = (make) =>
      Array.from({ length: this.roll(4) }, make).join(', ');
    const choose = () => {
      const cond = c();
      return `(if ${cond} { ${this.typed(type, deep - 1)} } else { ${this.typed(type, deep - 1)} })`;
    };
    const ways = {
      u64: [
        ...[least, least, choose],
        ...[() => `(${n()} + ${u()}) % 997`, () => `${n()} * ${u()} % 997`],
        () => this.viewed('Vec<u64>', (xs) => `total(${xs})`),
        () => this.viewed('Vec<u64>', (xs) => `${xs}.len()`),
        () =>
          this.viewed(
            'Vec<u64>',
            (xs) => `(${xs}.get_cloned(${u()}) ?? ${u()})`
          ),
        () => this.viewed('Bag', (b) => `sum_of(${b})`),
        () => `(${this.value('Option<u64>', deep - 1)} ?? ${u()})`,
        () => `(must(${u()}) ?? ${u()})`,
        () => `(${this.typed('i64', deep - 1)}).unsigned_abs() % 997`,
        () => this.viewed('str', (w) => `${w}.len()`),
        () =>
          this.viewed('Map<u64, u64>', (m) => `(${m}.get(${u()}) ?? ${u()})`),
        () =>
          this.viewed(
            'Vec<Bag>',
            (xs) =>
              `(if best(${xs}) is .Some(o) && o.n > ${u()} { o.n } else { ${u()} })`
          ),
        () =>
          this.viewed(
            'Vec<Vec<u64>>',
            (xs) => `${xs}.count({ row => row.len() > ${u()} })`
          ),
        () => this.changing('u64', deep),
        () => this.changing('u64', deep),
        () => this.changing('u64', deep),
        () => `nearer(${u()}, ${u()})`,
        () => `swapped(${u()}, ${u()}) % 997`,
        () => `second(${u()}, ${u()})`,
        () => this.calling(deep),
        () => this.calling(deep),
        () => `(hard(${u()}) ?? ${u()})`,
        () => this.viewed('Bag', (b) => `(nested(${b}) ?? ${u()})`),
        () =>
          this.viewed(
            this.pick(['Vec<Bag>', 'Vec<Spot>', 'Vec<u64>', 'Vec<Vec<u64>>']),
            (xs) => `sizes(${xs})`
          ),
        () => this.viewed(this.pick(['Bag', 'Spot']), (x) => `${x}.wide()`),
        () => this.viewed('str', (w) => `letters(${w})`),
        () =>
          this.viewed(
            'Vec<u64>',
            (xs) => `sum(${xs}[std.num.min(${n()}, ${xs}.len())..${xs}.len()])`
          ),
        () =>
          this.viewed(
            'Vec<u64>',
            (xs) => `(${xs}.find_index({ x => x == ${u()} }) ?? ${u()})`
          ),
        () =>
          this.viewed(
            'Vec<u64>',
            (xs) => `${xs}.fold(0u64, { a, x => (a * 2 + x) % 997 })`
          ),
        () =>
          `(match (${n()} % 3, ${n()} % 2) { (0, 1) => ${this.typed('u64', deep - 1)}, (1, _) | (_, 1) => ${u()}, (k, _) if k > 1 => ${u()}, _ => ${u()} })`,
        () =>
          this.viewed(
            'str',
            (w) =>
              `(match ${w} { "a" | "b" => ${this.typed('u64', deep - 1)}, "" => ${u()}, _ => ${u()} })`
          ),
        () =>
          `(match ${this.value('Way', deep - 1)} { .Up => ${this.typed('u64', deep - 1)}, .Down => ${u()}, .By(k) => (k + ${u()}) % 997 })`,
        () =>
          `(match try must(${u()}) { .Ok(k) => (k + ${u()}) % 997, .Err(e) => (e.n + ${u()}) % 997 })`,
        () =>
          `(match ${n()} % 3 { 0 => ${this.typed('u64', deep - 1)}, 1 => ${u()}, _ => ${u()} })`,
      ],
      bool: [
        ...[least, choose, () => `!(${c()})`],
        ...[() => `(${n()} < ${u()})`, () => `(${n()} % 3 == ${u()} % 3)`],
        ...[() => `(${c()} && ${c()})`, () => `(${c()} || ${c()})`],
        () => this.viewed('Vec<u64>', (xs) => `${xs}.contains(${u()})`),
        () => this.viewed('Vec<u64>', (xs) => `${xs}.all({ x => x < ${u()} })`),
        () => `(${this.value('Way', deep - 1)} is .By)`,
        () =>
          `(${this.value('Way', deep - 1)} == ${this.value('Way', deep - 1)})`,
        () => this.viewed('Vec<u64>', (xs) => `${xs}.any({ x => x > ${u()} })`),
        () => this.viewed('Option<Bag>', (o) => `${o} is .Some`),
        () => this.viewed('Map<u64, u64>', (m) => `${m}.contains(${u()})`),
        () =>
          this.viewed(
            'str',
            (w) => `${w}.starts_with(${this.value('str', deep - 1)})`
          ),
        () =>
          `(${this.typed('i64', deep - 1)} < ${this.value('i64', deep - 1)})`,
        () =>
          this.viewed('Bag', (b) =>
            this.viewed('Bag', (other) => `${b} == ${other}`)
          ),
        () => this.changing('bool', deep),
      ],
      str: [
        ...[
          least,
          choose,
          () => `"\${${n()}}\${${this.value('str', deep - 1)}}"`,
        ],
        () => `"\${${this.value('Spot', deep - 1)}.x}"`,
        () =>
          `padded(${this.value('str', deep - 1)}, ${this.value('str', deep - 1)})`,
        () => this.viewed('str', (w) => `cut(${w}, ${u()}).to_owned()`),
        () => `"\${${this.typed('i64', deep - 1)}}"`,
      ],
      i64: [
        ...[least, choose, () => `(${this.typed('u64', deep - 1)}).to_i64()`],
        () =>
          `(${this.typed('i64', deep - 1)} - ${this.value('i64', deep - 1)}) % 997`,
        () =>
          `${this.typed('i64', deep - 1)} * ${this.value('i64', deep - 1)} % 97`,
        () => `(${this.typed('i64', deep - 1)} / ${1 + this.roll(4)})`,
      ],
      Shop: [
        ...[least, choose],
        () =>
          `Shop { bags: ${this.value('Vec<Bag>', deep - 1)}, main: ${this.value('Bag', deep - 1)}, kind: ${this.value('Kind', deep - 1)} }`,
        () =>
          `Shop { rows: ${this.value('Vec<Vec<u64>>', deep - 1)}, ..${this.value('Shop', deep - 1)} }`,
      ],
      '(u64, str)': [least, () => `(${u()}, ${this.value('str', deep - 1)})`],
      '(Vec<u64>, u64)': [
        least,
        () => `(${this.value('Vec<u64>', deep - 1)}, ${u()})`,
      ],
      'Map<u64, u64>': [least],
      Way: [least, choose, () => `way(${u()})`, () => `Way.By(${u()})`],
      'Vec<Vec<u64>>': [
        () => `[${some(() => this.value('Vec<u64>', deep - 1))}]`,
        () =>
          this.viewed('Vec<u64>', (xs) => this.listed(xs, 'Vec<u64>', deep)),
        () => this.piece('Vec<Vec<u64>>', deep),
      ],
      Spot: [
        ...[least, choose, () => `Spot { x: ${u()}, y: ${u()}, on: ${c()} }`],
        () => `Spot { y: ${u()}, ..${this.value('Spot', deep - 1)} }`,
      ],
      Bag: [
        ...[
          least,
          choose,
          () => `bagged(${u()}, ${this.value('str', deep - 1)})`,
        ],
        () =>
          `Bag { n: ${u()}, items: ${this.value('Vec<u64>', deep - 1)}, spot: ${this.value('Spot', deep - 1)} }`,
        () => `Bag { n: ${u()}, ..${this.value('Bag', deep - 1)} }`,
        () =>
          `same_or(${this.value('Option<Bag>', deep - 1)}, ${this.value('Bag', deep - 1)})`,
        () => `grown(${this.value('Bag', deep - 1)})`,
      ],
      Kind: [
        ...[least, choose, () => `Kind.Count(${u()})`],
        () => `Kind.Many(${this.value('Vec<u64>', deep - 1)})`,
      ],
      'Vec<u64>': [
        ...[choose, () => `made(${u()})`, () => `[${some(u)}]`],
        () => `sorted(${this.value('Vec<u64>', deep - 1)})`,
        () => this.viewed('Bag', (b) => `inside(${b}).to_owned()`),
        () => this.viewed('Vec<u64>', (xs) => this.listed(xs, 'u64', deep)),
        () => this.piece('Vec<u64>', deep),
        () =>
          this.viewed(
            'Vec<u64>',
            (xs) => `${xs}.filter({ x => x % 3 != ${u()} })`
          ),
      ],
      'Vec<str>': [
        () => `[${some(() => this.value('str', deep - 1))}]`,
        () => this.viewed('Vec<u64>', (xs) => this.listed(xs, 'str', deep)),
        () => this.piece('Vec<str>', deep),
      ],
      'Vec<Bag>': [
        () => `[${some(() => this.value('Bag', deep - 1))}]`,
        () => this.viewed('Vec<u64>', (xs) => this.listed(xs, 'Bag', deep)),
        () => this.piece('Vec<Bag>', deep),
      ],
      'Vec<Spot>': [
        () => `[${some(() => this.value('Spot', deep - 1))}]`,
        () => this.viewed('Vec<u64>', (xs) => this.listed(xs, 'Spot', deep)),
        () => this.piece('Vec<Spot>', deep),
      ],
      'Option<u64>': [
        ...[least, choose, () => `odd(${u()})`],
        () => this.viewed('Vec<u64>', (xs) => `${xs}.get_cloned(${u()})`),
        () =>
          this.viewed('Vec<u64>', (xs) => `${xs}.find({ x => x > ${u()} })`),
        () => this.changing('Option<u64>', deep),
      ],
      'Option<Bag>': [
        ...[least, choose],
        () => `Option<Bag>.Some(${this.value('Bag', deep - 1)})`,
        () => this.viewed('Vec<Bag>', (xs) => `${xs}.get_cloned(${u()})`),
      ],
    }[type];
    return this.pick(ways)() ?? this.value(type, 0);
  }
  /** The same where nothing around says which type a number or a list has. */
  typed(type, deep) {
    const code = this.value(type, deep);
    if (type === 'u64' && /^\d+$/.test(code)) return `${code}u64`;
    if (type === 'i64' && /^-?\d+$/.test(code)) return `(${code}i64)`;
    return /^[[(M]/.test(code) && !code.startsWith('(if') && !isCopied(type)
      ? `{ let some: ${type} = ${code}; some }`
      : code;
  }
  /** An expression about something that is only looked at. */
  viewed(type, make) {
    const all = this.places(type);
    if (!all.length) return undefined;
    const { code, own } = this.pick(all);
    return this.while(this.held, [own.name], () => make(code));
  }
  /** Some of the items of a list, in one of their own. */
  piece(type, deep) {
    return this.viewed(type, (xs) => {
      const at = `std.num.min(${this.value('u64', deep - 1)}, ${xs}.len())`;
      return this.pick([
        `${xs}.slice(${at}, ${xs}.len())`,
        `${xs}.slice(0, ${at})`,
        `${xs}[${at}..${xs}.len()].to_vec()`,
        `${xs}.slice(0, ${xs}.len())`,
      ]);
    });
  }
  listed(xs, type, deep) {
    const name = this.fresh('x');
    return this.within([{ name, type: 'u64', isFixed: true }], () => {
      const item = this.value(type, deep - 1);
      const when = this.is(0.4) ? ` if ${this.value('bool', deep - 1)}` : '';
      return `[${item} for ${name} in ${xs}${when}]`;
    });
  }
  /** An expression that also changes something: a call that something is lent to. */
  changing(type, deep) {
    const ways = {
      u64: [
        ...[
          ['u64', 'bump'],
          ['u64', 'bump'],
          ['Spot', 'shift'],
        ],
        ...[
          ['Vec<u64>', 'add'],
          ['Bag', 'alter'],
          ['Kind', 'vary'],
          ['Way', 'go'],
        ],
      ],
      bool: [
        ['Spot', 'turn'],
        ['str', 'extend', 'str'],
      ],
      'Option<u64>': [['Vec<u64>', undefined]],
    }[type];
    const [of, name, takes = 'u64'] = this.pick(ways);
    const all = this.places(of, { toChange: true });
    if (!all.length) return undefined;
    const { code, own } = this.pick(all);
    return this.while(this.lent, [own.name], () => {
      if (!name) return `${code}.try_pop()`;
      if (name === 'turn') return `turn(mut ${code})`;
      return `${name}(mut ${code}, ${this.value(takes, deep - 1)})`;
    });
  }

  /** A call of the function that was written for this one. */
  calling(deep) {
    if (!this.helper) return undefined;
    const all = this.places('Bag', { toChange: true });
    if (!all.length) return undefined;
    const { code, own } = this.pick(all);
    return this.while(this.lent, [own.name], () => {
      const given = this.viewed(
        'Vec<u64>',
        (xs) =>
          `${this.helper}(mut seed, mut ${code}, ${xs}, ${this.value('Bag', deep - 1)})`
      );
      return given && `(${given} ?? ${this.value('u64', deep - 1)})`;
    });
  }

  ask() {
    const code = this.calling(2);
    return code && this.kept('u64', code);
  }

  /** What `make` gives with more variables, which are gone afterwards. */
  within(more, make) {
    const length = this.scope.length;
    this.scope.push(...more);
    this.depth++;
    const made = make();
    this.depth--;
    this.scope.length = length;
    return made;
  }
  /** Some statements in a block of their own. */
  block(size, more = []) {
    return this.within(more, () =>
      Array.from({ length: 1 + this.roll(size) }, () =>
        this.statement(size - 1)
      )
        .join('\n')
        .replaceAll('\n', '\n    ')
    );
  }
  /** The same for a block that is given to a function, which ends with a value. */
  given(size, params, type) {
    this.blocks++;
    const loops = this.loops;
    this.loops = 0;
    const code = this.within(params, () => {
      const steps = Array.from({ length: this.roll(size + 1) }, () =>
        this.statement(size - 1)
      );
      if (type) steps.push(this.typed(type, 2));
      else if (!steps.length) steps.push(this.statement(0));
      return steps.join('\n').replaceAll('\n', '\n    ');
    });
    this.loops = loops;
    this.blocks--;
    const names = params.map(({ name, isLent }) =>
      isLent ? `mut ${name}` : name
    );
    return `{ ${names.join(', ')}${names.length ? ' ' : ''}=>\n    ${code}\n}`;
  }

  statement(size) {
    const ways = [
      ...Array(6).fill('declare'),
      ...['assign', 'assign', 'assign', 'assign', 'change', 'change', 'change'],
      ...['tell', 'tell', 'push', 'push', 'exchange', 'move', 'part'],
      ...['give', 'give', 'split', 'swap', 'order', 'order', 'note', 'note'],
      ...['need', 'need', 'otherwise', 'otherwise', 'caught', 'arrange'],
      ...['glance', 'glance', 'glance', 'fork', 'fork'],
      ...(this.helper ? ['ask', 'ask', 'ask'] : []),
      ...(size > 0
        ? ['when', 'when', 'count', 'count', 'walk', 'walk', 'walk', 'renew']
        : []),
      ...(size > 0
        ? [
            'again',
            'twice',
            'each',
            'until',
            'work',
            'work',
            'both',
            'attempt',
            'choose',
            'numbered',
            'open',
            'index',
          ]
        : []),
      ...(size > 0
        ? [
            'spend',
            'unpack',
            'look',
            'best',
            'find',
            'spin',
            'drain',
            'notes',
            'late',
            'reopen',
            'reopen',
            'scan',
          ]
        : []),
      ...(this.loops ? ['leave', 'leave'] : []),
      ...(this.blocks ? [] : ['end']),
    ];
    return this[this.pick(ways)](size) ?? this.declare();
  }
  declare() {
    const type = this.pick(TYPES);
    return this.kept(type, this.value(type, 2));
  }
  /** Something that can be changed, and an expression for it that doesn't name it where it must not. */
  changed(types, make) {
    const all = this.places(this.pick(types), { toChange: true });
    if (!all.length) return undefined;
    const { code, own } = this.pick(all);
    return make(code, own);
  }
  assign() {
    const type = this.pick([
      'u64',
      'u64',
      'u64',
      'bool',
      'str',
      'Spot',
      'Bag',
      'Kind',
      'Vec<u64>',
      'Option<u64>',
      'Option<Bag>',
      'i64',
      'Shop',
      'Vec<Vec<u64>>',
      '(Vec<u64>, u64)',
    ]);
    return this.changed([type], (code) =>
      type === 'u64' && this.is(0.5)
        ? `${code} = (${code} + ${this.value('u64', 2)}) % 997`
        : `${code} = ${this.value(type, 2)}`
    );
  }
  change() {
    const code = this.changing(this.pick(['u64', 'u64', 'bool']), 2);
    return code && `let _ = ${code}`;
  }
  tell() {
    const type = this.pick([
      'u64',
      'str',
      'Spot',
      'Bag',
      'Kind',
      'Vec<u64>',
      'Vec<Bag>',
      'Option<u64>',
      'bool',
      'Option<Bag>',
      'Vec<str>',
      'Vec<Spot>',
      'i64',
      'Shop',
      'Vec<Vec<u64>>',
      '(u64, str)',
      '(Vec<u64>, u64)',
      'Map<u64, u64>',
    ]);
    const all = this.places(type);
    if (!all.length) return `out.push("\${${this.typed('u64', 1)}} ")`;
    return `out.push("\${${shown(type, this.pick(all).code)}} ")`;
  }
  push() {
    const type = this.pick(['u64', 'u64', 'Bag', 'Spot', 'str', 'Vec<u64>']);
    return this.changed([`Vec<${type}>`], (code, own) => {
      const item = this.while(this.lent, [own.name], () => this.value(type, 2));
      return `if ${code}.len() < 9 { ${code}.push(${item}) }`;
    });
  }
  exchange() {
    const type = this.pick([
      'Vec<u64>',
      'str',
      'Option<u64>',
      'u64',
      'Spot',
      'Bag',
    ]);
    return this.changed([type], (code, own) => {
      const canBeEmpty = ['Vec<u64>', 'str', 'Option<u64>', 'u64'].includes(
        type
      );
      const [name, isTaken] = [this.fresh('v'), canBeEmpty && this.is(0.6)];
      const made = isTaken
        ? `std.mem.take(mut ${code})`
        : `std.mem.replace(mut ${code}, ${this.while(this.lent, [own.name], () => this.value(type, 1))})`;
      this.scope.push({ name, type, depth: this.depth, blocks: this.blocks });
      return `let ${name}: ${type} = ${made}`;
    });
  }
  /** Variables of this block whose value can go elsewhere. */
  leaving(types) {
    return this.scope.filter(
      (own) =>
        (types?.includes(own.type) ?? !isCopied(own.type)) &&
        ![own.isGone, own.isFixed, own.isLent].some(Boolean) &&
        own.depth === this.depth &&
        own.blocks === this.blocks &&
        !this.held.has(own.name) &&
        !this.lent.has(own.name)
    );
  }
  /** Another name for a value, whose old one is gone. */
  move() {
    const all = this.leaving();
    if (!all.length) return undefined;
    const own = this.pick(all);
    own.isGone = true;
    const name = this.fresh('v');
    this.scope.push({ ...own, isGone: false, name });
    return `let ${name}: ${own.type} = ${own.name}`;
  }
  /** Gives a value, or a part of it, to a function or a struct that keeps it. */
  give() {
    const all = this.leaving(['Bag', 'Vec<u64>', 'Shop', '(Vec<u64>, u64)']);
    if (!all.length) return undefined;
    const own = this.pick(all);
    own.isGone = true;
    const { name } = own;
    const [type, code] = this.pick(
      {
        Bag: [
          ...[
            ['Bag', `grown(${name})`],
            ['Vec<u64>', `${name}.items`],
          ],
          ...[
            ['Vec<Bag>', `[${name}]`],
            ['Shop', `Shop { main: ${name} }`],
          ],
        ],
        'Vec<u64>': [
          ...[
            ['Vec<u64>', `sorted(${name})`],
            ['Bag', `Bag { items: ${name} }`],
          ],
          ...[
            ['Vec<Vec<u64>>', `[${name}]`],
            ['Kind', `Kind.Many(${name})`],
          ],
          ['(Vec<u64>, u64)', `(${name}, 4)`],
        ],
        Shop: [
          ['Bag', `${name}.main`],
          ['Vec<Bag>', `${name}.bags`],
        ],
        '(Vec<u64>, u64)': [['Vec<u64>', `${name}.0`]],
      }[own.type]
    );
    return this.kept(type, code);
  }
  /** Both parts of a tuple, each in a variable. */
  split() {
    const type = this.pick(['(u64, str)', '(Vec<u64>, u64)']);
    const all = this.leaving([type]);
    const own = all.length && this.is(0.5) ? this.pick(all) : undefined;
    const code = own?.name ?? this.value(type, 2);
    if (own) own.isGone = true;
    const names = Object.values(PARTS[type]).map((part) => {
      const name = this.fresh('v');
      this.scope.push({
        name,
        type: part,
        depth: this.depth,
        blocks: this.blocks,
      });
      return name;
    });
    return `let (${names.join(', ')}): ${type} = ${code}`;
  }
  swap() {
    const type = this.pick(['u64', 'Bag', 'Vec<u64>', 'str', 'Spot']);
    return this.changed([type], (one, first) =>
      this.changed([type], (two, second) =>
        first.name === second.name
          ? undefined
          : `std.mem.swap(mut ${one}, mut ${two})`
      )
    );
  }
  /** Changes the order or the number of a list's items. */
  order() {
    const type = this.pick(['u64', 'u64', 'Bag', 'Spot']);
    return this.changed([`Vec<${type}>`], (code, own) => {
      const ways = [
        ...[
          () => `${code}.reverse()`,
          () => `${code}.truncate(${this.roll(6)})`,
        ],
        () => `if ${code}.len() > 1 { ${code}.swap(0, ${code}.len() - 1) }`,
        () =>
          this.kept(
            type,
            `${code}.remove(${this.roll(3)}) ?? ${this.while(this.lent, [own.name], () => this.value(type, 1))}`
          ),
        () =>
          `${code}.insert(${this.roll(3)}, ${this.while(this.lent, [own.name], () => this.value(type, 1))}) ?? ()`,
        ...(type === 'u64'
          ? [
              () => `${code}.sort()`,
              () =>
                `${code}.retain { x => ${this.while(this.lent, [own.name], () => this.within([{ name: 'x', type: 'u64', isFixed: true }], () => this.value('bool', 1)))} }`,
            ]
          : []),
      ];
      return this.pick(ways)();
    });
  }
  /** Writes something down in a map. */
  note() {
    return this.changed(['Map<u64, u64>'], (code, own) => {
      const u = () =>
        this.while(this.lent, [own.name], () => this.value('u64', 1));
      return this.pick([
        ...[
          () => `${code}.insert(${u()}, ${u()})`,
          () => `${code}.insert(${u()}, ${u()})`,
        ],
        () => this.kept('u64', `${code}.remove(${u()}) ?? ${u()}`),
        () => {
          const first = this.while(this.lent, [own.name], () =>
            this.typed('u64', 1)
          );
          const more = u();
          const by = meet(first, more) ? 2 : more;
          return `let _ = ${code}.update_or_insert(${u()}, { => ${first} }) { mut x => x = (x + ${by}) % 997 }`;
        },
      ])();
    });
  }
  /** A value put into a struct or a list and changed there, or where it came from. */
  part() {
    const all = this.places('Vec<u64>');
    if (!all.length) return undefined;
    const name = this.fresh('v');
    const code = `let ${name}: Bag = Bag { items: ${copyOf(this.pick(all))}, maybe: ${this.value('Option<u64>', 1)} }`;
    this.scope.push({
      name,
      type: 'Bag',
      depth: this.depth,
      blocks: this.blocks,
    });
    return `${code}\nlet _ = add(mut ${name}.items, ${this.value('u64', 1)})`;
  }
  /** Reads something, mostly through a value that has a view of it in itself, and changes it right after. */
  glance() {
    const type = this.pick([
      ...['Bag', 'Bag', 'Bag', 'Bag', 'Vec<Bag>', 'Vec<Bag>'],
      ...['Option<Bag>', 'Kind', 'Vec<u64>'],
    ]);
    return this.changed([type], (code, own) => {
      const [g, k] = [this.fresh('g'), this.fresh('k')];
      const made = (of) =>
        this.while(this.lent, [own.name], () => this.value(of, 1));
      const u = () => made('u64');
      const read = (b) =>
        this.pick([
          ...[`${b}.n`, `${b}.n`, `${b}.items.len()`, `${b}.spot.x`],
          ...[`(${b}.maybe ?? 3)`, `sum_of(${b})`, `total(${b}.items)`],
        ]);
      const other = this.pick([...this.places('Bag'), { code }]).code;
      const two = `${code}, ${type === 'Bag' ? other : code}`;
      const views = {
        Bag: [
          () => [`: Glance = Glance { bag: ${code}, at: ${u()} }`, `${g}.bag`],
          () => [`: Glance = glance(${code})`, `${g}.bag`],
          () => [`: (view Bag, u64) = (${code}, ${u()})`, `${g}.0`],
          () => [`: view Bag = ${code}`, g],
          () => [`: Vec<view Bag> = [${two}]`, `${g}[${this.roll(2)}]`],
          () => [
            `: view Bag = if ${made('bool')} { ${code} } else { ${other} }`,
            g,
          ],
        ],
        'Vec<u64>': [
          () => [`: view Vec<u64> = ${code}`, g],
          () => [`: (view Vec<u64>, u64) = (${code}, 2)`, `${g}.0`],
        ],
      }[type];
      const seen = {
        Bag: [
          ...[
            `match ${code} { Bag { n, items, .. } => n + items.len() }`,
            `match (${two}) { (a, b) => ${read('a')} + ${read('b')} }`,
          ],
          `{ let ${g}: Option<view Bag> = .Some(${code}); if ${g} is .Some(${k}) { ${read(k)} } else { 7 } }`,
        ],
        'Vec<Bag>': [
          `if best(${code}) is .Some(${k}) { ${read(k)} } else { 7 }`,
          `if ${code}.len() > 0 { ${read(`${code}[0]`)} } else { 7 }`,
          `for ${k} in ${code} { if ${k}.n > 3 { break ${read(k)} } } else { 7 }`,
        ],
        'Option<Bag>': [`if ${code} is .Some(${k}) { ${read(k)} } else { 7 }`],
        Kind: [
          `match ${code} { .Many(xs) => total(xs) + xs.len(), .Pair { a, b } => a + b.len(), .Count(n) => n, .Empty => 3 }`,
        ],
        'Vec<u64>': [
          `sum(${code}[0..std.num.min(${u()}, ${code}.len())])`,
          `${code}.len() * 2`,
        ],
      }[type];
      // A list whose places are in use has to stay as long as it is.
      const isKept = own.index && code === own.name;
      const change = this.pick(
        {
          Bag: [
            ...[`${code}.n = ${u()}`, `${code} = ${made('Bag')}`],
            ...[`let _ = alter(mut ${code}, ${u()})`, `${code}.items.clear()`],
          ],
          'Vec<Bag>': [
            `for x in mut ${code} { x.n = (x.n + 7) % 997 }`,
            `if ${code}.len() > 0 { ${code}[0].n = ${u()} }`,
            ...(isKept ? [] : [`${code}.clear()`, `${code}.reverse()`]),
          ],
          'Option<Bag>': [
            `${code} = .None`,
            `${code} = .Some(Bag { n: ${u()} })`,
          ],
          Kind: [`let _ = vary(mut ${code}, ${u()})`, `${code} = .Empty`],
          'Vec<u64>': [
            `for x in mut ${code} { x = (x + 7) % 997 }`,
            ...(isKept
              ? []
              : [`let _ = add(mut ${code}, ${u()})`, `${code}.clear()`]),
          ],
        }[type]
      );
      // What is looked at may also change before the block of the view ends.
      const inside = `let ${g}: u64 = ${read(k)}\n${change}\nout.push("\${${g}} ")`;
      if (type === 'Option<Bag>' && this.is(0.4))
        return `if ${code} is .Some(${k}) {\n    ${inside.replaceAll('\n', '\n    ')}\n}`;
      if (type === 'Vec<Bag>' && this.is(0.3))
        return `for ${k} in ${code} {\n    if ${k}.n > 3 {\n        ${inside.replaceAll('\n', '\n        ')}\n        break\n    }\n}`;
      if (!views || this.is(0.3))
        return `${this.kept('u64', this.pick(seen))}\n${change}`;
      const [setup, view] = this.pick(views)();
      const told = type === 'Bag' ? read(view) : `total(${view})`;
      return `let ${g}${setup}\n${this.kept('u64', told)}\n${change}`;
    });
  }
  /** A clone that stays as it is, while the value goes on under another name and changes there. */
  fork() {
    const type = this.pick([
      ...['Bag', 'Bag', 'Bag', 'Vec<u64>', 'Shop', 'Kind', 'Vec<Bag>'],
    ]);
    const all = this.leaving([type]);
    if (!all.length) return undefined;
    const own = this.pick(all);
    const clone = this.kept(type, `${own.name}.clone()`);
    own.isGone = true;
    const least = this.value(type, 0);
    const then = this.kept(
      type,
      this.pick([
        ...[own.name, own.name],
        `Option<${type}>.Some(${own.name}) ?? ${least}`,
        `if ${this.value('bool', 1)} { ${own.name} } else { ${least} }`,
      ])
    );
    const { name } = this.scope.at(-1);
    const u = this.value('u64', 1);
    const change = this.pick(
      {
        Bag: [
          ...[`${name}.n = ${u}`, `${name}.spot.x = ${u}`],
          `let _ = add(mut ${name}.items, 7)`,
          `let _ = alter(mut ${name}, 5)`,
        ],
        'Vec<u64>': [
          ...[`let _ = add(mut ${name}, 7)`, `${name}.reverse()`],
          `if ${name}.len() > 0 { ${name}[0] = ${u} }`,
        ],
        Shop: [
          ...[`let _ = alter(mut ${name}.main, 5)`, `${name}.main.n = ${u}`],
          `${name}.bags.push(Bag { n: ${u} })`,
        ],
        Kind: [`let _ = vary(mut ${name}, 5)`],
        'Vec<Bag>': [
          `if ${name}.len() > 0 { ${name}[0].n = ${u} }`,
          `${name}.push(Bag { n: ${u} })`,
          `for x in mut ${name} { let _ = alter(mut x, 3) }`,
        ],
      }[type]
    );
    return `${clone}\n${then}\n${change}`;
  }

  when(size) {
    const cond = this.value('bool', 2);
    const yes = this.block(size);
    return this.is(0.5)
      ? `if ${cond} {\n    ${yes}\n}`
      : `if ${cond} {\n    ${yes}\n} else {\n    ${this.block(size)}\n}`;
  }
  loop(make, gives) {
    const outer = this.gives;
    this.gives = gives;
    this.loops++;
    const made = make();
    this.loops--;
    this.gives = outer;
    return made;
  }
  count(size) {
    const name = this.fresh('i');
    const end = this.is(0.7)
      ? `${1 + this.roll(4)}`
      : `${this.value('u64', 1)} % 5`;
    return this.loop(
      () =>
        `for ${name}: u64 in 0..${end} {\n    ${this.block(size, [{ name, type: 'u64', isFixed: true }])}\n}`
    );
  }
  walk(size) {
    const type = this.pick(['u64', 'u64', 'u64', 'Bag', 'Spot']);
    return (() => {
      const all = this.places(`Vec<${type}>`);
      if (!all.length) return undefined;
      const { code, own } = this.pick(all);
      const name = this.fresh('x');
      return this.loop(() =>
        this.while(
          this.held,
          [own.name],
          () =>
            `for ${name} in ${code} {\n    ${this.block(size, [{ name, type, isFixed: true }])}\n}`
        )
      );
    })();
  }
  /** Changes the items of a list. */
  renew(size) {
    const type = this.pick(['u64', 'Bag', 'Spot']);
    return this.changed([`Vec<${type}>`], (code, own) => {
      const name = this.fresh('x');
      return this.loop(() =>
        this.while(
          this.lent,
          [own.name],
          () =>
            `for ${name} in mut ${code} {\n    ${this.block(size, [{ name, type, isLent: true }])}\n}`
        )
      );
    });
  }
  /** The same by their places, where others can be reached too. */
  index(size) {
    const type = this.pick(['u64', 'Bag', 'Bag', 'Spot']);
    const all = this.scope.filter(
      (own) =>
        own.type === `Vec<${type}>` &&
        !own.isGone &&
        !own.isFixed &&
        !own.index &&
        !this.lent.has(own.name) &&
        !this.held.has(own.name)
    );
    if (!all.length) return undefined;
    const own = this.pick(all);
    const name = this.fresh('i');
    own.index = name;
    const code = this.loop(
      () =>
        `for ${name} in 0..${own.name}.len() {\n    ${this.block(size, [{ name, type: 'u64', isFixed: true }])}\n}`
    );
    own.index = undefined;
    return code;
  }
  again(size) {
    const name = this.fresh('n');
    const cond = this.value('bool', 2);
    return this.loop(
      () =>
        `let ${name}: u64 = 0\nwhile ${name} < ${1 + this.roll(5)} && ${cond} {\n    ${name} += 1\n    ${this.block(size, [{ name, type: 'u64', isFixed: true }])}\n}`
    );
  }
  leave() {
    const given = this.gives ? ` ${this.typed(this.gives, 1)}` : '';
    return `if ${this.value('bool', 1)} { ${this.pick([`break${given}`, 'continue'])} }`;
  }
  end() {
    return this.is(0.3)
      ? `if ${this.value('bool', 1)} { ${this.back()} }`
      : undefined;
  }
  /** Leaves the function. */
  back() {
    const n = () => this.value('u64', 1);
    return this.pick(
      {
        str: [() => 'return "$out early"'],
        option: [() => 'return .None', () => `return .Some(${n()})`],
        fails: [() => `fail Odd { n: ${n()} }`, () => `return ${n()}`],
      }[this.answer]
    )();
  }
  /** Leaves a loop or the function, if there is one to leave here. */
  away() {
    const ways = [
      ...(this.loops ? ['continue'] : []),
      ...(this.loops && !this.gives ? ['break'] : []),
      ...(this.blocks ? [] : [this.back()]),
    ];
    return ways.length ? this.pick(ways) : undefined;
  }
  /** Goes on only with what is there. */
  need() {
    const type = this.pick(['u64', 'u64', 'Bag']);
    const away = this.away();
    if (!away) return undefined;
    const code = this.value(`Option<${type}>`, 1);
    const name = this.fresh('v');
    this.scope.push({ name, type, isFixed: true, depth: this.depth });
    return `let .Some(${name}) = ${code} else { ${away} }`;
  }
  otherwise() {
    const away = this.away();
    if (!away) return undefined;
    const code = this.pick([
      () => this.value('Option<u64>', 1),
      () => `must(${this.value('u64', 1)})`,
      () => this.viewed('Vec<u64>', (xs) => `${xs}.get_cloned(2)`),
    ])();
    return code && this.kept('u64', `${code} ?? ${away}`);
  }
  /** A call that fails in one of two ways. */
  caught() {
    const [n, by] = [this.fresh('e'), this.fresh('e')];
    const code = this.value('u64', 1);
    const arm = (name) =>
      this.within([{ name, type: 'u64', isFixed: true }], () =>
        this.is(0.3)
          ? (this.away() ?? this.typed('u64', 1))
          : this.typed('u64', 1)
      );
    return this.kept(
      'u64',
      `hard(${code}) catch { Odd { n: ${n} } => ${arm(n)}, Late { by: ${by} } => ${arm(by)} }`
    );
  }
  arrange() {
    return this.changed(['Vec<Bag>'], (code) =>
      this.pick([
        `${code}.sort_by { a, b => a.n.cmp(b.n) }`,
        `${code}.sort_by { a, b => b.items.len().cmp(a.items.len()).then(a.n.cmp(b.n)) }`,
        `${code}.sort_by_key { b => b.spot.x }`,
      ])
    );
  }

  /** Keeps what an expression gives. */
  kept(type, code) {
    const name = this.fresh('v');
    this.scope.push({ name, type, depth: this.depth, blocks: this.blocks });
    return `let ${name}: ${type} = ${code}`;
  }
  twice(size) {
    return this.kept('u64', `twice ${this.given(size, [], 'u64')}`);
  }
  each(size) {
    const name = this.fresh('x');
    return this.viewed(
      'Vec<u64>',
      (xs) =>
        `each(${xs}) ${this.given(size, [{ name, type: 'u64', isFixed: true }])}`
    );
  }
  until(size) {
    const name = this.fresh('x');
    return this.kept(
      'u64',
      `until(${1 + this.roll(6)}) ${this.given(size, [{ name, type: 'u64', isFixed: true }], 'bool')}`
    );
  }
  /** Lends something to a function that knows nothing about it, which lends it to a block. */
  work(size) {
    const type = this.pick([
      'u64',
      'u64',
      'Spot',
      'Bag',
      'Vec<u64>',
      'str',
      'Option<u64>',
      'Kind',
    ]);
    const gives = this.pick(['u64', 'bool', 'Bag', 'Vec<u64>', 'str']);
    const code = this.changed([type], (code, own) => {
      const name = this.fresh('m');
      return this.while(
        this.lent,
        [own.name],
        () =>
          `work(mut ${code}) ${this.given(size, [{ name, type, isLent: true }], gives)}`
      );
    });
    return code && this.kept(gives, code);
  }
  both(size) {
    const type = this.pick(['u64', 'Spot', 'Bag', 'Vec<u64>']);
    return this.changed([type], (one, first) =>
      this.changed([type], (two, second) => {
        if (first.name === second.name) return undefined;
        const [a, b] = [this.fresh('m'), this.fresh('m')];
        return this.while(
          this.lent,
          [first.name, second.name],
          () =>
            `both(mut ${one}, mut ${two}) ${this.given(size, [
              { name: a, type, isLent: true },
              { name: b, type, isLent: true },
            ])}`
        );
      })
    );
  }
  /** Takes a list apart, or a value of an enum, and can change what was in it. */
  spend(size) {
    const all = this.leaving(['Vec<u64>', 'Vec<Bag>', 'Vec<Vec<u64>>']);
    if (!all.length) return undefined;
    const own = this.pick(all);
    own.isGone = true;
    const name = this.fresh('x');
    return this.loop(
      () =>
        `for ${name} in move ${own.name} {\n    ${this.block(size, [{ name, type: own.type.slice(4, -1) }])}\n}`
    );
  }
  unpack(size) {
    const all = this.leaving(['Kind']);
    if (!all.length) return undefined;
    const own = this.pick(all);
    own.isGone = true;
    return this.arms(`move ${own.name}`, size, false);
  }
  /** Looks at something that stays where it is, by another name. */
  look(size) {
    const [type, from] = this.pick([
      ['Bag', 'Bag'],
      ['Vec<u64>', 'Bag'],
      ['Shop', 'Shop'],
      ['Vec<u64>', 'Vec<u64>'],
    ]);
    const all = this.places(from);
    if (!all.length) return undefined;
    const { code, own } = this.pick(all);
    const name = this.fresh('w');
    return this.while(
      this.held,
      [own.name],
      () =>
        `if ${this.value('bool', 1)} {\n    let ${name}: view ${type} = ${from === type ? code : `inside(${code})`}\n    ${this.block(size, [{ name, type, isFixed: true, isView: true }])}\n}`
    );
  }
  best(size) {
    const all = this.places('Vec<Bag>');
    if (!all.length) return undefined;
    const { code, own } = this.pick(all);
    const name = this.fresh('w');
    return this.while(this.held, [own.name], () =>
      this.within([{ name, type: 'Bag', isFixed: true, isView: true }], () => {
        const more = this.is(0.5) ? ` && ${this.value('bool', 1)}` : '';
        return `if best(${code}) is .Some(${name})${more} {\n    ${this.block(size)}\n}`;
      })
    );
  }
  /** Loops that give a value. */
  find(size) {
    const type = this.pick(['u64', 'Bag', 'bool']);
    const name = this.fresh('x');
    const code = this.viewed('Vec<u64>', (xs) => {
      const turn = this.loop(
        () =>
          this.within([{ name, type: 'u64', isFixed: true }], () => {
            const steps = this.is(0.5) ? `${this.block(size)}\n    ` : '';
            return `${steps}if ${this.value('bool', 2)} { break ${this.typed(type, 1)} }`;
          }),
        type
      );
      return `for ${name} in ${xs} {\n    ${turn}\n} else { ${this.typed(type, 1)} }`;
    });
    return code && this.kept(type, code);
  }
  spin(size) {
    const [type, name] = [
      this.pick(['u64', 'Vec<u64>', 'str']),
      this.fresh('n'),
    ];
    const turn = this.loop(
      () =>
        this.within([{ name, type: 'u64', isFixed: true }], () => {
          const end = `if ${name} > ${this.roll(4)} || ${this.value('bool', 1)} { break ${this.typed(type, 1)} }`;
          return `${end}\n    ${this.block(size)}`;
        }),
      type
    );
    return `let ${name}: u64 = 0\n${this.kept(type, `loop {\n    ${name} += 1\n    ${turn}\n}`)}`;
  }
  drain(size) {
    const type = this.pick(['u64', 'Bag']);
    return this.changed([`Vec<${type}>`], (code, own) => {
      const name = this.fresh('x');
      return this.loop(() =>
        this.while(
          this.lent,
          [own.name],
          () =>
            `while ${code}.try_pop() is .Some(${name}) {\n    ${this.block(size, [{ name, type, isFixed: true }])}\n}`
        )
      );
    });
  }
  /** Reads a map from the first to the last. */
  notes(size) {
    const all = this.places('Map<u64, u64>');
    if (!all.length) return undefined;
    const { code, own } = this.pick(all);
    const [k, v] = [this.fresh('k'), this.fresh('x')];
    return this.loop(() =>
      this.while(
        this.held,
        [own.name],
        () =>
          `for (${k}, ${v}) in ${code}.entries() {\n    ${this.block(
            size,
            [k, v].map((name) => ({ name, type: 'u64', isFixed: true }))
          )}\n}`
      )
    );
  }
  /** Something that happens when the block is left. */
  late(size) {
    const [loops, blocks] = [this.loops, this.blocks];
    this.loops = 0;
    this.blocks++;
    const last = this.within([], () => this.statement(0));
    this.loops = loops;
    this.blocks = blocks;
    return `if ${this.value('bool', 1)} {\n    defer {\n        ${last.replaceAll('\n', '\n        ')}\n    }\n    ${this.block(size)}\n}`;
  }
  /** Something that may fail after it has changed something. */
  attempt(size) {
    const [type, name] = [
      this.pick(['u64', 'u64', 'str', 'Vec<u64>']),
      this.fresh('e'),
    ];
    this.blocks++;
    const loops = this.loops;
    this.loops = 0;
    const tried = this.within([], () => {
      const at = this.roll(size + 1);
      const steps = Array.from({ length: size + 1 }, (_, i) =>
        i === at
          ? `out.push("\${must(${this.value('u64', 0)})?} ")`
          : this.statement(size - 1)
      );
      return [...steps, this.typed(type, 1)]
        .join('\n')
        .replaceAll('\n', '\n    ');
    });
    this.loops = loops;
    this.blocks--;
    const caught = this.within([{ name, type: 'u64', isFixed: true }], () =>
      this.typed(type, 1)
    );
    return this.kept(
      type,
      `try {\n    ${tried}\n} catch { Odd { n: ${name} } => ${caught} }`
    );
  }
  arms(kind, size, isFixed) {
    const [n, a, b, xs] = ['x', 'x', 'w', 'x'].map((word) => this.fresh(word));
    const own = (name, type) => ({ name, type, isFixed });
    return `match ${kind} {
    .Empty => {\n    ${this.block(size)}\n    }
    .Count(${n}) => {\n    ${this.block(size, [own(n, 'u64')])}\n    }
    .Pair { a: ${a}, b: ${b} } => {\n    ${this.block(size, [own(a, 'u64'), own(b, 'str')])}\n    }
    .Many(${xs}) => {\n    ${this.block(size, [own(xs, 'Vec<u64>')])}\n    }
}`;
  }
  choose(size) {
    const all = this.places('Kind');
    if (!all.length) return undefined;
    const { code, own } = this.pick(all);
    return this.while(this.held, [own.name], () => this.arms(code, size, true));
  }
  /** Does something else for each of many numbers, or gives something else for it. */
  numbered(size) {
    const { depth } = this;
    const isSide = this.is(0.25);
    const count = isSide ? SIDES.length : 4 + this.roll(5);
    const groups = [];
    for (let n = 0; n < count; n++) {
      const name = isSide ? SIDES[n] : n;
      if (groups.length && this.is(0.2)) groups.at(-1).push(name);
      else if (this.is(0.9)) groups.push([name]);
    }
    if (this.is(0.3)) groups.reverse();
    // The others need something to be left for them.
    if (isSide) groups.pop();
    const places = this.places('u64', { toChange: true });
    let code = this.fresh('t');
    let first = `let ${code}: u64 = ${this.value('u64', 2)} % ${count}`;
    if (isSide) first = `let ${code} = side(${this.value('u64', 2)})`;
    else if (places.length && this.is(0.4)) {
      // What stands in a place can change while something is done for it.
      ({ code } = this.pick(places));
      first = `${code} = ${code} % ${count}`;
    } else this.scope.push({ name: code, type: 'u64', isFixed: true, depth });
    const then = this.pick([
      () => this.tested(code, groups, size),
      () => this.matched(code, groups, size),
      () => this.valued(code, groups),
    ])();
    return `${first}\n${then}`;
  }
  /** What is done for one of them. Some of it leaves the loop or the function. */
  deed(size) {
    const code = this.block(Math.max(size - 1, 1));
    const away = this.is(0.4) ? this.away() : undefined;
    return away ? `${code}\n    ${away}` : code;
  }
  matched(code, groups, size) {
    const arms = groups.map((group) => {
      const when = this.is(0.15) ? ` if ${this.value('bool', 1)}` : '';
      return `${group.join(' | ')}${when} => {\n    ${this.deed(size)}\n    }`;
    });
    return `match ${code} {
    ${arms.join('\n    ')}
    _ => {\n    ${this.deed(size)}\n    }
}`;
  }
  /** One test after the other, or one in the other. */
  tested(code, [group, ...others], size) {
    if (!group) return this.deed(size);
    const is = group.map((name) => `${code} == ${name}`).join(' || ');
    const isNot = group.map((name) => `${code} != ${name}`).join(' && ');
    const away = this.away();
    const does = this.deed(size);
    const more = this.tested(code, others, size);
    return this.pick([
      `if ${is} {\n    ${does}\n} else {\n    ${more}\n}`,
      `if ${isNot} {\n    ${more}\n} else {\n    ${does}\n}`,
      `if ${is} {\n    ${does}\n}\n${more}`,
      ...(away
        ? [
            `if ${is} {\n    ${does}\n    ${away}\n}\n${more}`,
            `if ${isNot} {\n    ${more}\n    ${away}\n}\n${does}`,
          ]
        : []),
    ]);
  }
  /** What a variable gets for each of them. */
  valued(code, groups) {
    const type = this.pick(['u64', 'u64', 'str', 'bool', 'Bag', 'Vec<u64>']);
    const gives = () => {
      const last =
        (this.is(0.3) ? this.away() : undefined) ?? this.typed(type, 1);
      return this.is(0.4)
        ? `{\n    ${this.block(1)}\n    ${last}\n    }`
        : last;
    };
    const arms = groups.map((group) => `${group.join(' | ')} => ${gives()}`);
    return this.kept(
      type,
      `match ${code} {
    ${arms.join('\n    ')}
    _ => ${this.typed(type, 1)}
}`
    );
  }
  /** Takes something out, changes it and puts it back. */
  reopen(size) {
    const away = this.away();
    if (!away) return undefined;
    return this.changed(['Option<Bag>'], (code, own) => {
      const [was, name] = [this.fresh('w'), this.fresh('o')];
      return this.while(this.lent, [own.name], () => {
        const inner = this.block(size, [{ name, type: 'Bag', isLent: true }]);
        return `if ${code} is .Some {
    let ${was}: Option<Bag> = std.mem.take(mut ${code})
    let .Some(${name}) = move ${was} else { ${away} }
    ${inner}
    ${code} = .Some(${name})
}`;
      });
    });
  }
  /** Goes through the letters of a text. */
  scan(size) {
    const [i, c] = [this.fresh('i'), this.fresh('c')];
    return this.viewed('str', (w) =>
      this.loop(
        () =>
          `let ${i}: u64 = 0\nwhile ${i} < ${w}.len() {\n    let ${c} = ${w}.byte(${i}).to_u64()\n    ${i} += 1\n    ${this.block(
            size,
            [i, c].map((name) => ({ name, type: 'u64', isFixed: true }))
          )}\n}`
      )
    );
  }
  open(size) {
    const type = this.pick(['u64', 'Bag']);
    const all = this.places(`Option<${type}>`);
    if (!all.length) return undefined;
    const { code, own } = this.pick(all);
    const name = this.fresh('x');
    return this.while(
      this.held,
      [own.name],
      () =>
        `if ${code} is .Some(${name}) {\n    ${this.block(size, [{ name, type, isFixed: true }])}\n}`
    );
  }
}

const body = (lines) => lines.join('\n').replaceAll('\n', '\n    ');
/** A function that changes one thing, reads another and keeps a third, and gives a number, if anything. */
function helperOf(name, seed) {
  const gives = seed % 2 ? 'option' : 'fails';
  const w = new Writer(seed ^ 0x5bd1e995, gives);
  w.scope.push(
    { name: 'a', type: 'Bag', isLent: true, depth: 0, blocks: 0 },
    { name: 'b', type: 'Vec<u64>', isFixed: true, depth: 0, blocks: 0 },
    { name: 'c', type: 'Bag', depth: 0, blocks: 0 }
  );
  const steps = Array.from({ length: 2 + w.roll(4) }, () => w.statement(2));
  const last = w.value('u64', 1);
  const [type, end] = {
    option: ['Option<u64>', `.Some(${last})`],
    fails: ['u64 fails { Odd }', last],
  }[gives];
  return `fn ${name}(mut seed: u64, mut a: Bag, b: Vec<u64>, move c: Bag) -> ${type} {
    let out: str = ""
    ${body(steps)}
    a.n = (a.n + out.len()) % 997
    ${end}
}
`;
}
/** A function of this name that takes a seed and says what it did, maybe with one that only it calls. */
export function randomFunction(name, seed) {
  const w = new Writer(seed);
  w.helper = `${name}_helper`;
  // Half of them have something to give to the other function.
  const first = w.is(0.5) ? ['Bag', 'Bag', 'Vec<u64>'] : [];
  const steps = body([
    ...first.map((type) => w.kept(type, w.value(type, 2))),
    ...Array.from({ length: 6 + w.roll(8) }, () => w.statement(3)),
  ]);
  const left = w.scope.filter((own) => !own.isGone);
  const end = `"$out${left.map(({ type, name }) => ` \${${shown(type, name)}}`).join('')}"`;
  return `${steps.includes(`${w.helper}(`) ? helperOf(w.helper, seed) : ''}fn ${name}(mut seed: u64) -> str {
    let out: str = ""
    ${steps}
    ${end}
}`;
}
