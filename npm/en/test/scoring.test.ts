import assert from 'node:assert/strict';
import test from 'node:test';
import { en } from '@gt-grader/en';
import { normalizeWord, segment } from '@gt-grader/en/segmenter';

test('the English configuration and segmenter agree on matching forms and original offsets', () => {
  assert.deepEqual(en.segmenter.incremental, segment.incremental);
  const text = '🙂 Go.\r\nNoe\u0308l’s CO‑OP re\u00adopens.';
  const [, { words }] = segment(text);
  assert.deepEqual(en.segmenter(text)[1].words, words);
  assert.deepEqual(
    words.map((word) => word.form),
    ["noël's", 'co-op', 'reopens']
  );
  for (const { start, end, form } of words) {
    assert.equal(normalizeWord(text.slice(start, end)), form);
    assert.equal(en.normalizeWord(text.slice(start, end)), form);
  }
});

test('sentence grades use offsets into the supplied text and keep their calibration', () => {
  const prefix = 'Go. ';
  const text = 'The photon was detected because the sensor worked.';
  const [sentence] = segment(text);
  const grade = en.scoring.sentence(sentence, text);
  assert.equal(grade.toFixed(6), '10.026427');
  assert.equal(
    en.scoring.sentence(segment(prefix + text)[1], prefix + text),
    grade
  );
  const { words } = sentence;
  assert.equal(en.scoring.sentence({ words }, text), grade);
  // The types give these numbers too, so they have to match.
  const thresholds: { hard: 10; veryHard: 14; minWords: 12 } = en.difficulty;
  assert.deepEqual(thresholds, { hard: 10, veryHard: 14, minWords: 12 });
});
