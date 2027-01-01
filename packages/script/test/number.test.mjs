// Numbers and whole numbers of any size, against JavaScript's own. The checked build runs what native code runs, so it
// proves the parts that the fast build leaves to JavaScript.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { native } from '../../../tools/bloodjs/test/native.mjs';
import { builds } from './ours.mjs';
import { valueOf } from './engine.mjs';
import { Chance, seed } from './random.mjs';

const chance = new Chance();
const many = 400 * Number(process.env.TIMES ?? 1);
const bits = new DataView(new ArrayBuffer(8));

/** A number of any size, and now and then one that is hard to round. */
function number() {
  switch (chance.below(6)) {
    case 0:
      return chance.below(100000) / 10 ** chance.below(6);
    case 1:
      return (
        (chance.below(2 ** 30) * 2 ** 23 + chance.below(2 ** 23)) *
        2 ** (chance.below(60) - 30)
      );
    case 2:
      return Number(`${chance.below(1000)}.${chance.below(1000)}5`);
    case 3:
      return 10 ** (chance.below(40) - 15) * (1 + chance.below(9));
    case 4:
      return (chance.below(1000) + 0.5) / 2 ** chance.below(8);
    default:
      bits.setUint32(0, chance.below(2 ** 32));
      bits.setUint32(4, chance.below(2 ** 32));
      return bits.getFloat64(0);
  }
}
const signed = () => (chance.is(0.3) ? -number() : number());

test('numbers are written as JavaScript writes them', () => {
  for (const { number: ours } of Object.values(builds))
    for (let i = 0; i < many; i++) {
      const n = signed();
      const count = chance.below(chance.is(0.8) ? 22 : 101);
      const about = `${n} ${count}`;
      assert.equal(ours.show(n), String(n), about);
      if (Math.abs(n) < 1e21)
        assert.equal(ours.fixed(n || 0, count), (n || 0).toFixed(count), about);
      if (!Number.isFinite(n)) continue;
      assert.equal(
        ours.exponential(n || 0, count),
        (n || 0).toExponential(count),
        about
      );
      assert.equal(
        ours.exponential(n || 0, undefined),
        (n || 0).toExponential(),
        about
      );
      assert.equal(
        ours.precision(n || 0, (count % 100) + 1),
        (n || 0).toPrecision((count % 100) + 1),
        about
      );
    }
});

test('numbers are written in other bases as the original does', () => {
  const list = Array.from({ length: many }, () => [
    signed(),
    2 + chance.below(35),
  ]);
  const told = valueOf(
    `(${JSON.stringify(list.map(([n, radix]) => [String(n), radix]))}).map(([n, radix]) => Number(n).toString(radix))`
  );
  list.forEach(([n, radix], i) => {
    for (const { number: ours } of Object.values(builds))
      assert.equal(ours.showRadix(n, radix), told[i], `${n} in base ${radix}`);
  });
});

const texts = [
  '',
  ' ',
  '0',
  '-0',
  '+5',
  '-5',
  '--5',
  '.5',
  '5.',
  '.',
  '5.e3',
  '1e',
  '1e+',
  '1e5',
  '1E-5',
  '0x1F',
  '0X1f',
  '-0x1f',
  '0b101',
  '0b102',
  '0o17',
  '0o18',
  '0x',
  'Infinity',
  '-Infinity',
  '+Infinity',
  'infinity',
  'Infinityx',
  '1_000',
  '12px',
  ' 12 ',
  '\u00a012\ufeff',
  '\u200b12',
  '1e1000',
  '-1e1000',
  '1e-1000',
  '9007199254740993',
  '0x20000000000001',
  '0x20000000000003',
  '1n',
  'NaN',
  '00012',
  '1 2',
  '5e-324',
  '2e-324',
  '3e-324',
  '1.7976931348623159e308',
  '08',
  '0x1p3',
  '١',
];
/** Texts that say a number, or nearly. */
const randomNumbers = () =>
  Array.from({ length: many }, signed).flatMap((n) => [
    String(n),
    n.toExponential(chance.below(30)),
    `${n}`.slice(0, 1 + chance.below(8)),
    `${n}${chance.pick(['', 'e', 'e5', 'x', ' ', '.', '5'])}`,
  ]);
test('texts are read as JavaScript reads them', () => {
  for (const { number: ours } of Object.values(builds))
    for (const text of [...texts, ...randomNumbers()]) {
      assert.equal(
        ours.read(held(ours, text)),
        Number(text),
        `Number(${JSON.stringify(text)})`
      );
      assert.equal(
        ours.readStart(held(ours, text)),
        parseFloat(text),
        `parseFloat(${JSON.stringify(text)})`
      );
    }
});

test('whole numbers in any base are read as the original reads them', () => {
  const list = [...texts, ...randomNumbers()];
  for (const radix of [0, 2, 3, 7, 8, 10, 11, 16, 32, 36]) {
    // Node only comes close to large ones in most bases, and how close depends on the processor.
    const told = valueOf(
      `(${JSON.stringify(list)}).map((text) => parseInt(text, ${radix})).map((n) => Object.is(n, -0) ? '-0' : String(n))`
    );
    for (const { number: ours } of Object.values(builds))
      list.forEach((text, i) =>
        assert.equal(
          ours.readWhole(held(ours, text), radix),
          Number(told[i]),
          `parseInt(${JSON.stringify(text)}, ${radix})`
        )
      );
  }
});
/** A text as the build holds it. */
function held(ours, text) {
  if (ours === builds.fast.number) return text;
  return builds.checked.script.Text_fromStr(text);
}

/** A whole number of up to `size` bits. */
function whole(size = 300) {
  let n = 0n;
  const count = chance.below(size);
  for (let i = 0; i < count; i += 32) {
    const part = chance.is(0.2)
      ? chance.pick([0, 1, 2 ** 32 - 1, 2 ** 31])
      : chance.below(2 ** 32);
    n = (n << 32n) | BigInt(part);
  }
  return chance.is(0.4)
    ? -(n >> BigInt(chance.below(32)))
    : n >> BigInt(chance.below(32));
}
test('whole numbers of any size', () => {
  const { big } = builds.checked;
  const made = (n) => {
    const size = big.read((n < 0n ? -n : n).toString(), 10);
    return n < 0n ? big.negated(size) : size;
  };
  const same = (ours, n, about) =>
    assert.equal(big.show(ours, 10), n.toString(), about);
  for (let i = 0; i < many; i++) {
    const [a, b] = [whole(), whole(chance.pick([40, 100, 300]))];
    const [x, y] = [made(a), made(b)];
    const n = chance.below(200);
    const about = `${a} ${b} ${n}`;
    const radix = 2 + chance.below(35);
    same(big.plus(x, y), a + b, about);
    same(big.minus(x, y), a - b, about);
    same(big.times(x, y), a * b, about);
    if (b) {
      same(big.over(x, y), a / b, about);
      same(big.rest(x, y), a % b, about);
      assert.equal(
        builds.checked.number.ratio(
          made(a < 0n ? -a : a),
          made(b < 0n ? -b : b)
        ),
        ratio(a, b),
        about
      );
    }
    same(big.both(x, y), a & b, about);
    same(big.either(x, y), a | b, about);
    same(big.oneOf(x, y), a ^ b, about);
    same(big.up(x, n), a << BigInt(n), about);
    same(big.down(x, n), a >> BigInt(n), about);
    same(big.asUnsigned(x, n), BigInt.asUintN(n, a), about);
    same(big.asSigned(x, n), BigInt.asIntN(n, a), about);
    same(big.power(x, n % 6), a ** BigInt(n % 6), about);
    assert.equal(big.toF64(x), Number(a), about);
    assert.equal(big.show(x, radix), a.toString(radix), about);
    assert.equal(big.order(x, y), a < b ? -1 : a > b ? 1 : 0, about);
    const plain = Math.trunc(signed());
    if (Number.isFinite(plain))
      same(big.fromF64(plain || 0), BigInt(plain), `${plain}`);
  }
});
/** The closest number to a fraction, by way of its digits. */
function ratio(a, b) {
  const [x, y] = [a < 0n ? -a : a, b < 0n ? -b : b];
  const scale = 10n ** 130n;
  const left = (x * scale) % y ? 1n : 0n;
  return Number(`${(x * scale) / y}${left}e-131`);
}

test('native code writes, reads and counts the same', () => {
  const code = `
/// A question says what to do, and with what.
pub fn answer(question: str) -> str {
    let q = question.splitn(" ", 2)
    match q[0] {
        "write" => written(q[1].split(" "))
        "read" => read(q[1])
        _ => counted(q[1].split(" "))
    }
}
priv fn whole(text: str) -> u64 { std.text.parse_u64(text) ?? 0 }

/// The bits of a number, how many digits to write, and the base.
priv fn written(q: Vec<str>) -> str {
    let (n, count, radix) = (std.f64.from_bits(whole(q[0])), whole(q[1]), whole(q[2]).to_u32())
    let all: Vec<str> = [script.number.show(n), script.number.show_radix(n, radix)]
    if n.abs() < 1e21 { all.push(script.number.fixed(n, count)) }
    if n.is_finite() {
        all.push(script.number.exponential(n, .Some(count)))
        all.push(script.number.exponential(n, .None))
        all.push(script.number.precision(n, count % 100 + 1))
    }
    std.text.join(all, " ")
}

/// What a text says as a number, in all ways that JavaScript has for it.
priv fn read(question: str) -> str {
    let text = script.Text.from_str(question)
    let all: Vec<f64> = [script.number.read(text), script.number.read_start(text)]
    for radix in [0u32, 2, 8, 10, 16, 32] { all.push(script.number.read_whole(text, radix)) }
    std.text.join([if n.is_nan() { "NaN" } else { "\${n.to_bits()}" } for n in all], " ")
}

/// Two whole numbers of any size, a small one and a base.
priv fn counted(q: Vec<str>) -> str {
    let (a, b, n) = (size(q[0]), size(q[1]), whole(q[2]))
    let all: Vec<script.big.Integer> = [
        script.big.plus(a, b), script.big.minus(a, b), script.big.times(a, b), script.big.both(a, b)
        script.big.either(a, b), script.big.one_of(a, b), script.big.up(a, n), script.big.down(a, n)
        script.big.as_unsigned(a, n), script.big.as_signed(a, n), script.big.power(a, n % 6)
    ]
    if !script.big.is_zero(b) {
        all.push(script.big.over(a, b))
        all.push(script.big.rest(a, b))
    }
    let radix = whole(q[3]).to_u32()
    "\${std.text.join([script.big.show(x, radix) for x in all], " ")} \${script.big.to_f64(a).to_bits()} \${script.big.order(a, b)}"
}
priv fn size(text: str) -> script.big.Integer {
    if text.starts_with("-") { script.big.negated(script.big.read(text[1..], 10)) } else { script.big.read(text, 10) }
}`;
  const bitsOf = (n) => {
    bits.setFloat64(0, n);
    return Number.isNaN(n) ? 'NaN' : `${bits.getBigUint64(0)}`;
  };
  const asked = [];
  for (let i = 0; i < many; i++) {
    const n = signed() || 0;
    const count = chance.below(chance.is(0.8) ? 22 : 101);
    const radix = 2 + chance.below(35);
    const all = [String(n), valueOf(`(${n}).toString(${radix})`)];
    if (Math.abs(n) < 1e21) all.push(n.toFixed(count));
    if (Number.isFinite(n))
      all.push(
        n.toExponential(count),
        n.toExponential(),
        n.toPrecision((count % 100) + 1)
      );
    asked.push([`write ${bitsOf(n)} ${count} ${radix}`, all.join(' ')]);
  }
  for (const text of [...texts, ...randomNumbers()]) {
    const all = [Number(text), parseFloat(text)];
    all.push(...[0, 2, 8, 10, 16, 32].map((radix) => parseInt(text, radix)));
    asked.push([`read ${text}`, all.map(bitsOf).join(' ')]);
  }
  for (let i = 0; i < many; i++) {
    const [a, b] = [whole(), whole(chance.pick([40, 100, 300]))];
    const n = chance.below(200);
    const [wide, radix] = [BigInt(n), 2 + chance.below(35)];
    const all = [a + b, a - b, a * b, a & b, a | b, a ^ b, a << wide];
    all.push(a >> wide, BigInt.asUintN(n, a), BigInt.asIntN(n, a));
    all.push(a ** BigInt(n % 6), ...(b ? [a / b, a % b] : []));
    asked.push([
      `count ${a} ${b} ${n} ${radix}`,
      `${all.map((x) => x.toString(radix)).join(' ')} ${bitsOf(Number(a))} ${a < b ? -1 : a > b ? 1 : 0}`,
    ]);
  }
  const answers = native(code, ['script'])(asked.map(([question]) => question));
  for (const [i, [question, answer]] of asked.entries())
    assert.equal(answers[i], answer, `SEED=${seed}: ${question}`);
});
