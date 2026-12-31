import assert from 'node:assert/strict';
import test from 'node:test';
import { en } from '@gt-grader/en';
import { enUS, issueLabels } from '@gt-grader/en-us';
import { subjectTerms } from '../../en/dist/vocabulary.js';
import { americanTerms } from '../src/terms.ts';

test('US English extends the shared configuration with its own tag', () => {
  assert.equal(en.locale, 'en');
  assert.equal(enUS.locale, 'en-US');
  assert.ok(Object.isFrozen(enUS));
  assert.deepEqual(Object.keys(enUS).sort(), Object.keys(en).sort());
  assert.deepEqual(enUS.difficulty, en.difficulty);
  const text = 'The photon was quickly detected. It moved.';
  const sentences = enUS.segmenter(text);
  assert.deepEqual(sentences, en.segmenter(text));
  for (const sentence of sentences)
    assert.equal(
      enUS.scoring.sentence(sentence, text),
      en.scoring.sentence(sentence, text)
    );
});

test('every built-in check has a US English label', () => {
  assert.deepEqual(
    Object.keys(issueLabels).sort(),
    [
      'difficulty.hard',
      'difficulty.veryHard',
      ...Object.keys(en.rules).map((name) => 'english.' + name),
    ].sort()
  );
});

test('American words count only in US English', () => {
  const text = 'We utilize the photon polarization.';
  const [sentence] = en.segmenter(text);
  assert.deepEqual(en.rules.complex(text, sentence), []);
  assert.deepEqual(enUS.rules.complex(text, sentence), [
    { type: 'english.complex', start: 3, end: 10 },
  ]);
  const shape = 'The trapezoid is blue.';
  const [other] = en.segmenter(shape);
  assert.ok(
    enUS.scoring.sentence(other, shape) > en.scoring.sentence(other, shape)
  );
});

test('the shared vocabulary does not repeat an American term', () => {
  const shared = new Set(
    subjectTerms().flatMap((s) => Object.values(s).flat())
  );
  for (const terms of Object.values(americanTerms))
    for (const word of Object.values(terms).flat())
      assert.ok(!shared.has(word), word);
});
