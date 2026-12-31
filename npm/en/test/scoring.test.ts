import assert from 'node:assert/strict';
import test from 'node:test';
import { en } from '@gt-grader/en';
import { normalizeWord, segment } from '@gt-grader/en/segmenter';
import { scoreAdjustments } from '../dist/scoring.js';
import { clauseLoad } from '../dist/syntax.js';
import { createSpecialistTerms } from '../dist/terminology.js';
import { vowelEffort } from '../dist/vowels.js';
import { segmentWords } from '../dist/words.js';

const specialistTerms = createSpecialistTerms();

test('the English configuration and segmenter agree on matching forms and original offsets', () => {
  assert.equal(en.segmenter, segment);
  assert.equal(en.normalizeWord, normalizeWord);
  const prefix = '🙂 Go.\r\n';
  const line = 'Noe\u0308l’s CO‑OP re\u00adopens.';
  const words = segmentWords(line, prefix.length);
  assert.deepEqual(words, segment(prefix + line)[1].words);
  assert.deepEqual(
    words.map((word) => word.form),
    ["noël's", 'co-op', 'reopens']
  );
  for (const { start, end, form } of words) {
    assert.equal(normalizeWord((prefix + line).slice(start, end)), form);
  }
});

test('vowel effort accepts normalized word forms, including accents and silent endings', () => {
  assert.equal(vowelEffort('résumé'), 0.52);
  assert.equal(vowelEffort('resume'), 0.52);
  assert.equal(vowelEffort('worked'), 0);
  assert.equal(vowelEffort('landed'), 0.52);
  const text = 'The résumé arrived.';
  const [sentence] = segment(text);
  const scoring = scoreAdjustments(
    text,
    sentence.words,
    specialistTerms(text, sentence.words)
  );
  assert.equal(scoring.wordCost(1, 0.36), 0.88);
});

test('syntax and terminology contribute independently to English scoring', () => {
  const text = 'They measured torque and velocity because the wheel turned.';
  const { words } = segment(text)[0];
  const terms = specialistTerms(text, words);
  assert.deepEqual(
    words.filter((_, i) => terms[i]).map((w) => w.form),
    ['torque', 'velocity']
  );
  assert.equal(clauseLoad(text, words), 1);
  const scoring = scoreAdjustments(text, words, terms);
  assert.equal(scoring.sentenceCost, 3);
  assert.equal(scoring.wordCost(2, 0.36), 2.5);
  assert.equal(scoring.wordCost(0, 0), 0);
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
  assert.deepEqual(en.difficulty, { hard: 10, veryHard: 14, minWords: 12 });
});
