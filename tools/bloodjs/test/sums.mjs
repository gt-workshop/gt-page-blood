// Random arithmetic in Blood for `random.test.mjs`: functions that work with all kinds of numbers, near the ends of what
// each of them holds as well, and say what comes out. None of them traps, so an app, a checked build and a fast one have to
// say the same. A `u64` stays below 2^53, as it has to in JavaScript.

/** The whole numbers: their bits, and up to what two of them can be added and multiplied. */
const INTS = {
  u8: { bits: 8, most: 100, root: 15 },
  u16: { bits: 16, most: 30000, root: 255 },
  u32: { bits: 32, most: 2000000000, root: 65535 },
  u64: { bits: 53, most: 4503599627370496, root: 94906265 },
  i8: { bits: 8, most: 50, root: 11, signed: true },
  i16: { bits: 16, most: 15000, root: 181, signed: true },
  i32: { bits: 32, most: 1000000000, root: 46340, signed: true },
  i64: { bits: 64, most: 4000000000000000000n, root: 3037000499, signed: true },
};
const NUMBERS = [...Object.keys(INTS), 'f64', 'f32'];
/** How often a variable has each type. */
const TYPES = [
  ...['u32', 'u32', 'u32', 'i32', 'i32', 'i32', 'i64', 'i64', 'f64', 'f64'],
  ...['u8', 'u16', 'u64', 'u64', 'i8', 'i16', 'f32', 'bool'],
];
const FRACTIONS = '0.0 1.0 2.0 0.5 0.1 3.0 10.0 100.0 16777216.0 0.25 7.5';

/** What the functions work with. */
export const WORKSHOP = `
fn roll(mut seed: u64, n: u64) -> u64 { seed = (seed * 48271) % 2147483647; (seed / 7) % n }
fn some_bits(mut seed: u64) -> u64 {
    let edges: Vec<u64> = [
        0, 1, 2, 3, 7, 8, 15, 16, 31, 32, 127, 128, 255, 256, 32767, 32768, 65535, 65536, 2147483647, 2147483648, 4294967295, 4294967296
        4503599627370495, 9007199254740991
    ]
    match roll(mut seed, 4) {
        0 => edges[roll(mut seed, edges.len())]
        1 => roll(mut seed, 300)
        2 => roll(mut seed, 65536) * 65536 + roll(mut seed, 65536)
        _ => roll(mut seed, 67108864) * 134217728 + roll(mut seed, 134217728)
    }
}
fn any_u8(mut seed: u64) -> u8 { some_bits(mut seed).to_u8() }
fn any_u16(mut seed: u64) -> u16 { some_bits(mut seed).to_u16() }
fn any_u32(mut seed: u64) -> u32 { some_bits(mut seed).to_u32() }
fn any_u64(mut seed: u64) -> u64 { some_bits(mut seed) }
fn any_i8(mut seed: u64) -> i8 { some_bits(mut seed).to_i8() }
fn any_i16(mut seed: u64) -> i16 { some_bits(mut seed).to_i16() }
fn any_i32(mut seed: u64) -> i32 { some_bits(mut seed).to_i32() }
fn any_i64(mut seed: u64) -> i64 {
    let x = some_bits(mut seed).to_i64()
    match roll(mut seed, 5) { 0 => x, 1 => -x, 2 => x.wrapping_mul(1021), 3 => -3 - x.wrapping_mul(1023), _ => std.i64.MIN + x }
}
fn any_f64(mut seed: u64) -> f64 {
    let x = some_bits(mut seed).to_f64()
    match roll(mut seed, 8) {
        0 => x
        1 => -x
        2 => x / 1024.0
        3 => (roll(mut seed, 4000).to_f64() - 2000.0) / 8.0
        4 => (roll(mut seed, 400).to_f64() - 200.0) / 10.0
        5 => 0.0 - x / 3.0
        6 => [0.0f64, -0.0, 0.5, -0.5, 1.5, 2.5, -1.5, 1e300, -1e300, 1e-300, 1e21, 123456789012345680000.0][roll(mut seed, 12)]
        _ => roll(mut seed, 5).to_f64()
    }
}
fn any_f32(mut seed: u64) -> f32 { any_f64(mut seed).to_f32() }
fn any_bool(mut seed: u64) -> bool { roll(mut seed, 2) == 1 }
fn mixed(a: u32, b: u32) -> u32 { (a ^ (b >> 3)).wrapping_mul(0x9e37_79b9) | (b << 5) }
fn hashed(w: str) -> u32 { let h: u32 = 0x811c_9dc5; for i in 0..w.len() { h = (h ^ w.byte(i).to_u32()).wrapping_mul(0x0100_0193) }; h }
fn folded(mut h: i32, x: i32) -> i32 { h = h.wrapping_mul(31).wrapping_add(x); h }
fn least_of<T: std.Ord + Copy>(a: T, b: T) -> T { if b < a { b } else { a } }
fn is_kept(x: i64) -> bool {
    let read = std.num.parse_i64("$x") ?? 7
    let by = Map.new<i64, u64>()
    let _ = by.insert(x, 1)
    read == x && by.contains(read) && x.wrapping_add(1).wrapping_sub(1) == x
}
const GOLDEN: u32 = 0x9e37_79b9
const MASKS: Vec<u32> = [1, 0xff, 0xffff, 0x7fff_ffff, 0x8000_0000, 0xffff_ffff]
`;

/** Writes one function. */
class Sums {
  constructor(seed) {
    this.state = seed >>> 0 || 1;
    this.names = 0;
    /** The variables that can be seen, each `{ name, type, isFixed }`. */
    this.scope = [];
    /** How many blocks are around. */
    this.depth = 0;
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

  /** A value that is written out, often one where something begins or ends. */
  literal(type) {
    if (type === 'bool') return this.pick(['true', 'false']);
    if (!(type in INTS)) return `${this.pick(FRACTIONS.split(' '))}${type}`;
    const { bits, signed } = INTS[type];
    const top = 1n << BigInt(signed ? bits - 1 : bits);
    const edges = [
      ...[0n, 0n, 1n, 1n, 2n, 3n, 5n, 7n, 8n, 10n, 15n, 16n, 31n, 63n, 100n],
      ...[127n, 128n, 255n, 256n, 1000n, 65535n, 65536n, 0x7fffffffn],
      ...[0x80000000n, 0xffffffffn, 0x100000000n, top - 1n, top >> 1n],
    ];
    const x = this.pick(edges.filter((edge) => edge < top));
    if (signed && this.is(0.3))
      return this.is(0.2) ? `std.${type}.MIN` : `(-${x}${type})`;
    return this.is(0.3) ? `0x${x.toString(16)}${type}` : `${x}${type}`;
  }
  /** A value of a type, from a variable or worked out. */
  value(type, deep = 3) {
    const own = this.scope.filter((v) => v.type === type);
    if (own.length && this.is(deep > 0 ? 0.25 : 0.7))
      return this.pick(own).name;
    if (deep <= 0 || this.is(0.1))
      return this.is(0.3) ? `any_${type}(mut seed)` : this.literal(type);
    const e = (t = type) => this.value(t, deep - 1);
    const either = () => `(if ${e('bool')} { ${e()} } else { ${e()} })`;
    if (type === 'bool') return this.truth(e, either);
    const isWhole = type in INTS;
    const cast = () => this.cast(this.pick(NUMBERS), type, e);
    return this.pick([
      ...[cast, cast, either],
      // `std.num` can't compare floats, because of NaN.
      () =>
        `std.${isWhole ? 'num' : type}.${this.pick(['min', 'max'])}(${e()}, ${e()})`,
      () => `(match ${e('u32')} & 3 { 0 => ${e()}, 1 => ${e()}, _ => ${e()} })`,
      ...(isWhole ? this.whole(type, e) : this.fraction(type, e)),
    ])();
  }
  /** What only whole numbers have. Nothing gets larger or smaller than its type allows. */
  whole(type, e) {
    const { bits, signed, most, root } = INTS[type];
    const isWide = type === 'u64';
    const n = (x) => `${x}${type}`;
    const below = (m) => `(${e()} % ${n(m)})`;
    const by = () => n(this.roll(isWide ? 30 : bits));
    const anyBy = () => `(${e()} & ${n(isWide ? 31 : bits - 1)})`;
    const shifted = () => (isWide ? `(${e()} & 0xffffu64)` : e());
    const top = 1n << BigInt(bits - 1);
    const divisor = () =>
      this.pick([
        () => n(this.pick([1, 2, 3, 7, 8, 10, 16, 60, 100])),
        () => `(${e()} % ${n(7)} + ${n(8)})`,
        ...(signed ? [() => `(-${n(this.pick([2, 3, 8, 10]))})`] : []),
      ])();
    const ways = [
      () => `(${below(most)} + ${below(most)})`,
      () =>
        signed
          ? `(${below(most)} - ${below(most)})`
          : `((${e()} | ${n(top)}) - (${e()} & ${n(top - 1n)}))`,
      () => `(${below(root)} * ${below(root)})`,
      () => `(${e()} / ${divisor()})`,
      () => `(${e()} % ${divisor()})`,
      ...['&', '|', '^', '&', '|', '^'].map(
        (op) => () => `(${e()} ${op} ${e()})`
      ),
      () => `(${shifted()} << ${this.pick([by, anyBy])()})`,
      () => `(${e()} >> ${this.pick([by, anyBy])()})`,
      () => (isWide ? `(~(${e()}) & 0xffffffffffu64)` : `(~(${e()}))`),
      () => `least_of(${e()}, ${e()})`,
      ...['sub', 'div', 'rem'].map(
        (op) => () => `(${e()}.checked_${op}(${e()}) ?? ${e()})`
      ),
    ];
    if (bits >= 32) ways.push(() => `${e()}.saturating_sub(${e()})`);
    if (!isWide)
      ways.push(
        ...['add', 'sub', 'mul', 'mul'].map(
          (op) => () => `${e()}.wrapping_${op}(${e()})`
        ),
        () => `${e()}.wrapping_neg()`,
        () => `${e()}.saturating_${this.pick(['add', 'mul'])}(${e()})`,
        () => `(${e()}.checked_${this.pick(['add', 'mul'])}(${e()}) ?? ${e()})`,
        () => `${e()}.rotate_${this.pick(['left', 'right'])}(${anyBy()})`
      );
    // Blood turns those of an `i64` in a `u64`, which would be past 2^53.
    if (bits <= 32) ways.push(() => `${e()}.reverse_bits()`);
    if (signed)
      ways.push(
        () => `(-${below(most)})`,
        () => `(-${below(10)})`,
        () => `${below(most)}.abs()`
      );
    else
      ways.push(
        () => `${e()}.popcount()`,
        () => `${e()}.trailing_zeros()`
      );
    if (!signed && !isWide)
      ways.push(
        () => `${e()}.leading_zeros()`,
        () => `${e()}.swap_bytes()`,
        () => `${e()}.mul_hi(${e()})`
      );
    if (type === 'u32')
      ways.push(
        ...[1, 2].map(() => () => `mixed(${e()}, ${e()})`),
        () => `(${e()} ^ GOLDEN)`,
        () => `MASKS[(${e()} % 6).to_u64()]`,
        () => `hashed("\${${e('i32')}}")`,
        () => `${e('i32')}.unsigned_abs()`
      );
    if (type === 'i64')
      ways.push(
        ...['div_floor', 'rem_floor'].map(
          (f) => () => `${e()}.${f}(${n(this.pick([2, 3, 1000, 1000000]))})`
        )
      );
    return ways;
  }
  /** What only numbers with a fraction have. */
  fraction(type, e) {
    return [
      ...['+', '-', '*', '/', '+', '-'].map(
        (op) => () => `(${e()} ${op} ${e()})`
      ),
      () => `(-(${e()}))`,
      ...['floor', 'ceil', 'trunc', 'round', 'abs', 'sqrt', 'signum'].map(
        (f) => () => `std.${type}.${f}(${e()})`
      ),
    ];
  }
  /** One number as another type. */
  cast(from, to, e) {
    if (from === to) return e(to);
    const x = e(from);
    if (to !== 'u64' || (from in INTS && !INTS[from].signed))
      return `${x}.to_${to}()`;
    // A negative one would be past 2^53, like one that is too large.
    if (!(from in INTS)) return `std.${from}.min(${x}, 1e15${from}).to_u64()`;
    const bits = Math.min(INTS[from].bits - 1, 53);
    return `(${x} & ${(1n << BigInt(bits)) - 1n}${from}).to_u64()`;
  }
  truth(e, either) {
    const type = this.pick(NUMBERS);
    const whole = this.pick(Object.keys(INTS));
    const isSame = this.pick(['==', '!=']);
    return this.pick([
      either,
      () => `(!(${e('bool')}))`,
      () => `(${e('bool')} ${this.pick(['&&', '||', isSame])} ${e('bool')})`,
      ...['<', '<=', '>', '>=', '==', '!='].map(
        (op) => () => `(${e(type)} ${op} ${e(type)})`
      ),
      () => `((${e(whole)} & ${e(whole)}) ${isSame} 0${whole})`,
      () => `(${e(whole)} % 2${whole} ${isSame} 0${whole})`,
      () => `std.f64.is_finite(${e('f64')})`,
      () => `std.f64.is_nan(${e('f64')})`,
    ])();
  }

  statement() {
    const ways = [
      () => this.declare(),
      () => this.declare(),
      () => this.change(),
      () => this.change(),
      () => this.change(),
    ];
    if (this.depth < 2)
      ways.push(
        () => this.loop(),
        () => this.branch(),
        () => this.list()
      );
    return this.pick(ways)();
  }
  declare() {
    const type = this.pick(TYPES);
    const value = this.value(type);
    const name = this.fresh('v');
    this.scope.push({ name, type });
    return `let ${name}: ${type} = ${value}`;
  }
  change() {
    const own = this.scope.filter((v) => !v.isFixed);
    if (!own.length) return this.declare();
    const { name, type } = this.pick(own);
    if (type in INTS && this.is(0.3))
      return `${name} ${this.pick(['^', '|', '&'])}= ${this.value(type)}`;
    if (type === 'i32' && this.is(0.2))
      return `let _ = folded(mut ${name}, ${this.value('i32', 2)})`;
    if (type in INTS && type !== 'u64' && this.is(0.3)) {
      const next = `${name}.wrapping_${this.pick(['mul', 'add'])}(${this.value(type, 2)})`;
      return `${name} = ${next} ^ (${name} >> 3${type})`;
    }
    return `${name} = ${this.value(type)}`;
  }
  /** A few statements between braces, which see these variables too. */
  block(more = []) {
    const { length } = this.scope;
    this.scope.push(...more);
    this.depth++;
    const lines = Array.from({ length: 1 + this.roll(3) }, () =>
      this.statement()
    );
    this.depth--;
    this.scope.length = length;
    return `{\n    ${lines.join('\n').replaceAll('\n', '\n    ')}\n}`;
  }
  loop() {
    const name = this.fresh('i');
    const type = this.pick(['u32', 'i32', 'u64', 'u8', 'i64']);
    const range = `${this.roll(3)}..${3 + this.roll(6)}`;
    return `for ${name}: ${type} in ${range} ${this.block([{ name, type, isFixed: true }])}`;
  }
  branch() {
    return `if ${this.value('bool')} ${this.block()} else ${this.block()}`;
  }
  list() {
    const type = this.pick(['u32', 'i32', 'u8', 'f64', 'i64', 'u16']);
    const [xs, name] = [this.fresh('xs'), this.fresh('x')];
    const all = Array.from({ length: 2 + this.roll(4) }, () =>
      this.value(type, 2)
    );
    return [
      `let ${xs}: Vec<${type}> = [${all.join(', ')}]`,
      ...(type in INTS && this.is(0.5) ? [`${xs}.sort()`] : []),
      `for ${name} in ${xs} ${this.block([{ name, type, isFixed: true }])}`,
    ].join('\n');
  }
}

/**
 * How a text shows a variable, so that it says what JavaScript could have made of a number as well: a zero with a sign, or
 * an `i64` that isn't kept as others with the same value are.
 */
function shown({ name, type }) {
  const all = [`$${name}`];
  if (INTS[type]?.signed) all.push(`\${${name}.to_f64()}`);
  if (type === 'i64') all.push(`\${is_kept(${name})}`);
  return all.join(' ');
}

/** A function that works with numbers, and says what all of its variables are at the end. */
export function randomFunction(name, seed) {
  const writer = new Sums(Math.imul(seed, 2654435761) ^ 0x5bd1e995);
  const lines = Array.from({ length: 3 }, () => writer.declare());
  const more = 4 + writer.roll(5);
  for (let i = 0; i < more; i++) lines.push(writer.statement());
  return `fn ${name}(mut seed: u64) -> str {
    ${lines.join('\n').replaceAll('\n', '\n    ')}
    "${writer.scope.map(shown).join(' ')}"
}`;
}
