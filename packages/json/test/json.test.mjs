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
