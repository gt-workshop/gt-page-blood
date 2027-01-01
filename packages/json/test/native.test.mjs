// Natively a value is a text that knows its parts. It has to say what JavaScript makes of the same text. `SEED=7` makes
// the same texts again.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { native } from '../../../tools/bloodjs/test/native.mjs';

const answers = native(
  `
/// What a value is as a text, and after it was taken apart and made anew.
pub fn answer(question: str) -> str {
    let v = json.parse(question) ?? return "no"
    "\${v.write()}\\n\${again(v).write()}"
}
fn again(v: json.Value) -> json.Value {
    if v.is_null() { return json.null() }
    if v.as_str() is .Some(text) { return json.text(text) }
    if v.as_f64() is .Some(x) { return json.number(x) }
    if v.as_bool() is .Some(on) { return json.boolean(on) }
    if v.is_list() { return json.list([again(item) for item in v.items()]) }
    let o = json.object()
    for (key, value) in v.entries() { o.put(key, again(if v.has(key) { v.get(key) ?? json.null() } else { value })) }
    o.done()
}`,
  ['json']
);

const seed = Number(process.env.SEED ?? Date.now() % 1e6);
console.log(`seed ${seed}`);
let state = seed;
const random = (n) => {
  state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
  return Math.floor((state / 2 ** 32) * n);
};
const pick = (list) => list[random(list.length)];
const some = (most, make) => Array.from({ length: random(most) }, make);

const space = () =>
  random(4) ? '' : some(3, () => pick([' ', '\n', '\t', '\r'])).join('');
const letter = () =>
  pick([
    ...['a', 'é', '雪', '👩‍🚀', ' ', '/', '\u2028', '\u007f'],
    ...['\\n', '\\"', '\\\\', '\\/', '\\b', '\\f', '\\r', '\\t', '\\u0041'],
    ...[
      '\\u00e9',
      '\\u0000',
      '\\u001F',
      '\\ud83d\\uDE00',
      '\\ud83d',
      '\\udc00',
    ],
  ]);
const text = (start = '') => `"${start}${some(8, letter).join('')}"`;
const number = () =>
  pick([
    () => `${random(10)}`,
    () => `-${random(1e6)}`,
    () => `${1 + random(9)}${some(40, () => random(10)).join('')}`,
    () => `${random(100)}.${some(20, () => random(10)).join('')}0`,
    () => `0.${'0'.repeat(random(9))}${random(1000)}`,
    () => `${random(10)}e${pick(['', '+', '-'])}${random(25)}`,
    () => `-${random(10)}.${random(100)}E${pick(['', '+', '-'])}${random(330)}`,
    () => pick(['-0', '0.0', '1e400', '5e-324', '1.7976931348623157e308']),
  ])();
/** Things in a list or an object, with spaces around them. */
const inside = (most, make) =>
  space() + some(most, (_, i) => make(i) + space()).join(`,${space()}`);
/** Keys differ and aren't numbers, because JavaScript would change their order. */
const value = (depth) =>
  pick([
    () => text(),
    number,
    () => pick(['true', 'false', 'null']),
    () => `[${depth ? inside(5, () => value(depth - 1)) : ''}]`,
    () =>
      `{${depth ? inside(5, (i) => `${text('abcde'[i])}${space()}:${space()}${value(depth - 1)}`) : ''}}`,
  ])();
const PIECES = [
  ...['', ',', ':', '"', '\\', '[', ']', '{', '}', '0', '-', '.', 'e', 't'],
  ...['null', ' ', '\n', '\u0000', '\u0001', '\u00a0', '\ufeff', '\\u12', "'"],
];
/** The same with a mistake, or with another meaning. */
const changed = (json) => {
  const at = random(json.length + 1);
  return json.slice(0, at) + pick(PIECES) + json.slice(at + random(3));
};

/** What JavaScript answers. A native text can't have half a character. */
function expected(json) {
  let v;
  try {
    v = JSON.parse(json);
  } catch {
    return 'no';
  }
  const own = JSON.stringify(v).replace(/\\\\|\\ud[89a-f]../g, (found) =>
    found === '\\\\' ? found : '\ufffd'
  );
  return `${own}\n${own}`;
}

test('native values are the ones of JavaScript', () => {
  const texts = [
    ...['', ' ', 'nul', 'nulls', '[,]', '[1,]', '{"a":1,}', '{"a"}', '{a:1}'],
    ...['01', '-', '-01', '1.', '.5', '1e', '+1', '"', '"\n"', '"\\x"', '[}'],
    ...[
      'true false',
      '[]]',
      '{"a":1 "b":2}',
      '\ufeff1',
      '1\u0000',
      '[1\u0000]',
    ],
    ...Array.from({ length: 20000 }, () => space() + value(4) + space()),
    ...Array.from({ length: 20000 }, () => changed(value(3)).toWellFormed()),
  ];
  const all = answers(texts);
  assert.equal(all.length, texts.length);
  for (const [i, json] of texts.entries())
    if (!hasTwins(json))
      assert.equal(all[i], expected(json), JSON.stringify(json));
});

/** Whether a mistake made two keys the same, or a key a number. */
function hasTwins(json) {
  const keys = json.match(/"(?:[^"\\]|\\.)*"(?=\s*:)/gs) ?? [];
  return keys.some((key) => !/^"[a-e]/.test(key));
}

test('the last of two keys counts', () => {
  const [answer] = answers(['{"a":1,"b":2,"\\u0061":3}']);
  assert.match(answer, /\n\{"a":3,"b":2,"a":3\}$/);
});

test('lists and objects in thousands of others', () => {
  for (const [from, to] of [
    ['[', ']'],
    ['{"a":', '}'],
  ]) {
    const json = `${from.repeat(3000)}1${to.repeat(3000)}`;
    assert.equal(answers([json])[0], `${json}\n${json}`);
  }
});
