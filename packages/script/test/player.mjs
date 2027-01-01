// What the machine of `script` runs in `twins.test.mjs`. It calls every function of the library and runs short codes with
// random values, and writes down what comes of it.
import { readFileSync } from 'node:fs';

/** What can be done with three values `a`, `b` and `c`. */
const codes = readFileSync(new URL('codes.txt', import.meta.url), 'utf8')
  .trim()
  .split('\n');

/** A program that gives the player for a seed. */
export const program = `(seed) => (${player})(seed, ${JSON.stringify(codes)})`;

/**
 * Goes to the machine as a text, so it can only use what is in it. Gives `step`, which makes a few calls and tells them,
 * and `show`, which writes any value.
 */
function player(seed, CODES) {
  const {
    apply,
    construct,
    getOwnPropertyDescriptor,
    getPrototypeOf,
    ownKeys,
  } = Reflect;
  const { floor, imul, max, min } = Math;
  const { from } = Array;
  const { is: same } = Object;
  const inherited = Object.prototype.isPrototypeOf;

  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = imul(t ^ (t >>> 15), t | 1);
    t ^= t + imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
  const below = (n) => floor(next() * n);
  const is = (share) => next() < share;
  const pick = (list) => list[below(list.length)];

  /** Whether a property can be written, is seen in a loop and can be changed. */
  const marksOf = (p) =>
    [p.writable, p.enumerable, p.configurable]
      .map((on) => (on ? 1 : 0))
      .join('');
  // Everything in the library, with where it is.
  const known = new Map();
  const functions = [];
  const table = [];
  const walk = (o, path) => {
    const isThing = typeof o === 'object' || typeof o === 'function';
    if (!isThing || o === null || known.has(o)) return;
    known.set(o, path);
    for (const key of ownKeys(o)) {
      const name = typeof key === 'symbol' ? `[${String(key)}]` : `.${key}`;
      const p = getOwnPropertyDescriptor(o, key);
      const value = p.get || p.set ? 'computed' : typeof p.value;
      table.push(`${path}${name} ${marksOf(p)} ${value}`);
      for (const [kind, f] of [
        ['', p.value],
        ['get ', p.get],
        ['set ', p.set],
      ]) {
        if (typeof f === 'function' && !known.has(f))
          functions.push({ name: `${kind}${path}${name}`, f, home: o });
        walk(f, `${kind}${path}${name}`);
      }
    }
    walk(getPrototypeOf(o), `${path}.__proto__`);
  };

  // Random values.
  const TEXTS = [
    '|a|b|ab|abcabc|It is very, very good.\nBut…|A,b;c|À la ÉTÉ|ß ﬁ İ ı ǆ|ὈΔΥΣΣΕΎΣ ΑΣ|e\u0301 \u1e9b\u0323|각 각|😀',
    'a😀b👩‍👩‍👧|\ud83d|\ude00x|\ude00\ud83d|\t\u00a0x\ufeff|0|1|-0| 12 |1e3|0x1f|0b2|12.5px|NaN|1_0|{"a":1,}',
    '[1,{"a":[true,null]}]|{"a":1.50,"b":"\\u00e9\\ud800"}|2024-02-30T12:00:00Z|2021-03-04|2021-03-04T05:06',
    '+012021-01|Tue, 5 Mar 2024 10:20:30 GMT+0200|Mar 5 2024 1:2 pm|99/1/2|$& $1 $<n> $$|length|constructor',
    'a b|gi|return a|%E9|%F0%9F%98%80 %zz|NFKD|base|0123456789abcdef',
  ]
    .join('|')
    .split('|')
    .concat('x'.repeat(300));
  const PATTERNS = [
    String.raw`a . ^. $ \b (a)|(b) (?<n>\w+)\s (.)\1 \W [^a-c]+ (?=very) (?<!very\s)very a{2,3}? (?:b|a)*c [\d.]+`,
    String.raw`i|ß [à-ï] σ+ (?<a>a)(?<b>b)? \k<n>(?<n>b) (?:)* \x61\u0062 \u{1f600} [\ude00-\udfff] \cA ((a)|b)*`,
    String.raw`(a*)*b (?<=(\w)(\w))c (?i:B)a ^\s*$ \0 [] [^] \p{Lu} \p{Script=Greek}+ \P{L} \p{scx=Latn}+ [\p{P}\s]+`,
    String.raw`\p{Lu}\p{Ll}* \p{Emoji} \p{RGI_Emoji} [\p{L}--[a-z]] [\p{L}&&[é-ß]] [\q{ab|c}a] \P{Lowercase}+`,
  ]
    .join(' ')
    .split(' ')
    .concat('');
  const number = () => {
    switch (below(6)) {
      case 0:
        return pick([
          ...[0, -0, 1, -1, 0.5, -1.5, 1.005, 255, 256, 2 ** 31, -(2 ** 31)],
          ...[2 ** 32, 2 ** 53, 1e21, 1e-7, 5e-324, 1.7976931348623157e308],
          ...[NaN, Infinity, -Infinity, 8.64e15, 1709634030123, 123456.789],
        ]);
      case 1:
        return below(1000) / 8;
      case 2:
        // 10 ** 23 is right between two numbers, and the system says which one it is.
        return (next() - 0.5) * 10 ** below(23);
      default:
        return below(9) - 2;
    }
  };
  const text = () =>
    is(0.8)
      ? pick(TEXTS)
      : from({ length: below(4) }, () => pick(TEXTS)).join(
          pick(['', ' ', ','])
        );
  const big = () =>
    pick([0n, 1n, -1n, 2n, 7n, 255n, 2n ** 63n, -(2n ** 64n), 10n ** 30n]) +
    BigInt(below(3));
  const symbols = [
    Symbol('a'),
    Symbol.for('a'),
    Symbol(),
    Symbol.iterator,
    Symbol.toPrimitive,
    Symbol.species,
  ];
  const key = () =>
    pick([
      () => pick(['a', 'b', 'length', 'x y', 'toString', 'then', 'é']),
      () => pick(['a', 'b', 'c']),
      () => below(5),
      () => pick(symbols),
    ])();
  const FUNCTIONS = [
    'x|x + y|x - y|x < y ? -1 : 1|x % 2|[x, x]|{ throw x }|x === y|`${x}`|[typeof x, y]|{ x[y] = z; return x }|z|!x',
    '({ a: x, b: y })|x?.length|"$1"|x?.toString()|undefined',
  ]
    .join('|')
    .split('|')
    .map((body) => (0, eval)(`(x, y, z) => ${body}`));
  const list = (depth, most = 5) =>
    from({ length: below(most) }, () => make(depth - 1));
  const pairs = (depth) =>
    from({ length: below(4) }, () => [make(depth - 1), make(depth - 1)]);
  /** Some patterns can't have some flags. */
  const regex = (flags) => {
    try {
      return new RegExp(pick(PATTERNS), pick(flags));
    } catch (error) {
      return error;
    }
  };
  const NUMBERS = [
    ...[Int8Array, Uint8Array, Uint8ClampedArray, Int16Array, Uint16Array],
    ...[Int32Array, Uint32Array, Float32Array, Float64Array],
  ];
  const MAKERS = [
    ...[number, number, number, number, text, text, text, text],
    () => undefined,
    () => null,
    () => is(0.5),
    big,
    () => pick(symbols),
    (depth) => list(depth),
    (depth) => list(depth, 9),
    () => from({ length: below(12) }, number),
    () => from({ length: below(8) }, text),
    () => [1, , 'a', , undefined],
    (depth) => object(depth),
    (depth) => object(depth),
    (depth) => Object.freeze(object(depth)),
    (depth) => Object.assign(Object.create(null), object(depth)),
    (depth) => Object.create(object(depth)),
    () => pick(FUNCTIONS),
    () => pick(FUNCTIONS),
    () => pick(FUNCTIONS).bind(make(0), make(0)),
    () =>
      function named(a, b = 1, ...c) {
        return [this === undefined, a, b, c, new.target === undefined];
      },
    () =>
      class Own {
        static count = 1;
        #secret = 2;
        constructor(a) {
          this.a = a;
        }
        get secret() {
          return this.#secret;
        }
      },
    () =>
      function* () {
        const got = yield 1;
        yield got;
        return 3;
      },
    () =>
      (function* () {
        yield* [1, 'b', 3];
      })(),
    () => async (x) => await x,
    () =>
      (async function* () {
        yield 1;
      })(),
    () => regex(['', 'g', 'i', 'gi', 'u', 'y', 'dgs']),
    () => regex(['', 'g', 'im', 'giu', 'v', 'sy']),
    () => new Date(is(0.5) ? text() : below(4e12) - 1e12),
    () => new Date(2000 + below(40), below(14), below(40), below(30)),
    (depth) => new Map(pairs(depth)),
    (depth) => new Set(list(depth, 6)),
    () => new WeakMap([[{}, 1]]),
    () => new WeakSet([{}]),
    () => new WeakRef({}),
    () => new (pick(NUMBERS))(from({ length: below(9) }, number)),
    () => new (pick(NUMBERS))(new ArrayBuffer(16), 8, below(2)),
    () => new BigInt64Array([1n, -5n, big()]),
    () => new BigUint64Array(below(3)),
    () => new ArrayBuffer(below(20)),
    () => new ArrayBuffer(8, { maxByteLength: 16 }),
    () => new SharedArrayBuffer(8),
    () => new DataView(new ArrayBuffer(8 + below(9)), below(3)),
    (depth) => new Proxy(object(depth), {}),
    (depth) =>
      new Proxy(object(depth), {
        get: (target, name) => (name === 'a' ? 'from a trap' : target[name]),
        has: () => true,
        ownKeys: (target) => [...ownKeys(target), 'extra'],
      }),
    (depth) => new Error(text(), { cause: make(depth - 1) }),
    () => new RangeError(),
    (depth) => new AggregateError(list(depth), text()),
    () => Promise.resolve(1),
    () => new Promise(() => {}),
    () => Object(pick([1, 'ab', true, 5n, symbols[0]])),
    (depth) => list(depth).entries(),
    () => text()[Symbol.iterator](),
    (depth) => new Map(pairs(depth)).entries(),
    (depth) => new Set(list(depth)).values(),
    () => text().matchAll(/\w|(é)/gu),
    (depth) => list(depth).values().map(pick(FUNCTIONS)),
    () => Iterator.from({ next: () => ({ value: 1, done: is(0.5) }) }),
    () => (0, eval)('(function () { return arguments })')(1, 'b', {}),
    () => new FinalizationRegistry(() => {}),
  ];
  const object = (depth) => {
    const o = {};
    for (let i = below(5); i > 0; i--) {
      const [name, value] = [key(), make(depth - 1)];
      if (is(0.85)) o[name] = value;
      else
        Object.defineProperty(o, name, {
          get: is(0.8) ? () => value : undefined,
          set: is(0.5) ? () => {} : undefined,
          enumerable: is(0.7),
          configurable: true,
        });
    }
    if (is(0.1)) o[pick(['toString', 'valueOf', 'toJSON'])] = () => make(0);
    return o;
  };
  const make = (depth = 2) =>
    (depth > 0 ? pick(MAKERS) : MAKERS[below(13)])(depth);

  // Writing values.
  const tagOf = (v) => apply(Object.prototype.toString, v, []);
  const getter = (from, name) => getOwnPropertyDescriptor(from, name).get;
  /** What is in a thing of a kind that the library knows. */
  const INSIDE = [
    ['source', getter(RegExp.prototype, 'source')],
    ['flags', getter(RegExp.prototype, 'flags')],
    ['time', Date.prototype.getTime],
    ['size', getter(Map.prototype, 'size')],
    ['size', getter(Set.prototype, 'size')],
  ];
  const cut = (t, most) => {
    if (t.length <= most) return t;
    let sum = 0;
    for (let i = 0; i < t.length; i++)
      sum = (imul(sum, 31) + t.charCodeAt(i)) | 0;
    return `${t.slice(0, most)}…${t.length} ${sum}`;
  };
  const write = (v, depth, seen) => {
    switch (typeof v) {
      case 'string':
        return JSON.stringify(cut(v, 120));
      case 'number':
        return same(v, -0) ? '-0' : `${v}`;
      case 'bigint':
        return `${v}n`;
      case 'undefined':
      case 'boolean':
      case 'symbol':
        return String(v);
    }
    if (v === null) return 'null';
    if (known.has(v)) return `<${known.get(v)}>`;
    if (seen.includes(v)) return `#${seen.indexOf(v)}`;
    seen.push(v);
    let out = typeof v === 'function' ? 'function' : tagOf(v);
    if (depth > 3) return out;
    for (const [name, ask] of INSIDE)
      try {
        out += ` ${name} ${apply(ask, v, [])}`;
      } catch {}
    const keys = ownKeys(v);
    const parts = keys.slice(0, 12).map((name) => {
      const p = getOwnPropertyDescriptor(v, name);
      if (!p) return `${String(name)}?`;
      const marks = marksOf(p) === '111' ? '' : `(${marksOf(p)})`;
      const value =
        p.get || p.set ? 'computed' : write(p.value, depth + 1, seen);
      return `${typeof name === 'symbol' ? String(name) : name}${marks}: ${value}`;
    });
    if (keys.length > 12) parts.push(`${keys.length} in all`);
    const proto = known.get(getPrototypeOf(v)) ?? 'its own';
    return `${out} {${parts.join(', ')}} of ${proto}`;
  };
  const show = (v) => {
    try {
      return cut(write(v, 0, []), 700);
    } catch (error) {
      return `can't be shown: ${error?.message}`;
    }
  };

  // What happens in a step.
  const makers = new Map();
  /** What makes values that have the functions of `home`. */
  const makersOf = (home) => {
    if (!makers.has(home))
      makers.set(
        home,
        MAKERS.filter((maker) =>
          from({ length: 4 }, () => maker(1)).some(has(home))
        )
      );
    return makers.get(home);
  };
  const has = (home) => (v) => {
    try {
      return v != null && apply(inherited, home, [Object(v)]);
    } catch {
      return false;
    }
  };
  const isConstructor = (f) => {
    try {
      construct(Object, [], f);
      return true;
    } catch {
      return false;
    }
  };
  const pool = [];
  const argument = () => (is(0.7) ? pick(pool) : make(1));
  /** Something to call the function of `home` on. */
  const selfFor = (home) => {
    if (is(0.07)) return argument();
    const own = pool.filter(has(home));
    if (own.length && is(0.7)) return pick(own);
    const ways = makersOf(home);
    return ways.length ? pick(ways)(2) : home;
  };
  const keep = (v) => {
    if (!known.has(v)) pool.push(v);
  };
  /** The last digits of these depend on the system, and on the browser. */
  const ROUGH =
    'acos acosh asin asinh atan atan2 atanh cbrt cos cosh exp expm1 log log10 log1p log2 pow sin sinh tan tanh'
      .split(' ')
      .map((name) => Math[name]);
  const rounded = (v) =>
    typeof v === 'number' && Number.isFinite(v) ? Number(v.toPrecision(12)) : v;
  const told = (does) => {
    try {
      const value = does();
      keep(value);
      return `gives ${show(value)}`;
    } catch (error) {
      return `throws ${show(error)}`;
    }
  };
  const call = () => {
    if (pool.length > 40) pool.splice(below(20), 20);
    while (pool.length < 20) keep(make());
    if (is(0.35)) {
      const code = pick(CODES);
      const args = [argument(), argument(), argument()];
      const before = args.map(show).join(' and ');
      const f = new Function(
        'a',
        'b',
        'c',
        (is(0.5) ? '"use strict";' : '') + code
      );
      const what = told(() =>
        code === 'return a ** b' ? rounded(f(...args)) : f(...args)
      );
      return `${code} with ${before} ${what} now ${args.map(show).join(' and ')}`;
    }
    const { name, f, home } = pick(functions);
    const args = from(
      { length: max(0, min(f.length, 4) + below(3) - 1) },
      argument
    );
    const self = selfFor(home);
    const isNew = is(0.6) && isConstructor(f);
    const before = `${isNew ? 'new ' : ''}${name} of ${show(self)} with ${args.map(show).join(' and ')}`;
    const what = told(() => {
      const value = isNew ? construct(f, args) : apply(f, self, args);
      return ROUGH.includes(f) ? rounded(value) : value;
    });
    return `${before} ${what} now ${show(self)}`;
  };

  walk(Object, 'Object');
  walk(Function, 'Function');
  for (const name of ownKeys(globalThis))
    if (typeof name === 'string' && name !== 'own')
      walk(globalThis[name], name);
  walk(globalThis, 'globalThis');
  const hidden = [
    ...[[].values(), ''[Symbol.iterator](), new Map().keys(), new Set().keys()],
    ...[
      'a'.matchAll(/a/g),
      [].values().map(same),
      Iterator.from({ next: same }),
    ],
    ...[
      function* () {},
      async () => {},
      async function* () {},
      new Int8Array(),
    ],
    ...[(function* () {})(), (async function* () {})()],
  ];
  hidden.forEach((o, i) => walk(getPrototypeOf(o), `hidden${i}`));
  return {
    show,
    table: () => table.join('\n'),
    values: () => from({ length: 5 }, () => make()),
    step: () => from({ length: 5 }, call).join('\n'),
  };
}
