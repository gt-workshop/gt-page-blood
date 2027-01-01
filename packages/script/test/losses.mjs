// Random programs that throw away what the library is working with. A list, a map or an object is emptied by a function
// that the library calls meanwhile, and nobody else has what was in it. An engine that forgets to hold something then
// finds another value in its place.

import { SHOW } from './stories.mjs';

/** What every program begins with. `lose` is called everywhere, and empties everything when its turn comes. */
const START = String.raw`${SHOW}
const out = [];
const log = (v) => { if (out.length < 300) out.push(show(v)); return v };
let turn = 0;
let boxes = [];
const box = (b) => { boxes.push(b); return b };
const empty = (b) => {
  if (typeof b === 'function') b();
  else if (Array.isArray(b)) b.length = 0;
  else if (b instanceof Map || b instanceof Set) b.clear();
  else for (const key of Reflect.ownKeys(b)) Reflect.deleteProperty(b, key);
};
const fill = () => {
  const a = [];
  for (let i = 0; i < 6; i++) a.push({ junk: i }, ['junk', i], new Map([[i, 'junk']]), () => 'junk', /junk/g);
  return a.length;
};
const lose = () => {
  if (!TURNS.includes(++turn)) return turn;
  const all = boxes;
  boxes = [];
  all.forEach(empty);
  fill();
  return turn;
};
class Thing {
  constructor(name) { this.name = name }
  toString() { lose(); return this.name }
  valueOf() { lose(); return this.name }
  get more() { lose(); return thing(this.name + '+') }
}
const thing = (name) => new Thing(name);
// Everything is made in a function of its own, which leaves no trace of it on the stack.
const made = (v) => typeof v === 'function' ? v() : typeof v === 'string' ? thing(v) : v;
const list = (...all) => box(all.map(made));
const object = (a, c) => box({ a: made(a), get b() { lose(); return thing('b') }, c: made(c) });
const set = (...all) => box(new Set(all.map(made)));
const map = (...all) => box(new Map(all.map((v, i) => [i % 2 ? i : made(v), made(v)])));
const given = function* (...all) { for (const v of list(...all)) { lose(); yield v } };
const steps = (...all) => stepsOf(all.map(made));
const stepsOf = (all) => box({
  all,
  [Symbol.iterator]() { lose(); return this },
  next() {
    lose();
    const end = { value: undefined, done: true };
    return this.all?.length ? { get value() { lose(); return all.shift() }, get done() { lose(); return !all.length } } : end;
  },
  return(v) { lose(); return { value: v, done: true } },
});
const watched = (make) => {
  const o = make();
  const trap = (target, name) => { lose(); out.push(name); return Reflect[name] };
  const { proxy, revoke } = Proxy.revocable(o, new Proxy({}, { get: trap }));
  if (REVOKES) box(revoke);
  return proxy;
};
const kind = (Base) => class Kind extends Base {
  static get [Symbol.species]() { lose(); return Kind }
  constructor(...all) { super(...all); lose() }
};
`;

/** What is done with a list `L`, something to go through `I`, an object `O`, a function `F` or a thing `T`. */
export const USES = `
L.map(F)
L.filter(F)
L.flatMap((v) => (lose(), [v, [v]]))
L.find(F)
L.findLast(F)
L.some(F)
L.every(F)
L.forEach(F)
L.reduce((a, b) => (lose(), [a, b]))
L.reduceRight((a, b) => (lose(), [b, a]), T)
L.sort()
L.sort((a, b) => (lose(), a < b ? 1 : -1))
L.toSorted()
L.toSorted((a, b) => lose() % 3 - 1)
L.join(T)
L.toString()
L.toLocaleString()
L.concat(L, T, L)
L.flat(2)
L.slice(T.length, 9)
L.splice(0, 2, T, T)
L.toSpliced(0, 1, T, T)
L.copyWithin(0, 1)
L.fill(T)
L.reverse()
L.toReversed()
L.with(0, T)
L.at({ valueOf() { lose(); return 1 } })
L.indexOf(T, { valueOf() { lose(); return 0 } })
L.includes(T)
L.push(T, T) + L.unshift(T, T)
L.pop() ?? L.shift()
[...L.entries()]
[...L, ...I, ...L]
Array.from(L, F)
Array.from(I, F)
Array.from({ length: 3, get 0() { lose(); return T }, get 1() { lose(); return T } }, F)
Array.from.call(kind(Array), I, F)
Array.of.call(kind(Array), T, T)
kind(Array).from(L).map(F).filter(F).concat(L)
Object.groupBy(L, F)
Map.groupBy(I, F)
Object.fromEntries(box([[T, T], [T, T]]))
Object.fromEntries(stepsOf([[T, T], [T, T]]))
Object.entries(O)
Object.values(O)
Object.assign({}, O, O)
Object.assign(O, O, { set b(v) { lose() } })
Object.defineProperties({}, box({ a: box({ get value() { lose(); return T } }), b: box({ get value() { lose(); return T } }) }))
Object.getOwnPropertyDescriptors(O)
Object.create(O, box({ x: box({ get value() { lose(); return T } }) })).a
({ ...O, ...O })
(({ a, ...rest }) => [a, rest])(O)
(({ [(lose(), 'a')]: a, b = (lose(), T), ...rest }) => [a, b, rest])(O)
(([a, b = (lose(), T), ...rest]) => [a, b, rest])(I)
(([[a, b] = L, ...rest]) => [a, b, rest])(L)
JSON.stringify(O)
JSON.stringify(O, F)
JSON.stringify([T, { toJSON: F }, O], null, 1)
JSON.stringify({ a: { toJSON(key) { lose(); return box([T, key]) } } })
JSON.parse('{"a":[1,{"b":2}],"c":[3,"d"]}', function (key, v) { lose(); return key === 'a' ? box([T, v]) : key === 'c' ? T : v })
JSON.parse('[[1,2],[3,[4]],5]', function (key, v) { lose(); if (Array.isArray(this)) this.length = lose() % 4; return box([v]) })
new Map(box([[T, T], [T, T]])).size
new Map(stepsOf([[T, T], [T, T]])).size
new Set(I).size
new WeakSet(L) instanceof WeakSet
[...map(N, N)].map(F)
[...set(N, N).values()]
map(N, N).forEach(F)
set(N, N).forEach(F)
(() => { const all = []; for (const [k, v] of map(N, N)) { lose(); all.push(k, v) } return all })()
(() => { const all = []; for (const v of I) { lose(); all.push(v, T) } return all })()
(() => { for (const v of steps(N, N)) { lose(); return [v, T] } })()
(() => { try { return T } finally { lose() } })()
(() => { try { throw T } catch (e) { lose(); return e } finally { lose() } })()
(() => { for (const v of steps(N, N)) { lose(); throw T } })()
(() => { const all = []; for (const key in O) { lose(); all.push(key) } return all })()
set(N, N).union(setlike(N, N))
set(N, N).intersection(setlike(N, N))
set(N, N).difference(setlike(N, N))
set(N, N).symmetricDifference(setlike(N, N))
set(N, N).isSubsetOf(setlike(N, N, N))
set(N, N).isSupersetOf(setlike(N))
set(N, N).isDisjointFrom(setlike(N))
Iterator.from(I).map(F).toArray()
Iterator.from(I).filter(F).toArray()
Iterator.from(I).flatMap((v) => (lose(), I)).toArray()
Iterator.from(I).take(2).toArray()
Iterator.from(I).drop(1).map(F).take(1).toArray()
Iterator.from(I).reduce((a, b) => (lose(), [a, b]))
Iterator.from(I).find(F)
Iterator.concat(L, I, steps(N)).toArray()
L.values().map(F).filter(F).toArray()
set(N, N).values().map(F).toArray()
map(N, N).entries().flatMap((v) => (lose(), v)).toArray()
(function* () { lose(); const a = yield* I; lose(); return [a, yield T] })().next()
[...(function* () { lose(); yield T; yield* I; lose(); yield* L })()]
(() => { const g = (function* () { try { yield T } finally { lose(); yield T } })(); return [g.next(), g.return(T), g.next(), g.next()] })()
Reflect.apply(function (...all) { lose(); return [this, all] }, T, L)
Reflect.apply(function (...all) { lose(); return [this, all] }, T, { length: 3, get 0() { lose(); return T }, get 1() { lose(); return T } })
Reflect.construct(kind(Array), L, kind(Array))
Reflect.construct(class { constructor(...all) { lose(); this.all = all } }, L, watched(() => class { static x = lose() }))
Reflect.ownKeys(watched(() => O))
Reflect.getOwnPropertyDescriptor(watched(() => O), 'a')
Reflect.defineProperty(watched(() => O), 'a', { get value() { lose(); return T } })
Reflect.set(watched(() => O), 'a', T, watched(() => O))
Object.keys(watched(() => O))
Object.assign({}, watched(() => O))
({ ...watched(() => O) })
[...watched(() => L)]
watched(() => L).map(F)
watched(() => L).concat(watched(() => L))
watched(() => L).splice(0, 1, T, T)
watched(() => L).sort()
watched(() => L).reverse()
watched(() => L).flat()
watched(() => watched(() => L)).slice(0, 2)
[watched(() => L), L].flat(2)
[watched(() => L)].filter((a) => (() => T).apply(1, a))
watched(() => F)(T, T)
watched(() => function (...all) { lose(); return [this, all] }).call(T, T, T)
new (watched(() => class { constructor(...all) { lose(); this.all = all } }))(T, ...L)
new (watched(() => class extends kind(Array) { constructor(...all) { super(...all) } }))(T, ...L)
new (class extends watched(() => class { constructor(...all) { lose(); this.all = all } }) {})(T, ...L)
new (class extends kind(Object) { x = T; [(lose(), 'y')] = T; z = (lose(), T) })()
JSON.stringify(watched(() => O))
JSON.stringify([watched(() => L), watched(() => O)])
Object.setPrototypeOf({}, watched(() => O)).a
Object.setPrototypeOf({ __proto__: null }, watched(() => O)) instanceof Object
T instanceof { [Symbol.hasInstance]: (v) => (lose(), box([v]), true) }
T in O
(function (...all) { lose(); return [this, all] }).bind(T, T, T)(T, ...L)
new ((function (...all) { lose(); this.all = all }).bind(T, T, T))(T, ...L)
(function () { lose(); return [...arguments] })(T, ...L)
((a, b = (lose(), T), ...rest) => [a, b, rest])(T, undefined, ...L)
'a1b2c3'.replace(/[a-z](\\d)/g, (...all) => (lose(), box([T, all]), all[1] + T))
'a1b2c3'.replaceAll('b', F)
'a1b2c3'.replace({ [Symbol.replace]: (...all) => (lose(), all) }, T)
'a1b2c3'.replace(Object.assign(/[a-z]/g, { exec(s) { lose(); return turn > 30 ? null : box([T, T]) } }), '<$&$1>')
'a1b2c3'.match(Object.assign(/[a-z]/g, { exec(s) { lose(); return turn > 30 ? null : box([T, T]) } }))
'a1b2c3'.split(T, { valueOf() { lose(); return 9 } })
'a1b2c3'.split(Object.assign(new (kind(RegExp))('[a-z]', 'y'), { lastIndex: 1 }))
[...'a1b2c3'.matchAll(new (kind(RegExp))('[a-z]', 'g'))]
new RegExp(box([T]), { toString() { lose(); return 'g' } }).source
String.raw({ raw: box({ length: 3, get 0() { lose(); return T }, 1: T, 2: T }) }, T, T)
\`\${T}-\${O.a}-\${T}\`
((texts, ...values) => (lose(), [texts.raw, values]))\`a\${T}b\${O.a}c\`
T + O.a + T
T < O.a
T == 'x'
[T] + {} + [T, T]
O.a + (lose(), O.b)
(O.x ??= (lose(), T), O)
(O.a += (lose(), T), O)
(O[T] = (lose(), T), O)
O[T]?.more
T.more.more.name
Math.max({ valueOf() { lose(); return 1 } }, { valueOf() { lose(); return 2 } })
Math.sumPrecise(stepsOf([1, 2, 3]))
new Date(T).getTime()
new Date(2020, { valueOf() { lose(); return 1 } }, { valueOf() { lose(); return 2 } }).getMonth()
new Uint8Array(stepsOf([1, 2, 3])).map((v) => v + lose())
Uint8Array.from(box([{ valueOf() { lose(); return 1 } }, { valueOf() { lose(); return 2 } }]), (v) => (lose(), v))
new Uint8Array(box([{ valueOf() { lose(); return 1 } }, { valueOf() { lose(); return 2 } }]))
new (kind(Float64Array))([3, 1, 2]).sort((a, b) => (lose(), a - b)).filter((v) => lose())
new BigInt64Array(box([{ valueOf() { lose(); return 1n } }, { valueOf() { lose(); return 2n ** 70n } }]))
Object.assign(new Uint8Array(4)).set(box([{ valueOf() { lose(); return 1 } }, { valueOf() { lose(); return 2 } }]), 1)
new Error(T, { get cause() { lose(); return T } }).cause
new AggregateError(I, T).errors
Promise.all(I) instanceof Promise
Promise.resolve({ get then() { lose(); return F } }) instanceof Promise
Symbol(T).description
Object.defineProperty(new String('ab'), 'length', { get value() { lose(); return 2 } })
(0, eval)('(' + (() => 1) + ')()') + lose()
Function(T.name, { toString() { lose(); return 'return arguments' } })(T, T)
`
  .trim()
  .split('\n');

export class Losses {
  constructor(chance) {
    this.chance = chance;
  }
  program() {
    const { chance } = this;
    const most = chance.pick([4, 12, 40]);
    const turns = Array.from({ length: 1 + chance.below(3) }, () =>
      chance.below(most)
    );
    const start = START.replace('TURNS', JSON.stringify(turns)).replace(
      'REVOKES',
      chance.is(0.3)
    );
    const uses = Array.from({ length: 1 + chance.below(3) }, () => {
      const use = this.fill(chance.pick(USES), 2);
      return `try { log(${use}) } catch (e) { log(e) }\nlog(turn);`;
    });
    return `${start}const setlike = (...all) => watched(() => new Set(all.map(made)));\n${uses.join('\n')}\nout.join('\\n')`;
  }
  /** Writes something for each of the single letters. */
  fill(use, depth) {
    return use.replace(/(?<![\w'.$])[LIOFTN](?!\w|':)/g, (letter) =>
      this[letter](depth - 1)
    );
  }
  some(write) {
    return Array.from({ length: this.chance.below(4) }, write).join(', ');
  }
  /** What a function makes that is called `made`: the name of a thing, or how to get something else. */
  N(depth = 0) {
    if (depth <= 0 || this.chance.is(0.7))
      return `'${this.chance.pick([...'abcdefgh'])}'`;
    return this.chance.pick([
      () => `() => ${this.L(depth - 1)}`,
      () => `() => ${this.O(depth - 1)}`,
      () => `() => ${this.seen(`thing('w')`)}`,
      () => '1',
    ])();
  }
  T() {
    return `thing(${this.N()})`;
  }
  /** Sometimes lets a proxy watch an object. Only the proxy has its handler. */
  seen(object) {
    return this.chance.is(0.2) ? `watched(() => ${object})` : object;
  }
  L(depth) {
    return this.seen(`list(${this.some(() => this.N(depth))})`);
  }
  I(depth) {
    const all = this.some(() => this.N(depth));
    const way = this.chance.pick(['steps', 'set', 'map', 'given', 'list']);
    return way === 'list' ? this.L(depth) : `${way}(${all})`;
  }
  O(depth) {
    return this.seen(`object(${this.N(depth)}, ${this.N(depth)})`);
  }
  F() {
    const f = this.chance.pick([
      '((v) => (lose(), v))',
      '((v, k) => (lose(), [v, k]))',
      '((...all) => (lose(), all))',
      'function (...all) { lose(); return this ?? all[0] }',
      '((v) => { v = 0; return lose() % 2 })',
      'box(Object.assign((v) => (lose(), v), { bind: 1 }))',
      '((v) => (lose(), v.name)).bind(1)',
    ]);
    return this.seen(f);
  }
}
