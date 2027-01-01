// The fast build asks the browser, and the checked one runs the code that a native app has.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { build } from '../../../tools/bloodjs/test/build.mjs';

const { fast } = await build(
  `
pub fn all(text: str, kind: segments.Kind) -> Vec<segments.Segment> { segments.all(text, kind) }
pub fn at(text: str, i: u64, kind: segments.Kind) -> Option<segments.Segment> { segments.at(text, i, kind) }
`,
  ['chars', 'segments']
);

test('segments of a text', () => {
  assert.deepEqual(fast.all('It is. Yes', 'Sentence'), [
    { from: 0, to: 7, isWord: false },
    { from: 7, to: 10, isWord: false },
  ]);
  assert.deepEqual(fast.at('one two', 5, 'Word'), {
    from: 4,
    to: 7,
    isWord: true,
  });
  assert.equal(fast.at('one', 3, 'Character'), undefined);
});
