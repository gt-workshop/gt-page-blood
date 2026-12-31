import assert from 'node:assert/strict';
import test from 'node:test';
import { Grader, grade } from 'gt-grader';
import {
  Grader as CoreGrader,
  defineSegmenter,
  passages,
} from '@gt-grader/core';
import { enUS } from '@gt-grader/en-us';

// Count the text passed to the real splitter, including lookahead. A wrapper
// explicitly opts into the same boundary guarantees as the original.
function trackEnglish() {
  let scanned = 0;
  const segmenter = defineSegmenter((text) => {
    scanned += text.length;
    return enUS.segmenter(text);
  }, enUS.segmenter.incremental);
  return {
    language: { ...enUS, segmenter },
    reset() {
      scanned = 0;
    },
    assertLocal(text: string) {
      assert.ok(
        scanned > 0 && scanned < text.length / 10,
        `scanned ${scanned} of ${text.length} UTF-16 units`
      );
    },
  };
}

test('typing and merging sentences scan a small part of a long line', () => {
  const sentence = 'The crew met before the morning shift. ';
  const text = sentence.repeat(2000);
  const track = trackEnglish();
  const session = new CoreGrader({
    languages: [track.language],
  }).createSession();
  for (const index of [0, 999, 1999]) {
    for (const [before, insert] of [
      ['crew', 'team'],
      ['.', ''],
    ]) {
      session.update(text);
      const from = index * sentence.length + sentence.indexOf(before);
      const to = from + before.length;
      track.reset();
      const { result } = session.apply({ from, to, insert });
      track.assertLocal(text);
      if (before === '.' && index !== 1999)
        assert.equal(
          result.counts.sentences,
          1999,
          'the next sentence must join'
        );
      assert.deepEqual(
        result,
        grade(text.slice(0, from) + insert + text.slice(to))
      );
    }
  }
  session.dispose();
});

test('offsets stay exact when typing moves between distant edits and snapshots', () => {
  const line = 'We rode the train. '.repeat(180) + 'We quickly left.';
  const session = new Grader().createSession();
  let text = [line, line, line].join('\n');
  session.update(text);
  for (const from of [0, 1, line.length, 5, 2 * line.length, 1, line.length]) {
    const insert = from % 2 ? '🌴 We walked. ' : '\n';
    text = text.slice(0, from) + insert + text.slice(from);
    assert.deepEqual(
      session.apply({ from, to: from, insert }).result,
      grade(text)
    );
    text = text.slice(0, from) + 'Go. ' + text.slice(from + insert.length);
    assert.deepEqual(session.update(text).result, grade(text));
  }
  session.dispose();
});

test('a local edit scans a bounded number of passages, even within one long line', () => {
  const scope = passages({ minWords: 50, targetWords: 150 });
  const track = trackEnglish();
  const session = new CoreGrader({
    languages: [track.language],
    plugins: [
      {
        name: 'review',
        mode: 'sync',
        scope,
        run({ text, range }) {
          return [{ type: 'unit', range, data: { text } }];
        },
      },
    ],
  }).createSession();
  const sentence =
    'The team recorded sample data before the next morning meeting.';
  const paragraph = Array(10).fill(sentence).join(' ');
  for (const separator of ['\n', '\r\n', '\u2028', ' ']) {
    const text = Array(120).fill(paragraph).join(separator);
    const original = session.update(text).result;
    assert.ok(original.issues.length >= 75);
    for (const index of [
      0,
      Math.floor(original.issues.length / 2),
      original.issues.length - 1,
    ]) {
      const from = text.indexOf('team', original.issues[index].range.start);
      const edit = { from, to: from + 4, insert: 'crew' };
      track.reset();
      const { result } = session.apply(edit);
      track.assertLocal(text);
      const expected = text.slice(0, from) + 'crew' + text.slice(from + 4);
      assert.deepEqual(
        result.issues,
        original.issues.map(({ type, range }) => ({
          type,
          range,
          data: { text: expected.slice(range.start, range.end) },
        }))
      );
      assert.deepEqual(session.update(text).result, original);
    }
  }
  session.dispose();
});
