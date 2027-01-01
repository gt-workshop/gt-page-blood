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
