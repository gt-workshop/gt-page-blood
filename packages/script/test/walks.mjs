// What goes through an iterator, and the ways in which the iterator can fail while that happens.

/** Where an iterator fails, and after how many steps. `end` and the later ones are allowed, only unusual. */
export const FAILURES = ['next', 'plain', 'done', 'value', 'end']
  .flatMap((where) => [0, 1].map((at) => [where, at]))
  .concat(['noreturn', 'back', 'odd', 'none'].map((where) => [where, 0]));

/** What programs can do with an iterator `X`, or with one that has the methods for iterators, `Y`. */
export const USES = `
[...X]
[0, ...X, 1]
((...a) => a.length)(...X)
new (class { constructor(...a) { this.n = a.length } })(...X)
Array.from(X)
Array.from(X, (v) => v[0])
Array.from(X, no)
Array.from.call(function () { return Object.freeze({}) }, X)
new Set(X).size
new Map(X).size
new WeakSet(X)
new WeakMap(X)
Object.fromEntries(X)
Object.groupBy(X, (v) => v[0])
Object.groupBy(X, no)
Map.groupBy(X, (v) => v[0]).size
Map.groupBy(X, no)
const [a] = X; a
const [a, b, c, d] = X; [a, b, c, d]
const [...r] = X; r
const [a, ...r] = X; r
let o = {}; [o.a, o.b] = X; o
const [a = no(), b] = X; a
const [, , , , e = no()] = X; e
for (const v of X) say(v[0])
for (const v of X) break
for (const v of X) no()
for (const [v] of X) say(v)
(function* () { yield* X })().next()
const g = (function* () { yield* X })(); g.next(); g.return(4)
const g = (function* () { yield* X })(); g.next(); try { g.throw(4) } catch (e) { say(String(e)) }
[...(function* () { return yield* X })()]
new Uint8Array(X).length
Uint8Array.from(X).length
Uint8Array.from(X, no)
new AggregateError(X).errors.length
Y.map((v) => v[0]).toArray()
Y.map(no).next()
Y.filter((v) => v[0] > 1).toArray()
Y.filter(no).next()
Y.take(1).toArray()
Y.take(5).toArray()
Y.drop(1).toArray()
Y.drop(5).toArray()
Y.flatMap((v) => v).toArray()
Y.flatMap((v) => 3).next()
Y.flatMap(no).next()
Y.forEach((v) => say(v[0]))
Y.forEach(no)
Y.reduce((a, b) => a + b[0], 0)
Y.reduce(no)
Y.some((v) => v[0] == 2)
Y.every((v) => v[0] < 2)
Y.find((v) => v[0] == 2)
Y.toArray().length
Iterator.from(X).toArray().length
Iterator.concat(X, [5]).toArray().length
const i = Iterator.concat(X); i.next(); i.return()
const i = Y.map((v) => v); i.next(); i.return()
const i = Y.flatMap((v) => X); i.next(); i.return()
new Set([1]).union({ size: 1, has() {}, keys() { return X } }).size
new Set([1]).isSupersetOf({ size: 1, has() {}, keys() { return X } })
new Set([1]).intersection({ size: 0, has() {}, keys() { return X } }).size
new Set([1]).symmetricDifference({ size: 1, has() {}, keys() { return X } }).size
new Set([1]).isDisjointFrom({ size: 0, has() {}, keys() { return X } })
new Set([1]).difference({ size: 0, has() {}, keys() { return X } }).size
Promise.all(X) instanceof Promise
Promise.race(X) instanceof Promise
Promise.allSettled(X) instanceof Promise
Promise.any(X) instanceof Promise
String.raw({ raw: X })
Math.max(...X)
Reflect.apply(Math.max, null, X)`
  .trim()
  .split('\n');

const START = String.raw`let out = [];
const say = (v) => { out.push(v); return v };
const no = () => { say('call'); throw 'F' };
const X = (where, at) => {
  let i = 0;
  const next = () => {
    say('next' + i);
    if (i++ === at) {
      if (where === 'next') throw 'E';
      if (where === 'plain') return 3;
      if (where === 'done') return { get done() { say('done'); throw 'D' } };
      if (where === 'value') return { done: false, get value() { say('value'); throw 'V' } };
      if (where === 'end') return { done: true, get value() { say('value'); return 9 } };
    }
    return { done: i > 3, value: [i, i] };
  };
  const end = () => {
    say('return');
    if (where === 'back') throw 'R';
    return where === 'odd' ? 5 : {};
  };
  const own = {
    [Symbol.iterator]() { say('start'); return own },
    get next() { say('get next'); return next },
    get return() { say('get return'); return where === 'noreturn' ? undefined : end },
  };
  return own;
};
const Y = (where, at) => Object.setPrototypeOf(X(where, at), Iterator.prototype);
const attempt = (where, at, use) => {
  out = [];
  let got;
  try { got = JSON.stringify(use(where, at)) } catch (e) { got = 'throws ' + e }
  return [where, at, ...out, got].join(' ');
};
`;
/** A program that does something with iterators that fail, and writes down what happened with each of them. */
export function walk(use, failures) {
  const code = use.replaceAll(/\b[XY]\b/g, '$&(where, at)');
  return `${START}const use = (where, at) => eval(${JSON.stringify(code)});
[${failures.map(([where, at]) => `attempt('${where}', ${at}, use)`).join()}].join('\\n')`;
}
