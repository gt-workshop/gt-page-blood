// Random programs with buffers and with lists of numbers in them. A buffer can get shorter, longer or lost at any moment, also
// while the library works with it.

const CLASSES =
  'Uint8ClampedArray Int8Array Uint8Array Int16Array Uint16Array Int32Array Uint32Array BigInt64Array BigUint64Array Float16Array Float32Array Float64Array'.split(
    ' '
  );
const NUMBERS =
  'Int8 Uint8 Int16 Uint16 Int32 Uint32 BigInt64 BigUint64 Float16 Float32 Float64'.split(
    ' '
  );
const VALUES =
  '0 1 -1 2 3 127 128 255 256 300 -129 32768 65535 65536 2147483648 4294967295 1.5 2.5 3.5 0.1 1e10 1e40 -1e-9 1/3 NaN Infinity -Infinity -0 "5" "x" null undefined true 1n -1n 5n 2n**63n 2n**64n+3n {} Symbol()'.split(
    ' '
  );
const PLACES = '0 1 2 3 -1 -2 5 8 -9 undefined 1.7 "1" NaN Infinity'.split(' ');
const KEYS =
  '0 1 2 3 7 -1 "-0" "1.5" "NaN" "Infinity" 1e3 "x" "length" 4294967295 "1e3" "1e21" "01"'.split(
    ' '
  );

/** What every program begins with. */
const START = String.raw`const out = [];
const shrink = () => { for (const [b, size] of [[b0, 3], [b1, 2]]) try { b.resize(size) } catch {} };
const grow = () => { for (const [b, size] of [[b0, 20], [b1, 18]]) try { b.resize(size) } catch {} };
const lose = () => { try { b1.transfer() } catch {} };
const late = (C, change) => new Proxy(C, { get(c, key) { if (key === 'prototype') change(); return c[key] } });
const by = (v, make, use) => {
  v.constructor = { [Symbol.species]: function (...given) { return make(...given) } };
  try { return use(v) } finally { delete v.constructor }
};
const made = (make) => { try { return make() } catch { return new Uint8Array([1, 2, 3]) } };
const number = (v) => typeof v === 'bigint' ? v + 'n' : Object.is(v, -0) ? '-0' : String(v);
const show = (v) => {
  if (v instanceof ArrayBuffer) return 'buffer ' + new Uint8Array(v.detached ? 0 : v);
  if (v instanceof DataView || !ArrayBuffer.isView(v)) return number(v);
  return v.constructor.name + ' ' + Array.from({ length: v.length }, (_, i) => number(v[i]));
};
const go = (use) => { let v; try { v = show(use()) } catch (e) { v = e?.name + ': ' + e?.message } out.push(v) };
`;
/** The original writes 54 powers of 2 with a digit that they don't need, so very long numbers get the same length. */
const END = String.raw`out.join('\n').replace(/\d\.\d{15,}e[-+]\d+/g, (n) => Number(n).toPrecision(16))`;

/**
 * What is done with a list `V`, a buffer `B`, a value `X`, a place `P`, a key `K`, some values `L`, a function `F`, a class `C` or
 * the kind of a number `N`. `S` is what happens to the buffers meanwhile, which `X` and `P` can do, too, but not the value `A` and
 * the place `I`.
 */
const USES = `
V.set(L)
V.set(V)
V.set(L, P)
V.set(V, P)
V.fill(X)
V.fill(X, P, P)
V.copyWithin(P, P)
V.copyWithin(P, P, P)
V.slice(P, P)
V.subarray(P, P)
V.at(P)
V.with(I, A)
V.reverse()
V.toReversed()
V.sort()
V.toSorted()
V.sort((a, b) => a < b ? 1 : -1)
V.toSorted((a, b) => a < b ? 1 : a > b ? -1 : 0)
V.indexOf(X, P)
V.lastIndexOf(X == -1 ? 1 : X)
V.lastIndexOf(X == -1 ? 1 : X, P)
V.includes(X, P)
V.map(F)
V.filter(F)
V.forEach(F)
V.some(F)
V.every(F)
V.find(F)
V.findIndex(F)
V.findLast(F)
V.findLastIndex(F)
V.reduce((a, x, i) => (S, a + '|' + x + ':' + i))
V.reduceRight((a, x, i) => (S, a + '|' + x + ':' + i), 's')
V.join()
V.join({ toString() { S; return '+' } })
[...V.keys()].join('/')
[...V.entries()].join('/')
(() => { let text = ''; for (const x of V) { text += x + ';'; if (text.length === 2) S } return text })()
(([a, ...rest]) => a + '|' + rest)(V)
V[K] = X
V[K] += 1
V[K]++
K in V
delete V[K]
Object.keys(V).join()
[V.length, V.byteLength, V.byteOffset].join()
JSON.stringify(Object.getOwnPropertyDescriptor(V, K), (key, v) => typeof v === 'bigint' ? String(v) : v)
Object.defineProperty(V, K, { value: X })
Object.defineProperty(V, K, { value: X, writable: false })
Object.defineProperty(V, K, { value: X, writable: true, enumerable: true, configurable: true })
Reflect.set(V, K, A, V)
Reflect.set(V, K, X, {})
Reflect.set(V, K, X, [])
Object.freeze(V)
Object.seal(V)
Object.preventExtensions(V)
Object.isFrozen(V)
Object.isSealed(V)
Reflect.preventExtensions(V)
new C(V)
new C(L)
new C(P)
new C(B, P)
new C(B, P, P)
C.from(V)
C.from(L, (x, i) => i)
C.of(X, X)
Reflect.construct(C, [L], late(C, () => S))
Reflect.construct(DataView, [B, P], late(DataView, () => S)).byteLength
Reflect.construct(DataView, [B, P, P], late(DataView, () => S)).byteLength
by(V, (n) => (S, new C(n)), (v) => v.slice(P, P))
by(V, (n) => (S, new C(n)), (v) => v.map(F))
by(V, (n) => (S, new C(n)), (v) => v.filter(F))
by(V, () => (S, V), (v) => v.slice(P, P))
by(V, () => (S, V), (v) => v.map(F))
by(V, (...given) => (S, new C(...given)), (v) => v.subarray(P, P))
by(B, (n) => (S, new ArrayBuffer(n)), (b) => b.slice(P, P))
by(B, () => (S, B), (b) => b.slice(P, P))
B.slice(P, P)
B.resize(P % 99)
B.resize({ valueOf() { S; return 5 } })
B.transfer()
B.transfer(P)
B.transferToFixedLength(P)
[B.byteLength, B.maxByteLength, B.resizable, B.detached].join()
data['get' + N](P)
data['get' + N](P, true)
data['set' + N](P, X)
data['set' + N](P, X, true)
[data.byteLength, data.byteOffset].join()
new DataView(B, P, P).byteLength
[].concat(V, 1).length + ':' + Array.from(V) + ':' + Array.prototype.slice.call(V, 1)
Object.prototype.toString.call(V) + V.constructor.name
S
`
  .trim()
  .split('\n');
/**
 * What the original gets wrong: in the first five it can show memory that isn't the list's own when the buffer gets shorter, the
 * next two don't find negative numbers in an `Int8Array`, then one takes a length without an end for 0, and the last one loses a
 * value that makes the buffer long enough for it.
 */
const RISKY_USES = `
V.with(P, X)
V.sort((a, b) => (S, a < b ? 1 : -1))
Reflect.construct(C, [V], late(C, () => S))
Reflect.construct(C, [B, P], late(C, () => S))
Reflect.construct(C, [B, P, P], late(C, () => S))
V.lastIndexOf(X)
V.lastIndexOf(X, P)
B.resize(P)
Reflect.set(V, K, X, V)
`
  .trim()
  .split('\n');

export class Buffers {
  uses = USES;
  constructor(chance) {
    this.chance = chance;
  }
  program() {
    const { chance } = this;
    const uses = Array.from({ length: 12 }, () =>
      this.fill(chance.pick(this.uses))
    );
    return `let b0 = ${this.buffer()}, b1 = ${this.buffer()};
${START}for (const b of [b0, b1]) new Uint8Array(b).forEach((_, i, all) => { all[i] = i * 37 + 1 });
const lists = [${Array.from({ length: 4 }, () => `made(() => ${this.list()})`).join(', ')}];
const data = new DataView(b0);
${uses.map((use) => `go(() => ${use});`).join('\n')}
for (const list of lists) go(() => list);
${END}`;
  }
  /** Writes something for each of the single letters. */
  fill(use) {
    return use.replace(/(?<![\w'.$])[ABCFIKLNPSVX](?![\w'])/g, (letter) =>
      this[letter]()
    );
  }
  buffer() {
    const { chance } = this;
    return chance.is(0.7)
      ? `new ArrayBuffer(${chance.below(20)}, { maxByteLength: ${20 + chance.below(10)} })`
      : `new ArrayBuffer(${8 * chance.below(4)})`;
  }
  list() {
    const { chance } = this;
    const given = chance.pick([
      () => this.B(),
      () => `${this.B()}, ${8 * chance.below(2)}, ${chance.below(3)}`,
      () => this.L(),
    ]);
    return `new ${this.C()}(${given()})`;
  }

  V() {
    return `lists[${this.chance.below(4)}]`;
  }
  B() {
    return this.chance.pick(['b0', 'b1']);
  }
  /** A value, and now and then one that does something to the buffers when somebody asks for its number. */
  X() {
    return this.chance.is(0.1)
      ? `{ valueOf() { ${this.S()}; return 7 } }`
      : this.A();
  }
  A() {
    return this.chance.pick(VALUES);
  }
  P() {
    return this.chance.is(0.1)
      ? `{ valueOf() { ${this.S()}; return 1 } }`
      : this.I();
  }
  I() {
    return this.chance.pick(PLACES);
  }
  K() {
    return this.chance.pick(KEYS);
  }
  L() {
    const count = this.chance.below(6);
    return `[${Array.from({ length: count }, () => this.X()).join(', ')}]`;
  }
  F() {
    const body = this.chance.pick(
      'x|x > 1|i|all.length|5|!i|x + x|"3"'.split('|')
    );
    return this.chance.is(0.5)
      ? `(x, i, all) => ${body}`
      : `(x, i, all) => { if (i === ${this.chance.below(2)}) ${this.S()}; return ${body} }`;
  }
  C() {
    return this.chance.pick(CLASSES);
  }
  N() {
    return `'${this.chance.pick(NUMBERS)}'`;
  }
  S() {
    return this.chance.pick(['shrink()', 'grow()', 'lose()', '0']);
  }
}
/** For those who don't compare with the original. */
export class RiskyBuffers extends Buffers {
  uses = [...USES, ...RISKY_USES];
}
