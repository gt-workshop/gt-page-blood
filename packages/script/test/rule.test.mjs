// Runs rules beside the original's `createRuleEngine`: those of its own tests, and others for what a rule can get wrong.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { native } from '../../../tools/bloodjs/test/native.mjs';
import { builds } from './ours.mjs';
import { original, world } from './rules.mjs';

const text = '😀\0However,\nhowever?';
const marked = (span) => `function* detect() {
  yield { start: 0, end: 1 };
  const [start, end] = [${span}];
  yield { start, end };
}`;
const walked = (next, close) => `const detect = () => ({
  [Symbol.iterator]: () => ({ next() { ${next} }, return() { ${close} } }),
})`;
const endless = 'while (true);';
const many = (count, then = '') => `function* detect() {
  for (let i = 0; i < ${count}; i++) yield { start: 0, end: 1 };
  ${then}
}`;

/** A rule that runs code, and marks as much as the code finds: another text, or error, is nearly always another length. */
const telling = (code) => [
  `const detect = () => {
    const found = [];
    try { ${code} } catch (error) { found.push(error) }
    return [{ start: 0, end: 1 + [...found.join()].reduce((sum, c) => (sum * 31 + c.charCodeAt(0)) % 997, 7) }];
  }`,
  'a'.repeat(1000),
];

/** Rules by what they are about, each with a text. */
const rules = {
  'passages from generators, lists and other things': [
    [
      `function* detect(text) {
        for (const m of text.matchAll(/however/gi)) yield { start: m.index, end: m.index + m[0].length };
      }`,
      text,
    ],
    ['const detect = (t) => [{ start: 0, end: t.indexOf("H") }]', text],
    ['let detect = (t) => new Set([{ start: 0, end: 3 }])', text],
    ['var detect = () => []', text],
    ['function detect() { return "" }', text],
    ['detect = () => []', text],
    ['class detect {}', text],
    ['function detect() { return [] } // the end', text],
    ['#!/usr/bin/env node\nfunction detect() { return [] }', text],
    [
      `function detect(text) {
        const found = [];
        const words = /\\b(very|really|quite)\\b/gi;
        let m;
        while ((m = words.exec(text))) found.push({ start: m.index, end: words.lastIndex });
        return found;
      }`,
      'It is very, really QUITE good.\nVery good.',
    ],
  ],
  'with types': [
    `interface Found { start: number; end: number }
    type Word = 'very' | 'quite';
    const words: readonly Word[] = ['very', 'quite'] as const;
    function* detect(text: string): Generator<Found, void, unknown> {
      for (const word of words) {
        const start = text.indexOf(word as string);
        if (start >= 0) yield { start, end: start + word.length } satisfies Found;
      }
    }`,
    `enum Kind { Weak = 1, Strong }
    abstract class Finder<T> {
      protected found: T[] = [];
      constructor(private readonly kind: Kind, public text?: string) {}
      abstract look(): this;
      all(): T[] { return this.kind === Kind.Strong ? this.found : [] }
    }
    class Words extends Finder<{ start: number; end: number }> {
      override look(): this {
        for (const m of this.text!.matchAll(/\\bvery\\b/g))
          this.found.push({ start: m.index!, end: m.index! + m[0].length });
        return this;
      }
    }
    export const unused = Kind[2];
    const detect = (text: string) => new Words(Kind.Strong, text).look().all();`,
    `enum Kind { Weak = 1, Strong }
    const detect = (text: string) => Kind[2] === 'Strong' ? [{ start: 0, end: <number>Kind.Strong }] : [];`,
    `namespace Words { export const very = 1 }
    const detect = (text: string) => [];`,
    `declare const emit: (from: number) => void;
    type Find = (text: string) => { start: number; end: number }[];
    let detect: Find = (text) => [...text].flatMap((c: string, i: number) => c === 'v' ? [{ start: i, end: i + 1 }] : []);`,
    'function detect(text: string): string[] { return [] as string[] ',
    'const detect = (text: ) => []',
    'import type { Rule } from "rules"; const detect = (text: string) => []',
    'import { rule } from "rules"; const detect = (text: string) => []',
    '@sealed class A {} const detect = () => []',
  ].map((source) => [source, 'It is very, quite very good.']),
  'names before they have a value': [
    'x = 1; var x; y = x; var y; const detect = () => [{ start: 0, end: y }]',
    'r = typeof w === "undefined" ? 1 : 2; var w = 1, r; const detect = () => [{ start: 0, end: r }]',
    'function g() { return h } const before = g(); var h = 5; const detect = () => [{ start: 0, end: before ?? g() }]',
    'try { n = 3; var n } catch {} const detect = () => [{ start: 0, end: n }]',
    'switch (1) { case 1: m = 2; var m } const detect = () => [{ start: 0, end: m }]',
    'l = 1; for (var l = 3; 0; ); const detect = () => [{ start: 0, end: l }]',
    'if (0) { var q } q = 2; const detect = () => [{ start: 0, end: q }]',
    'const detect = () => { z = 1; let z; return [] }',
    'const detect = () => { const f = () => z; let z = 3; return [{ start: 0, end: f() }] }',
    'const detect = () => { const f = () => z; f(); let z = 3; return [] }',
    'const detect = () => [{ start: 0, end: typeof late === "function" ? 1 : 2 }]; function late() {}',
    'const detect = () => { new A(); class A {} return [] }',
    'const detect = (a = b, b = 1) => []',
    'const detect = (t, a = t.length, b = a) => [{ start: 0, end: b }]',
  ].map((source) => [source, 'passage']),
  'eval and Function': [
    'const detect = (t) => [{ start: 0, end: eval("t.length") }]',
    'const detect = (t) => { let end = 1; eval("end = 3"); return [{ start: 0, end }] }',
    'const detect = (t) => { eval("var end = 3"); return [{ start: 0, end: typeof end === "undefined" ? 1 : 2 }] }',
    'function detect(t) { return [{ start: 0, end: eval("arguments.length") }] }',
    'class A { end = 3; get() { return eval("this.end") } } const detect = () => [{ start: 0, end: new A().get() }]',
    'const detect = (t) => { const end = 2; return [{ start: 0, end: (0, eval)("typeof end").length }] }',
    'const detect = (t) => [{ start: 0, end: new Function("a", "b", "return a + b")(1, 2) }]',
    'const detect = (t) => { try { eval("1 +") } catch (e) { return [{ start: 0, end: e.name.length }] } }',
    'const detect = (t) => { new Function("return 1 +"); return [] }',
    'const detect = (t) => { const f = eval("() => late"); const late = 4; return [{ start: 0, end: f() }] }',
  ].map((source) => [source, 'a longer passage']),
  'whole numbers of any size': [
    ...['64, -1n', '31, -1n', '200, -5n', '65, -(2n ** 64n)', '0, -5n'].map(
      (args) => `BigInt.asUintN(${args})`
    ),
    '(2n ** 64n - 1n) ** 2n % 1000000007n',
    '-5n >> 1n',
    '5n << -(1n << 70n)',
    '-5n >> (1n << 70n)',
    '(-1n) ** ((1n << 1000000n) + 1n)',
    '5n / 0n',
    '2n ** -1n',
    ...[1048574, 1048575, 1048576].flatMap((bits) => [
      `(1n << ${bits}n) > 0n`,
      `(-1n << ${bits}n) < 0n`,
      `2n ** ${bits}n > 0n`,
      `(-2n) ** ${bits}n > 0n`,
    ]),
    '(1n << 1048574n) + (1n << 1048574n) > 0n',
    '-((1n << 1048574n) + (1n << 1048574n)) < 0n',
    '(1n << 524287n) * (1n << 524287n) > 0n',
    '(1n << 1048500n) % 3n',
    '(1n << 1048574n) % 3n',
    '3n ** (1n << 40n)',
    ...[262143, 262144].map(
      (count) => `BigInt("0x" + "f".repeat(${count})) > 0n`
    ),
    'BigInt("9".repeat(310689))',
    'BigInt("9".repeat(1000000))',
    'BigInt("9".repeat(1000000) + "x")',
  ].map((code) => telling(`found.push(${code})`)),
  'loops over the keys of objects that change': [
    'for (const k in o) { found.push(k); delete o.c }',
    'for (const k in o) { found.push(k); o.z = 1 }',
    'for (const k in o) { found.push(k); delete o[k]; o[k] = 2 }',
    'for (const k in Object.create(o, { b: { value: 1 }, n: { value: 1, enumerable: true } })) found.push(k)',
    'for (const k in Object.assign(Object.create({ x: 1, a: 2 }), o)) found.push(k)',
    'o[2] = 1; o[1] = 1; o.a = 3; delete o.b; o.b = 1; found.push(...Object.keys(o))',
    'for (let i = 0; i < 100; i++) o["k" + i] = i; for (const k in o) if (o[k] % 3) delete o[k]; found.push(...Object.keys(o))',
    'const read = (v) => v.b; read(o); delete o.b; o.b = 7; found.push(read(o)); delete o.b; found.push(read(o))',
    `for (let i = 0; i < 80; i++) o["k" + i] = i;
     const read = (v) => v.k70; read(o); delete o.k3; found.push(read(o)); delete o.k70; found.push(read(o));
     o.k70 = 1; found.push(read(o), Object.keys(o).at(-1))`,
    'for (const k in "abc") found.push(k); for (const k in [1, , 3]) found.push(k)',
    'for (const k in new Proxy(o, { ownKeys: () => ["b", "q", "a"] })) found.push(k)',
  ].map((code) => telling(`const o = { a: 1, b: 2, c: 3 }; ${code}`)),
  'objects that are closed': [
    'o.a = 2; o.b = 2; found.push(o.a, o.b)',
    'found.push(Reflect.set(o, "a", 2), Reflect.set(o, "b", 2), o.a, o.b)',
    'found.push(Reflect.set({ a: 1 }, "a", 2, o), Reflect.set({}, "a", 2, o), Reflect.set({}, "b", 2, o), o.a)',
    'found.push(Reflect.set([7], 0, 2, Object.preventExtensions([1, 2])), Reflect.set(o, "b", 2, {}))',
    'found.push(Reflect.set([7], 0, 2, Object.preventExtensions(new Uint8Array(2))))',
    'found.push(Reflect.set({ a: 1 }, "a", 2, new Proxy(o, {})), o.a)',
    'class A { a = 1; set() { super.a = 2 } } const a = new A(); a.set(); found.push(a.a); Object.seal(a).set()',
    'found.push(Object.isFrozen(Object.freeze(o)), Object.isSealed(o)); o.a = 2',
    'found.push(delete o.a); o.a = 1',
  ].map((code) =>
    telling(`const o = Object.preventExtensions({ a: 1 }); ${code}`)
  ),
  'errors in loops over things that want to be closed': [
    'try { for (const a of list(1)) for (const b of list(2)) throw 3 } catch (e) { found.push(e) }',
    'try { const [a] = list(1), [b] = null } catch (e) { found.push(e.name) }',
    'try { [found.none.a] = list(1) } catch (e) { found.push(e.name) }',
    'for (const a of list(1)) { try { for (const b of list(2)) throw 3 } catch (e) { found.push(e); continue } finally { break } }',
    'try { try { for (const a of list(1)) throw 2 } finally { found.push(3) } } catch (e) { found.push(e) }',
    'try { for (const a of list(1)) try { throw 2 } finally { for (const b of list(3)) throw 4 } } catch (e) { found.push(e) }',
    'out: for (const a of list(1)) for (const b of list(2)) { try { continue out } finally { if (found.length > 3) break out } }',
    'const go = function* () { try { for (const a of list(1)) yield a } catch (e) { yield e } }, g = go(); g.next(); found.push(g.throw(2).value)',
    'for (const a of list(1, () => { throw 2 })) break',
    'try { for (const a of list(1, () => { throw 2 })) throw 3 } catch (e) { found.push(e) }',
    'try { for (const a of list(1, () => 2)) break } catch (e) { found.push(e.name) }',
  ].map((code) =>
    telling(`const list = (name, close = () => ({})) => ({
      [Symbol.iterator]: () => ({ next: () => ({ value: name }), return() { found.push(name); return close() } }),
    }); ${code}`)
  ),
  'deleting from `super`, and names': [
    'class A { b() { delete super.c } } found.push(typeof A); new A().b()',
    'class A { b(c) { delete super[c()] } } new A().b(() => found.push(1))',
    'class A { b(c) { delete super[c()] } } new A().b(() => { throw 1 })',
    'class A {} class B extends A { constructor() { delete super[found.push(1)]; super() } } new B()',
    'y = 1; found.push(delete y, typeof y)',
    'eval("var y = 1"); found.push(delete y, typeof y)',
    'found.push(delete found, typeof found, delete Math, typeof Math, delete missing)',
  ].map(telling),
  'everything that a rule sees is `this` at its top': [
    [
      'const top = () => this; const detect = () => top().marks; this.marks = [{ start: 0, end: 1 }]',
      text,
    ],
    ['const detect = () => (() => this === globalThis ? [] : null)()', text],
    [
      'this.detect = () => eval("(() => this)()") === globalThis ? [] : null',
      text,
    ],
    [
      'const detect = function () { return (() => this)() === undefined ? [] : null }',
      text,
    ],
    ['class detect { static { this.a = 1 } }', text],
  ],
  'nothing but the text': [
    ...['first document', 'second document'].map((text) => [
      `function detect(text) {
        const names = ['fetch', 'postMessage', 'WebSocket', 'document', 'window', 'indexedDB', 'localStorage',
          'process', 'require', 'emit', 'console', 'Intl', 'setTimeout', 'queueMicrotask', 'structuredClone'];
        if (globalThis.last || names.some((name) => name in globalThis)) throw Error('unexpected access');
        globalThis.last = text;
        return [];
      }`,
      text,
    ]),
    [
      'const detect = function () { return this === undefined ? [] : null }',
      text,
    ],
    ['function detect() { return arguments.length === 1 ? [] : null }', text],
  ],
  'a bad passage refuses the whole rule': [
    ...[
      '-1, 1',
      '0, 0',
      '4, 3',
      '1, 6',
      '1, 2',
      '2, 3',
      '1, 5',
      '3, 4',
      '0, 4',
      '0, 1.2',
      '0, Infinity',
      '0, NaN',
      '0, 2 ** 53',
      '0, 1n',
      '0, "1"',
      '0, {valueOf(){return 1}}',
      'undefined, 1',
    ].map((span) => [marked(span), 'a😀\nb']),
    ['function detect() { return [null] }', text],
    ['function detect() { return [undefined] }', text],
    ['function detect() { return [1] }', text],
    ['function detect() { return "abc" }', text],
    ['function detect(t) { return [{ start: 2, end: 3 }] }', 'ab\r'],
    ['function detect(t) { return [{ start: 2, end: 3 }] }', 'ab\u2028'],
    ['function detect(t) { return [{ start: 0, end: t.length }] }', ''],
    [walked('return { value: null }', endless), text],
    [walked('return { value: null }', 'throw 1'), text],
    [walked('return { value: null }', 'return 1'), text],
  ],
  errors: [
    ...[
      'throw new Error(t)',
      `throw { get message() { ${endless} }, stack: t }`,
      'return Promise.resolve([])',
      'return null',
      'return 1',
      'arguments.callee',
      'missing = 1',
      'new ArrayBuffer(64 * 1024 * 1024); return []',
      'return [{ get start() { throw 1 } }]',
      'return Promise.reject()',
      'eval("1 +")',
    ].map((body) => [`function detect(t) { ${body} }`, 'private words']),
    ['async function detect() { return [] }', text],
    ['async function* detect() { yield { start: 0, end: 1 } }', text],
    [walked('throw 1', endless), text],
    [walked('return { value: { get end() { throw 1 } } }', 'return {}'), text],
  ],
  'programs without a function': [
    'function* detect(',
    'const misspelled = () => []',
    'const detect = null',
    'throw 1; function detect() { return [] }',
    'export function detect() { return [] }',
    'import "a"; function detect() { return [] }',
    'await 1; function detect() { return [] }',
    'function detect() { return [] } /*',
    'let detect; let detect',
    'with ({}) {} function detect() {}',
    '',
  ].map((source) => [source, text]),
  limits: [
    ['function* detect() { while (true) yield { start: 0, end: 1 } }', text],
    [`function* detect() { yield { get start() { ${endless} } } }`, text],
    [`function detect() { ${endless} }`, text],
    [`function detect() { try { ${endless} } finally { return [] } }`, text],
    [walked('return { value: { get end() { throw 1 } } }', endless), text],
    [endless, text],
    ['const detect = (t) => /^(a*)*$/.test(t)', `${'a'.repeat(40)}b`],
    [many(500), text],
    [many(501), text],
    [many(500, 'yield null;'), text],
    [many(500, 'throw 1;'), text],
    [many(500, endless), text],
  ],
};

function answer(source, text) {
  try {
    return { matches: builds.fast.rule.detect(source, text, world) };
  } catch (error) {
    if (error.type !== 'script.rule.Trouble') throw error;
    return { trouble: error.value };
  }
}
for (const [name, cases] of Object.entries(rules))
  test(`${name} (${cases.length} rules)`, () => {
    for (const [source, text] of cases)
      assert.deepEqual(answer(source, text), original(source, text), source);
  });

// The original's engine breaks down here, unless Node has more stack than usual.
test('a rule that calls itself without an end fails', () => {
  for (const source of [
    'const detect = () => detect()',
    'const detect = (t) => [t].map(detect)',
  ])
    assert.deepEqual(answer(source, text), { trouble: 'Failed' }, source);
});

// The original only stops these by the time, and takes up to two gigabytes until then.
test('a rule can only hold so much, even when no time goes by', () => {
  const names = `Array.from({ length: 30000 }, (_, i) => 'v' + i).join()`;
  for (const body of [
    'while (true) a.push(b.slice())',
    'while (true) a.push((() => [...b])())',
    'while (true) a.push(((...all) => all)(...b))',
    `Function('const a = []; let ' + ${names} + '; while (true) a.push(() => eval())')()`,
    `Function('let ' + ${names} + ';' + '() => eval(); '.repeat(4000))()`,
  ]) {
    const source = `function detect() { const a = [], b = Array(50000).fill(1.5); ${body} }`;
    assert.throws(
      () => builds.fast.rule.detect(source, '', { ...world, now: () => 0 }),
      { type: 'script.rule.Trouble', value: 'Limit' },
      body
    );
  }
});

test('the native program answers the same', () => {
  const code = `
/// A world where time goes on with every look at the clock, however busy the computer is.
layer Ticking(): script.machine.World {
    let looks: std.sync.Atomic<u64> = std.sync.Atomic.new<u64>(0)
    fn now() -> u64 { looks.fetch_add(1, .Relaxed) * 500_000 }
    fn date() -> f64 { 0.0 }
    fn zone(_date: f64) -> f64 { 0.0 }
    fn chance() -> f64 { 0.5 }
}
/// The question has a rule and a text.
pub fn answer(question: str) -> str {
    let parts = question.split("\\u{1}")
    provide { Ticking() } {
        let spans = script.rule.detect(parts[0], parts[1]) catch { trouble => return "$trouble" }
        std.text.join(["\${s.start}-\${s.end}" for s in spans], " ")
    }
}`;
  const asked = Object.values(rules).flat();
  const answers = native(code, ['chars', 'script'])(
    asked.map((rule) => rule.join('\u{1}'))
  );
  for (const [i, [source, text]] of asked.entries()) {
    const { matches, trouble } = original(source, text);
    const said = matches?.map((m) => `${m.start}-${m.end}`).join(' ');
    assert.equal(answers[i], said ?? `Trouble.${trouble}`, source);
  }
});
