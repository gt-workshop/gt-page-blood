// What the JavaScript build reads and writes, which native Blood has to agree with.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { build } from '../../../tools/bloodjs/test/build.mjs';

const { fast } = await build(
  `
@derive(json.Json, Copy, Eq, Show)
pub enum Side { Left, FarRight }
@derive(json.Json, Eq, Show)
pub struct Reply {
    pub id: str
    pub updated_at: f64
    pub side: Side = .Left
    pub labels: Vec<str> = []
    pub note: Option<str>
    pub sizes: Map<str, u32> = Map.new()
}
@derive(json.Json, Eq, Show)
@json.Json(tag: "type")
pub enum Block { Rule, Heading { level: u8 }, Reply(Reply), Group { blocks: Vec<Block> } }
pub fn again(text: str) -> str {
    try { json.encode(json.decode<Vec<Block>>(text)?) } catch { json.Bad { at, wanted } => "$at: $wanted" }
}
pub fn parts(text: str) -> Vec<str> {
    let v = try { json.parse(text)? } catch { json.Bad { .. } => json.null() }
    [v.write(), "\${v.has("a")} \${v.get("a") is .Some} \${v.items().len()} \${v.entries().len()}"]
}
/// The same for somebody who only looks, and what is in its first item or under "a".
pub fn looked(text: str) -> Vec<str> {
    let v = try { json.parse(text)? } catch { json.Bad { .. } => json.null() }
    let p = v.part()
    let inner: Vec<str> = [item.value().write() for item in p.items()]
    if p.get("a") is .Some(own) { inner.push(own.value().write()) }
    inner.insert(0, "\${p.has("a")} \${p.get("a") is .Some} \${p.items().len()} \${p.is_object()}") ?? ()
    inner.insert(0, p.value().write()) ?? ()
    inner
}
pub fn with_others(text: str, path: Vec<u64>, from: u64, to: u64, others: str) -> str {
    let v = json.parse(text) ?? return ""
    let items = (json.parse(others) ?? return "").items()
    let made = v.clone().with_items("content", path, from, to, items).write()
    if v.write() == text { made } else { "It has changed what it was given." }
}
/// Some objects in each other, each with its number.
pub fn nested(count: u64) -> str {
    let o = json.object()
    fill(mut o, count)
    o.done().write()
}
fn fill(mut o: json.Object, count: u64) {
    o.put("type", json.number(count.to_f64()))
    o.put_objects("content", count, { mut one, i => fill(mut one, i) })
    o.put("last", json.null())
}`,
  ['json']
);

const REPLY = '"id":"é\\"","updatedAt":0.5,"side":"far-right","labels":["😀"]';
const ANSWERS = [
  ['[{"type":"rule"},{"type":"heading","level":2}]'],
  ['[{"type":"group","blocks":[{"type":"group","blocks":[]}]}]'],
  [`[{"type":"reply",${REPLY},"note":"n","sizes":{"a":1}}]`],
  [
    '[{"type":"reply","id":"1","updatedAt":2,"note":null,"more":{}}]',
    '[{"type":"reply","id":"1","updatedAt":2,"side":"left","labels":[],"sizes":{}}]',
  ],
  ['{}', ': a list'],
  ['[{"type":"line"}]', '0.type: one of rule, heading, reply, group'],
  ['[{"type":"heading"}]', '0.level: something'],
  ['[{"type":"heading","level":256}]', '0.level: a whole number from 0 to 255'],
  ['[{"type":"heading","level":null}]', '0.level: something'],
  ['[1', ': JSON'],
];

test('types are read from JSON and written back', () => {
  for (const [text, answer = text] of ANSWERS)
    assert.equal(fast.again(text), answer, text);
});

const page = (content) => ({ type: 'doc', content, last: null });
test('a list in an object gets other items', () => {
  const others = (items, ...change) =>
    JSON.parse(fast.withOthers(JSON.stringify(page(items)), ...change));
  assert.deepEqual(
    others([1, 2, 3], [], 1, 2, '[4,[5]]'),
    page([1, 4, [5], 3])
  );
  assert.deepEqual(others([1, 2], [], 0, 2, '[]'), page([]));
  assert.deepEqual(others([], [], 0, 0, '[null]'), page([null]));
  // The same in an object that is inside of others.
  const within = (inside) => [0, page([page([1]), page(inside)]), 2];
  assert.deepEqual(
    others(within([1, 2, 3]), [1, 1], 1, 3, '["a"]'),
    page(within([1, 'a']))
  );
});

test('lists and objects are filled one in another', () => {
  const nested = (count) => ({
    type: count,
    content: Array.from({ length: count }, (_, i) => nested(i)),
    last: null,
  });
  assert.equal(fast.nested(4), JSON.stringify(nested(4)));
});

test('any value can be looked into', () => {
  const { parts } = fast;
  assert.deepEqual(parts('{"a":null,"b":1}'), [
    '{"a":null,"b":1}',
    'true false 0 2',
  ]);
  assert.deepEqual(parts('[null,2]'), ['[null,2]', 'false false 2 0']);
  assert.deepEqual(parts('null'), ['null', 'false false 0 0']);
  assert.deepEqual(parts('"toString"'), ['"toString"', 'false false 0 0']);
});

test('a value can be looked into without a copy', () => {
  const { looked } = fast;
  assert.deepEqual(looked('{"a":[1],"b":1}'), [
    '{"a":[1],"b":1}',
    'true true 0 true',
    '[1]',
  ]);
  assert.deepEqual(looked('{"a":null}'), ['{"a":null}', 'true false 0 true']);
  assert.deepEqual(looked('[null,{"a":2}]'), [
    '[null,{"a":2}]',
    'false false 2 false',
    ...['null', '{"a":2}'],
  ]);
  assert.deepEqual(looked('"toString"'), ['"toString"', 'false false 0 false']);
});
