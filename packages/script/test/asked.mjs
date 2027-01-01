// What the language and its library ask proxies for. Nobody else sees these steps, and the original has its own order.

import { SHOW } from './stories.mjs';

/** What every program begins with: a proxy whose handler is one too, and writes down every trap that is looked up. */
const START = String.raw`${SHOW}
const out = [];
const log = (v) => { if (out.length < 300) out.push(show(v)); return v };
const text = (v) => typeof v === 'symbol' ? String(v) : typeof v === 'string' ? v : typeof v;
const spy = (name, o) => new Proxy(o, new Proxy({}, { get: (_, trap) => (...args) => {
  out.push(name + '.' + trap + (trap === 'apply' || trap === 'construct' ? '' : ' ' + text(args[1])));
  return Reflect[trap](...args);
} }));
let things = 0;
class Thing {
  constructor(name) { this.name = name }
  toString() { return this.name }
  valueOf() { return this.name }
  get more() { return new Thing(this.name + '+') }
}
const thing = (name) => spy('T' + ++things, new Thing(name));
const steps = (...all) => spy('I', {
  [Symbol.iterator]() { return this },
  next() { return spy('R', { value: all.shift(), done: !all.length }) },
  return(v) { return spy('R', { value: v, done: true }) },
});
const kind = (Base) => spy('K', class Kind extends Base { static get [Symbol.species]() { return Kind } });
const matcher = () => spy('Y', Object.assign(Object.create(RegExp.prototype, { flags: { value: 'g' } }), {
  lastIndex: 0,
  turn: 0,
  exec() { return this.turn++ > 1 ? null : spy('M', { index: 1, length: 2, 0: 'b', 1: 'q', groups: undefined }) },
}));
`;
/** What the single letters of a use stand for. */
const LETTERS = {
  T: "thing('b')",
  L: "spy('L', [thing('c'), 1, , 'x'])",
  I: "steps(thing('d'), 2, 3)",
  O: "spy('O', { a: thing('e'), get b() { return 4 }, c: [5], [Symbol('s')]: 6 })",
  F: "spy('F', function (...all) { return all[0] })",
  S: "spy('S', new Set([2, 3]))",
  X: "spy('X', /b/g)",
  Y: 'matcher()',
};
/** A program that says what the proxies in a use are asked for, and what comes out. */
export const asked = (use) => {
  const told = use.replace(
    /(?<![\w'.$])[TLIOFSXY](?!\w|':)/g,
    (letter) => LETTERS[letter]
  );
  return `${START}try { log(${told}) } catch (e) { log(e) }\nout.join('\\n')`;
};

export const ASKS = `
Object.freeze(O)
Object.seal(O)
Object.preventExtensions(O)
Object.isFrozen(O)
Object.isSealed(O)
Object.isExtensible(O)
Object.isFrozen(Object.freeze(O))
Object.isSealed(Object.seal(O))
Object.freeze(L)
Object.getOwnPropertyNames(O)
Object.getOwnPropertySymbols(O)
Object.getOwnPropertyDescriptor(O, 'a')
Object.getOwnPropertyDescriptor(O, T)
Object.getPrototypeOf(O)
Object.setPrototypeOf(O, T)
Object.setPrototypeOf(O, null)
Object.hasOwn(O, 'a')
Object.hasOwn(O, T)
Object.is(O, O)
Object.defineProperty(O, 'a', { value: 1 })
Object.defineProperty(O, T, O)
Object.defineProperties(O, O)
Object.defineProperties(O, { a: { value: 2 }, [Symbol('q')]: { value: 3 }, n: { get() { return 1 } } })
Object.create(O)
Object.create(O, O)
Object.keys(O)
Object.values(O)
Object.entries(O)
Object.assign(O, O)
Object.assign(O, L, 'ab', null, 5)
Object.fromEntries(L)
Object.fromEntries([L, L])
Object.fromEntries([O])
Object.groupBy(L, F)
Object.groupBy([1, 2, 3], F)
Map.groupBy(L, F)
Object(O)
Object.prototype.toString.call(O)
Object.prototype.toString.call(L)
Object.prototype.toString.call(F)
Object.prototype.toLocaleString.call(O)
Object.prototype.valueOf.call(O) === 1
Object.prototype.hasOwnProperty.call(O, 'a')
Object.prototype.isPrototypeOf.call(O, O)
Object.prototype.isPrototypeOf.call(O, Object.create(O))
Object.prototype.propertyIsEnumerable.call(O, 'a')
Object.prototype.__defineGetter__.call(O, 'g', () => 1)
Object.prototype.__defineSetter__.call(O, 'g', () => 1)
Object.prototype.__lookupGetter__.call(O, 'b')
Object.prototype.__lookupGetter__.call(O, 'zz')
Object.prototype.__lookupSetter__.call(O, 'a')
O.__proto__ === 1
(O.__proto__ = T, 1)
(O.__proto__ = 5, 1)
Reflect.apply(F, T, L)
Reflect.construct(F, L)
Reflect.construct(F, L, F)
Reflect.construct(class { constructor(a) { this.a = a } }, [1], F)
Reflect.defineProperty(O, 'a', { value: 1 })
Reflect.defineProperty(O, 'zz', O)
Reflect.deleteProperty(O, 'a')
Reflect.deleteProperty(O, T)
Reflect.get(O, 'a')
Reflect.get(O, 'b', T)
Reflect.get(T, 'more', O)
Reflect.getOwnPropertyDescriptor(O, 'b')
Reflect.getPrototypeOf(O)
Reflect.has(O, 'a')
Reflect.has(Object.create(O), 'a')
Reflect.isExtensible(O)
Reflect.ownKeys(O)
Reflect.preventExtensions(O)
Reflect.set(O, 'a', 1)
Reflect.set(O, 'zz', 1)
Reflect.set(O, 'a', 1, O)
Reflect.set(O, 'a', 1, T)
Reflect.set({}, 'a', 1, O)
Reflect.set({ a: 1 }, 'a', 2, O)
Reflect.set([], 'length', 2, L)
Reflect.set(L, 'length', 2)
Reflect.set(L, 7, 2)
Reflect.set(Object.create(O), 'a', 2)
Reflect.set(Object.create(O), 'zz', 2)
Reflect.setPrototypeOf(O, null)
Reflect.setPrototypeOf(O, O)
O.a
O.zz
O[T]
O.a = 1
O.zz = 1
(O.a++, 1)
(O.a += 1, 1)
(O.a ||= 1, 1)
(O.a &&= 1, 1)
(O.a ??= 1, 1)
(O.zz ??= 1, 1)
delete O.a
delete O.zz
delete O[T]
'a' in O
T in O
'a' in Object.create(O)
Object.create(O).a
Object.create(O).zz
(Object.create(O).a = 1, 1)
(Object.create(O).zz = 1, 1)
typeof O
typeof F
typeof O.a
O == 1
O == O
T == 'b'
T + 1
T + ''
\`\${T}\`
T < 'c'
-T
!T
T ? 1 : 2
[1, 2, 3][T]
(() => { const { a, b } = O; return [a, b] })()
(() => { const { a, ...rest } = O; return rest })()
(() => { const { ...rest } = O; return rest })()
(() => { const { [T]: a = 3 } = O; return a })()
(() => { let a; ({ a, zz: a = 5 } = O); return a })()
(() => { ({ a: O.a, c: O.zz } = { a: 1, c: 2 }) })()
(() => { [O.a, O.zz] = [1, 2] })()
(() => { const [a, b] = L; return [a, b] })()
(() => { const [a, , ...b] = L; return [a, b] })()
(() => { const [] = L })()
(() => { const [a] = I; return a })()
(() => { const out = []; for (const key in O) out.push(key); return out })()
(() => { const out = []; for (const key in Object.create(O)) out.push(key); return out })()
(() => { const out = []; for (const key in Object.setPrototypeOf({ q: 1 }, O)) out.push(key); return out })()
(() => { const out = []; for (const key in Object.setPrototypeOf(O, O)) out.push(key); return out })()
(() => { const out = []; for (const key in L) out.push(key); return out })()
(() => { for (const key in O) break })()
(() => { const out = []; for (const v of L) out.push(v); return out })()
(() => { for (const v of L) break })()
(() => { for (const v of I) break })()
(() => { for (const v of I) return v })()
(() => { for (const v of I) throw v })()
(() => { for (const [v] of [I]) return v })()
[...L]
[...I]
((...a) => a)(...L)
((...a) => a)(...I)
Math.max(...L)
new Date(...L).getTime()
new Date(T).getTime()
new Date(O).getTime()
F(...L)
F.call(T, 1)
F.apply(T, L)
F.bind(T, 1)
F.bind(T, 1)(2)
F.toString()
Function.prototype.toString.call(F)
F.name
F.length
F.bind().name
F\`a\${T}b\`
new F()
new F(T)
new (class extends F {})()
new (class extends F { constructor() { super(1, 2); this.q = super.zz } })()
new (class extends F { x = 1; static y = 2 })()
(class extends F { static m() { return super.name } }).m()
class extends F {}
({ __proto__: O, m() { return super.a } }).m()
({ __proto__: O, m() { super.a = 5; return 1 } }).m()
({ __proto__: O, m() { super.zz = 5; return Object.keys(this) } }).m()
({ __proto__: O }).a
({ m() { return super.a } }).m.call(O)
T instanceof F
T instanceof Object
O instanceof Object
Object.create(O) instanceof F
F[Symbol.hasInstance]({})
Function.prototype[Symbol.hasInstance].call(F, O)
L.length
L[0]
(L[0] = 1, 1)
(L.length = 0, 1)
(L[9] = 1, 1)
L.push(1)
L.pop()
L.shift()
L.unshift(1)
L.splice(1, 1)
L.splice(1, 1, 8, 9)
L.splice(0, 0, 8, 9)
L.slice(1)
L.slice(0, 2)
L.concat([1])
L.concat(L)
[].concat(L, O, T)
L.indexOf('x')
L.lastIndexOf('x')
L.includes('x')
L.includes(undefined)
L.join()
L.toString()
L.toLocaleString()
L.reverse()
L.sort()
L.sort((a, b) => a < b)
L.fill(1)
L.fill(1, 1, 2)
L.copyWithin(0, 1)
L.copyWithin(1, 0)
L.at(-1)
L.with(1, 2)
L.toReversed()
L.toSorted()
L.toSpliced(1, 1, 5)
L.flat()
L.flat(0)
L.flatMap(F)
L.map(F)
L.filter(F)
L.find(F)
L.findIndex(F)
L.findLast(F)
L.findLastIndex(F)
L.some(F)
L.every(F)
L.forEach(F)
L.reduce(F)
L.reduce(F, 1)
L.reduceRight(F)
L.keys().next()
L.entries().next()
L.values().next()
[...L.keys()]
[...L.entries()]
L[Symbol.iterator]().next()
Array.isArray(L)
Array.from(L)
Array.from(I)
Array.from(O)
Array.from({ length: 2 }, F)
Array.of.call(F, 1, 2)
Array.from.call(F, [1, 2])
Array.from.call(F, L)
Array.prototype.push.call(O, 1)
Array.prototype.pop.call(O)
Array.prototype.shift.call(O)
Array.prototype.unshift.call(O, 1)
Array.prototype.splice.call(O, 0, 1, 2)
Array.prototype.slice.call(O)
Array.prototype.concat.call(O, 1)
Array.prototype.join.call(O)
Array.prototype.reverse.call(O)
Array.prototype.sort.call(O)
Array.prototype.map.call(O, F)
Array.prototype.fill.call(O, 1)
Array.prototype.includes.call(O, 1)
Array.prototype.toString.call(O)
Array.prototype.toLocaleString.call(O)
Array.prototype.values.call(O).next()
Array.prototype.flat.call(O)
Array.prototype.at.call(O, 0)
Array.prototype.with.call(L, 0, 1)
[3, 1, 2].sort(F)
[1, 2].map(F)
[T, T].join()
[T, 'a'].sort()
[1, 2].with(T, 1)
[1, [2]].flat(T)
kind(Array).of(1, 2)
kind(Array).from([1, 2])
new (kind(Array))(3).length
new (kind(Array))(1, 2).map(F)
new (kind(Array))(1, 2).concat(3)
new (kind(Array))(1, 2).slice(1)
new (kind(Array))(1, 2).splice(0, 1)
new (kind(Array))(1, 2).filter(F)
new (kind(Array))(1, 2).flat()
Object.assign([1, 2], { constructor: F }).map((v) => v)
Object.assign([1, 2], { constructor: O }).slice()
new Map(L)
new Map([L])
new Map(I)
new Map([[1, 2]]).forEach(F)
new Set(L)
new Set(I)
new Set([1, 2]).forEach(F)
new WeakMap([L])
new WeakSet([L])
new (kind(Map))([[1, 2]]).size
new (kind(Set))([1, 2]).size
new (kind(Promise))(() => {}) instanceof Promise
new Set([1]).union(S)
new Set([1]).union(O)
new Set([1, 2]).union({ get size() { return T }, has: F, keys: F })
new Set([1, 2]).isSubsetOf({ size: 5, has: F, keys: F })
new Set([1, 2]).isSupersetOf({ size: 1, has: F, keys() { return I } })
new Set([1, 2]).isDisjointFrom({ size: 1, has: F, keys() { return I } })
new Set([1, 2]).difference({ size: 1, has: F, keys() { return I } })
new Set([1, 2]).symmetricDifference({ size: 1, has: F, keys() { return I } })
Iterator.from(I).next()
Iterator.from(O)
Iterator.from('ab').next()
Iterator.from({ next: F }).next()
Iterator.prototype.take.call(I, 1).next()
Iterator.prototype.take.call(I, T)
Iterator.prototype.drop.call(I, 1).next()
Iterator.prototype.reduce.call(I, F)
Iterator.prototype.toArray.call(I)
Iterator.prototype.forEach.call(I, F)
Iterator.prototype.some.call(I, F)
Iterator.prototype.every.call(I, F)
Iterator.prototype.find.call(I, F)
Iterator.concat(I, L).next()
Iterator.concat(O)
JSON.stringify(O)
JSON.stringify(L)
JSON.stringify(T)
JSON.stringify(F)
JSON.stringify({ a: O, b: L })
JSON.stringify({ a: 1, b: 2, c: 5 }, L)
JSON.stringify({ a: 1, b: { c: 5 } }, ['a', 'c'])
JSON.stringify({ a: 1 }, F)
JSON.stringify({ a: 1 }, null, T)
JSON.stringify({ a: 1 }, null, O)
JSON.stringify(O, null, 2)
JSON.parse(T)
JSON.parse('{"a":[1,{"b":2}]}', F)
JSON.parse('[1,[2]]', function (k, v) { return k === '0' ? L : v })
JSON.parse('{"a":1,"b":2}', function (k, v) { if (k === 'a') this.b = O; return v })
String(T)
String(O)
new String(T)
String.raw(O)
String.raw({ raw: L }, 1, 2)
'abc'.concat(T)
'abc'.indexOf(T)
'abc'.replace(T, T)
'abc'.replace('b', F)
'abc'.replaceAll(T, F)
'abc'.split(T)
'abc'.split('', T)
'abc'.match(T)
'abc'.matchAll(T)
'abc'.search(T)
'abc'.startsWith(T)
'abc'.at(T)
'abc'.padEnd(T)
'abc'.repeat(T)
'abc'.localeCompare(T)
'abc'.normalize(T)
String.prototype.trim.call(T)
String.prototype.at.call(O, 0)
'abc'.replace(X, 'z')
'abc'.replace(X, F)
'abc'.replaceAll(X, 'z')
'abc'.match(X)
'abc'.matchAll(X)
'abc'.search(X)
'abc'.split(X)
'abc'.split(X, 2)
'abc'.startsWith(X)
'abc'.includes(X)
new RegExp(X)
new RegExp(X, 'g')
RegExp(X)
RegExp(O)
new RegExp(T, T)
new (kind(RegExp))('a', 'g')
RegExp.prototype.exec.call(X, 'abc')
RegExp.prototype.test.call(X, 'abc')
RegExp.prototype.test.call(O, 'abc')
RegExp.prototype.toString.call(O)
RegExp.prototype.toString.call(X)
RegExp.prototype[Symbol.match].call(O, 'abc')
RegExp.prototype[Symbol.match].call(Y, 'abc')
RegExp.prototype[Symbol.matchAll].call(O, 'abc')
RegExp.prototype[Symbol.matchAll].call(Y, 'abc')
RegExp.prototype[Symbol.matchAll].call(Y, 'abc').next()
RegExp.prototype[Symbol.replace].call(O, 'abc', 'x')
RegExp.prototype[Symbol.replace].call(Y, 'abc', 'x')
RegExp.prototype[Symbol.replace].call(Y, 'abc', F)
RegExp.prototype[Symbol.search].call(O, 'abc')
RegExp.prototype[Symbol.search].call(Y, 'abc')
RegExp.prototype[Symbol.split].call(O, 'abc')
RegExp.prototype[Symbol.split].call(Y, 'abc')
RegExp.prototype.compile.call(X, 'a')
/a/g.compile(X)
Object.getOwnPropertyDescriptor(RegExp.prototype, 'flags').get.call(O)
Object.getOwnPropertyDescriptor(RegExp.prototype, 'flags').get.call(Y)
Object.getOwnPropertyDescriptor(RegExp.prototype, 'global').get.call(O)
Object.getOwnPropertyDescriptor(RegExp.prototype, 'source').get.call(O)
Object.assign(/a/g, { constructor: F })[Symbol.split]('abac')
Object.assign(/a/g, { constructor: { [Symbol.species]: F } })[Symbol.matchAll]('abac')
Number(T)
Number(O)
new Number(T)
Number.prototype.toFixed.call(1, T)
(12).toString(T)
Number.isInteger(T)
isNaN(T)
parseInt(T)
parseFloat(T, T)
BigInt(T)
BigInt.asIntN(T, 5n)
Boolean(T)
Symbol(T)
Symbol.for(T)
Math.abs(T)
Math.hypot(T, T)
Math.sumPrecise(I)
Math.sumPrecise(L)
encodeURI(T)
escape(T)
new Error(T)
new Error('a', O)
new Error('a', { cause: O })
new AggregateError(L)
new AggregateError(I, T, O)
Error.prototype.toString.call(O)
Error.isError(O)
Error.captureStackTrace?.(O)
new (kind(Error))('a')
new Date(2020, T)
Date.UTC(2020, T)
Date.parse(T)
new (kind(Date))(5).getTime()
Date.prototype.toJSON.call(O)
Date.prototype.toJSON.call(T)
Date.prototype[Symbol.toPrimitive].call(O, 'number')
Date.prototype[Symbol.toPrimitive].call(O, T)
new Date(5).setHours(T)
new Uint8Array(L)
new Uint8Array(I)
new Uint8Array(O)
new Uint8Array(T)
new (kind(Uint8Array))(2).length
Uint8Array.from(L)
Uint8Array.from(I)
Uint8Array.from(O)
Uint8Array.from(L, F)
Uint8Array.of.call(F, 1)
new Uint8Array(4).set(L)
new Uint8Array(4).set(O, T)
new Uint8Array(4).fill(T)
new Uint8Array(4).map(F)
new Uint8Array(4).filter(F)
new Uint8Array([3, 1]).sort(F)
new Uint8Array(4).subarray(T)
new Uint8Array(4).slice(T)
new Uint8Array(4).join(T)
new Uint8Array(4).with(T, T)
Object.assign(new Uint8Array(2), { constructor: F }).map((v) => v)
Object.assign(new Uint8Array(2), { constructor: F }).slice()
new ArrayBuffer(T)
new ArrayBuffer(2, O)
new ArrayBuffer(2, { maxByteLength: T })
new ArrayBuffer(4).slice(T)
Object.assign(new ArrayBuffer(4), { constructor: F }).slice(1)
new DataView(new ArrayBuffer(4), T)
new DataView(new ArrayBuffer(4)).getInt8(T)
new DataView(new ArrayBuffer(4)).setInt8(0, T)
ArrayBuffer.isView(O)
Promise.resolve(O)
Promise.resolve.call(F, 1)
Promise.reject.call(F, 1)
Promise.all(L)
Promise.all(I)
Promise.all.call(F, [1])
Promise.race(L)
Promise.any(L)
Promise.allSettled(L)
Promise.withResolvers.call(F)
Promise.try(F)
Promise.prototype.then.call(O)
Promise.prototype.catch.call(O, 1)
Promise.prototype.finally.call(O, F)
new Promise(F)
new WeakRef(O).deref() === 1
new WeakMap().set(O, 1).has(O)
new Proxy(O, O)
new Proxy(O, O).a
new Proxy(O, {}).a
Object.keys(new Proxy(O, {}))
new Proxy(F, O)(1)
Proxy.revocable(O, O)
globalThis.zz = O
(0, eval)(O)
(0, eval)(T)
Function(T)
Function(T, 'return b')(5)
(function* () { yield* L })().next()
(function* () { yield* I })().next()
[...(function* () { yield* I })()]
(() => { const g = (function* () { yield* I })(); return [g.next(), g.next(), g.return(7), g.next()] })()
(() => { const g = (function* () { yield* I })(); g.next(); return g.throw(7) })()
(() => { const g = (function* () { yield* I })(); for (const v of g) return v })()
(() => { const out = []; for (const v of (function* () { yield* I; yield 5; yield* I })()) out.push(v); return out })()
Array.from((function* () { yield* I; yield 5 })())
new Set((function* () { yield* I; yield 5 })()).size
((a, b) => [a, b])(...(function* () { yield* I })())
(() => { const [a, b, c, d] = (function* () { yield* I; yield 5 })(); return [a, b, c, d] })()
(async () => { await O })() instanceof Promise
(async () => { for await (const v of I) return v })() instanceof Promise
(async () => { for await (const v of L) return v })() instanceof Promise
(async function* () { yield* I })().next() instanceof Promise
(async function* () { yield O })().next() instanceof Promise
(({ a, ...rest }) => [a, rest])(O)
Object.getOwnPropertyDescriptors(O)
Object.assign({}, O, L)
({ ...O, ...L })
[...L, ...I, ...L]
Array.from.call(kind(Array), I, F)
kind(Array).from(L).map(F).filter(F).concat(L)
new (class extends kind(Array) { constructor(...all) { super(...all) } })(...L).length
JSON.stringify([T, { toJSON: F }, O], null, 1)
JSON.parse('{"a":[1,{"b":2}],"c":[3]}', function (key, v) { return key === 'a' ? [T, v] : v })
[L, L].flat(2)
[...(function* () { yield T; yield* I; yield* L })()]
(() => { let turn = 0; const end = { get done() { return turn++ > 0 }, value: 1 }; const all = []; for (const v of (function* () { yield* { [Symbol.iterator]() { return { next: () => end } } } })()) all.push(v); return [all, turn] })()
(() => { let turn = 0; const end = { get done() { return turn++ > 0 }, value: 1 }; return [...(function* () { yield* { [Symbol.iterator]() { return { next: () => end } } } })(), turn] })()
new Set([1, 2]).isSupersetOf(S)
new Set([1, 2]).isSubsetOf(S)
new Set([1, 2]).isDisjointFrom(S)
new Set([1, 2]).difference(S)
new Set([1, 2]).symmetricDifference(S)
new Set([1, 2]).intersection(S)
`
  .trim()
  .split('\n');
