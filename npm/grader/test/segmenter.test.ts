import assert from 'node:assert/strict';
import test from 'node:test';
import { segment } from '@gt-grader/en/segmenter';
import { Grader, grade } from 'gt-grader';
import type {
  PluginContext,
  Segmenter,
  SentenceSpan,
  WordSpan,
} from '@gt-grader/core';
import { sentenceDifficulty } from 'gt-grader/plugins';
import { loadDev } from '../benchmark/corpus.ts';

test('a difficulty highlight covers the whole instruction across file names', () => {
  const prefix = '🔧 Setup.\r\n  ';
  const body =
    'Before deploying the application, configure the translation settings in gt.config.json and save the environment variables in .env.local for every development environment.';
  const text = prefix + body + ' Done.';
  const result = grade(text);
  assert.equal(result.counts.sentences, 3);
  assert.deepEqual(
    result.issues
      .filter(({ type }) => type.startsWith('difficulty.'))
      .map(({ range }) => text.slice(range.start, range.end)),
    [body]
  );
});

test('bundled English spans match the validated segmenter on the public corpus', () => {
  const reference = new Grader({ segmenter: segment });
  for (const row of loadDev().rows) {
    for (const text of [row.text, row.equivalent, row.harder]) {
      if (text === undefined) continue;
      const expected = reference.grade(text);
      assert.deepEqual(grade(text), expected, row.id);
    }
  }
});

const scoring = { sentence: () => 10 };

test('intl uses native sentence and word boundaries without changing the grading language', () => {
  const text = 'Dr. Lee’s co-op was quickly reviewed.';
  const sentences = new Intl.Segmenter('en-US', { granularity: 'sentence' });
  const words = new Intl.Segmenter('en-US', { granularity: 'word' });
  const grader = new Grader({ segmenter: 'intl' });
  const result = grader.grade(text);
  assert.equal(result.counts.sentences, [...sentences.segment(text)].length);
  assert.equal(
    result.counts.words,
    [...words.segment(text)].filter((w) => w.isWordLike).length
  );
  assert.notEqual(result.counts.words, grade(text).counts.words);
  assert.deepEqual(result.issues, grade(text).issues);
  assert.deepEqual(
    grader.grade('It’s been written.'),
    grade('It’s been written.')
  );
  assert.deepEqual(grader.grade('1️⃣\r\nGo\u2028Now'), grade('Go\nNow'));
  assert.deepEqual(grader.grade(text), result);
  assert.deepEqual(
    new Grader({ locale: 'fr', segmenter: 'intl', scoring }).grade(text),
    new Grader({ locale: 'fr', scoring }).grade(text)
  );
});

test('a custom segmenter controls scoring, difficulty ranges and plugin counts', () => {
  const prefix = '🙂 Cafe\u0301.\r\n  ';
  const body = 'Go. '.repeat(50).trimEnd();
  const text = prefix + body + '  ';
  let calls = 0;
  const segmenter: Segmenter = function* (input, locale) {
    calls++;
    assert.equal(input, text);
    assert.equal(locale, 'en-GB');
    const start = prefix.length;
    function* words(): Iterable<WordSpan> {
      for (const match of input.matchAll(/Go/g)) {
        yield { start: match.index, end: match.index + 2 };
      }
    }
    yield { start, end: start + body.length, words: words() };
  };
  const grader = new Grader({
    locale: 'en-gb',
    segmenter,
    scoring,
    plugins: [
      sentenceDifficulty(),
      {
        name: 'probe',
        mode: 'sync',
        scope: 'document',
        run(context: PluginContext<'document'>) {
          assert.equal(context.sentences.length, 1);
          assert.deepEqual(context.counts, {
            letters: 104,
            words: 50,
            sentences: 1,
          });
          return [{ type: 'prefix', range: { start: 0, end: prefix.length } }];
        },
      },
    ],
  });
  const result = grader.grade(text);
  assert.equal(calls, 1);
  assert.equal(result.score, 10);
  assert.deepEqual(result.issues, [
    { type: 'probe.prefix', range: { start: 0, end: prefix.length } },
    {
      type: 'difficulty.hard',
      range: { start: prefix.length, end: prefix.length + body.length },
    },
  ]);
});

test('word forms can be omitted or supplied without changing original UTF-16 highlights', () => {
  for (const head of ['IT’S', 'It’\u2060s', 'X', '𐐀s']) {
    const text = head + ' QUICKLY reviewed.';
    const words = Object.freeze([
      Object.freeze({
        start: 0,
        end: head.length,
        form: head.includes('’') ? undefined : "it's",
      }),
      { start: head.length + 1, end: head.length + 8 },
      { start: head.length + 9, end: text.length - 1 },
    ]);
    const sentence: SentenceSpan = Object.freeze({
      start: 0,
      end: text.length,
      words,
    });
    const result = new Grader({ segmenter: () => [sentence] }).grade(text);
    assert.deepEqual(result.issues, [
      {
        type: 'english.passive',
        range: { start: head.includes('’') ? 2 : 0, end: text.length - 1 },
      },
      {
        type: 'english.adverb',
        range: { start: head.length + 1, end: head.length + 8 },
      },
    ]);
  }
});

test('a custom segmenter runs for empty input, skips wordless spans and can replace non-English defaults', () => {
  const calls: string[] = [];
  const grader = new Grader({
    segmenter: (text) => {
      calls.push(text);
      if (!text) return [];
      return [{ start: 0, end: text.length, words: [] }];
    },
  });
  assert.deepEqual(grader.grade(''), grade(''));
  assert.deepEqual(grader.grade('abc'), {
    ...grade(''),
    counts: { letters: 3, words: 0, sentences: 0 },
  });
  assert.deepEqual(calls, ['', 'abc']);
  const result = new Grader({
    locale: 'es',
    scoring,
    segmenter: segment,
  }).grade('It was quickly re-written.');
  assert.equal(result.counts.words, 4);
  assert.deepEqual(result.issues, []);
});

test('invalid strategies, malformed results and unordered or split ranges throw', () => {
  const text = '🙂 ab';
  const word = { start: 3, end: 5 };
  const sentence = { start: 0, end: 5, words: [word] };
  assert.throws(() => new Grader({ segmenter: 'other' as 'intl' }), TypeError);
  for (const result of [
    null,
    '',
    Promise.resolve([]),
    [word],
    [{ ...sentence, words: null }],
    ...['', ' ', null, 1].map((form) => [
      { ...sentence, words: [{ ...word, form }] },
    ]),
  ]) {
    assert.throws(
      () => new Grader({ segmenter: (() => result) as Segmenter }).grade(text),
      TypeError
    );
  }
  for (const spans of [
    [sentence, sentence],
    [{ ...sentence, start: 1 }],
    [{ ...sentence, end: 6 }],
    [{ ...sentence, start: 4 }],
    [{ ...sentence, end: 4 }],
    [{ ...sentence, words: [word, word] }],
    ...[
      [-1, 2],
      [0, 1],
      [1, 2],
      [3, 3],
      [4, 3],
      [3.5, 5],
    ].map(([start, end]) => [{ ...sentence, words: [{ start, end }] }]),
  ]) {
    assert.throws(
      () => new Grader({ segmenter: () => spans }).grade(text),
      RangeError
    );
  }
  const failure = new Error('failed to segment');
  const grader = new Grader({
    segmenter: (text) => {
      if (!text) throw failure;
      return segment(text);
    },
  });
  assert.throws(
    () => grader.grade(''),
    (error) => error === failure
  );
  assert.deepEqual(grader.grade('Next.'), grade('Next.'));
});
