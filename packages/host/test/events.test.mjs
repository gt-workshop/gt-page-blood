// The events of a stream, compared with how the original reads them, for random streams cut at random places.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { build } from '../../../tools/bloodjs/test/build.mjs';
import { seedOr } from '../../../tools/bloodjs/test/seeds.mts';

const { checked, fast } = await build(
  `
/// The data of each event, and of the one that the stream ends in.
pub fn read(parts: Vec<str>) -> (Vec<str>, Option<str>) {
    let events = host.Events.new()
    let out: Vec<str> = []
    for part in parts { for data in events.take(part) { out.push(data.clone()) } }
    (out, events.finish())
}`,
  ['host']
);

/** What chatgpt-edit.server.ts and pangramMcp.ts do with the whole stream. */
function original(stream) {
  const events = stream.split(/\r?\n\r?\n/).map((event) =>
    event
      .split(/\r?\n/)
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).trimStart())
      .join('\n')
  );
  const last = events.pop();
  return [events.filter(Boolean), last || undefined];
}

test('events are read as in the original', () => {
  const seed = seedOr(1);
  let state = seed;
  const below = (n) => {
    state = (state * 48271) % 2147483647;
    return state % n;
  };
  const pieces = [
    'data:',
    'data: ',
    'event: a',
    '\n',
    '\n',
    '\r\n',
    '\n\n',
    '\r\n\r\n',
    '{"é":1}',
    'x',
    ':',
    ' ',
    '\r',
    '😀',
  ];
  for (let round = 0; round < 3000; round += 1) {
    const stream = Array.from(
      { length: below(30) },
      () => pieces[below(pieces.length)]
    ).join('');
    const characters = [...stream];
    const parts = [];
    while (characters.length)
      parts.push(characters.splice(0, 1 + below(6)).join(''));
    for (const { read } of [checked, fast])
      assert.deepEqual(
        read(parts),
        original(stream),
        `seed ${seed}, ${JSON.stringify(stream)}`
      );
  }
});
