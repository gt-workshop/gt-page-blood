import assert from 'node:assert/strict';
import {
  Grader,
  defineLanguage,
  definePlugin,
  defineSegmenter,
  passages,
  sentenceDifficulty,
} from '@gt-grader/core';

// A locale tag alone must never activate language-specific rules in core, nor
// its way of splitting text.
const text = 'The report was quickly reviewed.';
const scoring = { sentence: () => 1 };
assert.throws(() => new Grader(), /No sentence scoring is configured/);
assert.throws(() => new Grader({ locale: 'en-US' }), RangeError);
assert.throws(() => new Grader({ scoring }), /No segmenter is configured/);

// A consumer can opt into incremental segmentation without a language package.
const scanned: string[] = [];
const segmenter = defineSegmenter(function* (input) {
  scanned.push(input);
  for (const { index: start, 0: line } of input.matchAll(/[^\n]+/g)) {
    const end = start + line.length;
    yield { start, end, words: [{ start, end }] };
  }
});
const neutral = new Grader({ locale: 'en-US', scoring, segmenter }).grade(text);
assert.deepEqual(neutral.issues, []);
assert.deepEqual(new Grader({ scoring, segmenter }).grade(text), neutral);

const language = defineLanguage({
  locale: 'en-US',
  segmenter,
  scoring,
  rules: {
    probe: (_text, sentence) => [{ start: sentence.start, end: sentence.end }],
  },
});
const custom = new Grader({ languages: [language] });
assert.deepEqual(custom.grade(text).issues, [
  { type: 'language.probe', range: { start: 0, end: text.length } },
]);

const local = new Grader({
  languages: [
    { locale: 'und', segmenter, scoring, blockLocal: [scoring.sentence] },
  ],
  plugins: [sentenceDifficulty({ hard: 10, veryHard: 14, minWords: 12 })],
});
const session = local.createSession();
session.update('Uno\nDos\nTres');
scanned.length = 0;
const edited = session.apply({ from: 4, to: 7, insert: 'Dos!' });
assert.deepEqual(scanned, ['Dos!']);
assert.deepEqual(edited.result, local.grade('Uno\nDos!\nTres'));
session.dispose();

const reviewer = definePlugin<{ flag: { confidence: number } }>()({
  name: 'review',
  mode: 'async',
  scope: passages({ minWords: 1, targetWords: 2 }),
  async run({ range }) {
    return [{ type: 'flag', range, data: { confidence: 0.9 } }];
  },
});
export const remote = new Grader({
  plugins: [reviewer],
  segmenter,
  scoring: {
    ...scoring,
    document: ({ issues }) => (issues[0]?.data.confidence ?? 0) * 10,
  },
});
// @ts-expect-error A sync-only annotation must not erase the async plugin.
const invalid: Grader = remote;
assert.throws(() => invalid.grade(text), TypeError);
export const result = await remote.gradeAsync(text);
assert.equal(result.score, 9);
assert.equal(result.issues[0]?.type, 'review.flag');
