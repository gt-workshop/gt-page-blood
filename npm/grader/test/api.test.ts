import assert from 'node:assert/strict';
import test from 'node:test';
import { Grader, grade } from 'gt-grader';
import { defaultPlugins, sentenceDifficulty } from 'gt-grader/plugins';
import { withDifficulty } from './difficulty.ts';
import { findings } from './findings.ts';

test('explicit defaults match the one-argument API and invalid locales fail', () => {
  const text = 'It was quickly reviewed.';
  assert.deepEqual(
    new Grader({ locale: 'en-US', plugins: defaultPlugins }).grade(text),
    grade(text)
  );
  for (const locale of ['en_US', '']) {
    assert.throws(() => new Grader({ locale }), RangeError);
  }
});

test('difficulty validates thresholds and minimum length even when one option is supplied', () => {
  for (const options of [
    { hard: 0 },
    { hard: 14 },
    { veryHard: 10 },
    { veryHard: 19 },
    { hard: 8.5 },
    { veryHard: 13.5 },
    { veryHard: NaN },
    { hard: 8, veryHard: 8 },
    { hard: 9, veryHard: 8 },
    { minWords: 0 },
    { minWords: 1.5 },
  ]) {
    assert.throws(() => sentenceDifficulty(options), RangeError);
  }
  // @ts-expect-error JavaScript callers can supply invalid grade types.
  assert.throws(() => sentenceDifficulty({ hard: '8' }), RangeError);
});

test('punctuation and emoji alone do not add words, sentences or grade', () => {
  for (const text of ['', '— --- \t…\n', '🛠️\r\n👩‍🚀 1️⃣']) {
    assert.deepEqual(grade(text), {
      score: 0,
      counts: { words: 0, letters: 0, sentences: 0 },
      issues: [],
    });
  }
});

test('keeps clauses before ellipses and runs of punctuation', () => {
  const text = 'Please wait... Really?! Come in!!!';
  assert.deepEqual(grade(text).counts, { words: 5, letters: 22, sentences: 3 });
  assert.equal(grade('Please wait… just a moment.').counts.sentences, 1);
  assert.equal(grade('One.\r\nTwo\u2028Three\u2029Four').counts.sentences, 4);
});

test('names, references, decimals and dialogue stay together', () => {
  const text = 'Mr. D. R. Lee paid $3.50. “That’s it?” she asked.';
  assert.equal(grade(text).counts.sentences, 2);
  assert.equal(
    grade('See Fig. 4.2 on p. 8. We left at 6 p.m. It was dark.').counts
      .sentences,
    3
  );
  const web =
    'Email me at sam.test+work@example.org. See https://example.org/q?a=2.3&b=5.';
  assert.equal(grade(web).counts.words, 6);
  assert.equal(grade(web).counts.sentences, 2);
});

test('Unicode contractions and compounds keep their original offsets', () => {
  const text = '👩‍🚀 Zoe\u0308’s résumé was quickly reviewed.';
  assert.equal(grade(text).counts.letters, 28);
  assert.equal(grade(text).counts.words, 5);
  assert.deepEqual(findings(text, 'english.passive'), ['was quickly reviewed']);
  assert.deepEqual(findings(text, 'english.adverb'), ['quickly']);
  assert.equal(
    grade('She won’t object to re-entering the co‑op.').counts.words,
    7
  );
});

test('passives span auxiliary chains, exclude linking adjectives and active verbs', () => {
  const text =
    'The parcel will be sent. The forms should have been signed. Ted was red. Her name was Mildred. Dad has taken the dog.';
  assert.deepEqual(findings(text, 'english.passive'), [
    'will be sent',
    'should have been signed',
  ]);
  assert.deepEqual(
    findings(
      'The family was friendly. Only one child gave a reply.',
      'english.adverb'
    ),
    []
  );
  assert.deepEqual(
    findings('She was. Signed by a friend.', 'english.passive'),
    []
  );
});

test('a short label contributes to the grade without a sentence warning', () => {
  const text = 'Category: Internationalization';
  assert.deepEqual(grade(text), {
    score: 10,
    counts: { words: 2, letters: 28, sentences: 1 },
    issues: [],
  });
});

test('difficulty highlights start at 12 words per sentence and leave other checks intact', () => {
  const short =
    'The committee unanimously recommended postponing the implementation of the development plan.';
  const long = short.replace('development', 'regional development');
  const text = short + '\n' + long;
  for (const [thresholds, type] of [
    [{ hard: 12, veryHard: 13 }, 'difficulty.hard'],
    [{ hard: 6, veryHard: 12 }, 'difficulty.veryHard'],
  ] as const) {
    const plugins = withDifficulty(thresholds);
    const result = new Grader({ plugins }).grade(text);
    assert.deepEqual(
      result.issues.map((issue) => [
        issue.type,
        text.slice(issue.range.start, issue.range.end),
      ]),
      [
        ['english.adverb', 'unanimously'],
        [type, long],
        ['english.adverb', 'unanimously'],
      ]
    );
  }
});

test('sentence thresholds affect only difficulty issues and keep terminal punctuation', () => {
  const text =
    'The agency responsible for the regional project will evaluate every application before its next scheduled meeting.';
  const result = grade(text);
  assert.deepEqual(findings(text, 'difficulty.hard'), [text]);
  const grader = new Grader({ plugins: withDifficulty({ hard: 13 }) });
  assert.deepEqual(grader.grade(text), {
    ...result,
    issues: result.issues.filter((issue) => issue.type !== 'difficulty.hard'),
  });
  assert.equal(grade(text + '\n' + text).score, result.score);
});

test('long input retains findings beyond the first two thousand characters', () => {
  const text = 'The map and the key '.repeat(150) + 'were found by Sam.';
  const result = grade(text);
  assert.equal(result.score, 18);
  assert.deepEqual(findings(text, 'english.passive'), ['were found']);
  assert.deepEqual(findings(text, 'difficulty.veryHard'), [text]);
});

test('sentence length and vocabulary can each increase difficulty', () => {
  const short = 'We pack the bags. We lock the door. We walk to the bus.';
  const joined = 'We pack the bags, lock the door, and walk to the bus.';
  assert.ok(grade(short).score < grade(joined).score);
  assert.ok(
    grade('We changed the plan.').score <
      grade('We modified the arrangement.').score
  );
});

test('modifiers are interpreted in their surrounding phrase', () => {
  const text = 'That very day we saw a very small owl.';
  const degree = grade(text).issues.filter(
    (issue) => issue.type === 'english.intensifier'
  );
  assert.deepEqual(degree, [
    {
      type: 'english.intensifier',
      range: {
        start: text.lastIndexOf('very'),
        end: text.lastIndexOf('very') + 4,
      },
    },
  ]);
  assert.deepEqual(
    findings(
      'The plan was carefully and thoroughly reviewed by staff.',
      'english.passive'
    ),
    ['was carefully and thoroughly reviewed']
  );
  assert.deepEqual(
    findings(
      'The constructor was red. The constructor was new.',
      'english.passive'
    ),
    []
  );
});
