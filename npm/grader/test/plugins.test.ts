import assert from 'node:assert/strict';
import test from 'node:test';
import { Grader, grade } from 'gt-grader';
import {
  Grader as CoreGrader,
  type GraderOptions,
  type PluginContext,
  type Rule,
  type SyncPlugin,
} from '@gt-grader/core';
import {
  adverb,
  definePlugin,
  defaultPlugins,
  passive,
  sentenceDifficulty,
} from 'gt-grader/plugins';
import { loadDev } from '../benchmark/corpus.ts';
import { native } from './native.ts';

test('the default plugins reproduce the bundled checks on the public corpus', () => {
  const explicit = new Grader({ plugins: defaultPlugins });
  for (const row of loadDev().rows) {
    for (const text of [row.text, row.equivalent, row.harder]) {
      if (text !== undefined)
        assert.deepEqual(explicit.grade(text), grade(text), row.id);
    }
  }
});

test('a single custom hook still receives immutable spans', () => {
  function checkSentence(sentence: Parameters<Rule>[1]) {
    assert.ok(Object.isFrozen(sentence));
    assert.ok(Object.isFrozen(sentence.words));
    assert.ok(Object.isFrozen(sentence.words[0]));
  }
  function checkAnalysis(
    context: Pick<PluginContext<'document'>, 'counts' | 'sentences'>
  ) {
    assert.ok(Object.isFrozen(context));
    assert.ok(Object.isFrozen(context.counts));
    assert.ok(Object.isFrozen(context.sentences));
    checkSentence(context.sentences[0]);
  }
  const text = 'It was reviewed.';
  const plugin = definePlugin<{ opening: null }>()({
    name: 'probe',
    mode: 'sync',
    scope: 'document',
    run(context) {
      checkAnalysis(context);
      return [{ type: 'opening', range: { start: 0, end: 2 } }];
    },
  });
  const grader = new Grader({ plugins: [plugin] });
  assert.equal(grader.grade(text).issues[0].type, 'probe.opening');
  const sentence = new Grader({
    scoring: {
      sentence(span) {
        checkSentence(span);
        return 4;
      },
    },
  });
  assert.equal(sentence.grade(text).score, 4);
  const document = new Grader({
    scoring: {
      document(context) {
        checkAnalysis(context);
        assert.ok(Object.isFrozen(context.issues[0]));
        assert.ok(Object.isFrozen(context.issues[0].range));
        return 7;
      },
    },
  });
  const result = document.grade(text);
  assert.equal(result.score, 7);
  assert.ok(!Object.isFrozen(result.counts));
  assert.ok(!Object.isFrozen(result.issues[0]));
});

test('plugins and document scoring share one analysis in core and the bundled grader', () => {
  const text = '🙂 Go.\nRun now!';
  const calls: string[] = [];
  const marks = definePlugin<{ symbol: null; ending: null }>()({
    name: 'marks',
    mode: 'sync',
    scope: 'document',
    *run(context) {
      calls.push('plugin');
      assert.ok(Object.isFrozen(context));
      assert.ok(Object.isFrozen(context.counts));
      assert.deepEqual(context.counts, { words: 3, letters: 8, sentences: 2 });
      assert.equal('score' in context, false);
      assert.equal(context.text, text);
      assert.equal(context.locale, 'en-US');
      const { sentences } = context;
      assert.ok(Object.isFrozen(sentences));
      assert.ok(Object.isFrozen(sentences[0].words[0]));
      assert.deepEqual(sentences[0].words[0], { start: 3, end: 5, form: 'go' });
      assert.deepEqual(
        sentences.map((s) => s.score),
        [2.5, 5]
      );
      yield { type: 'ending', range: { start: 14, end: 15 } };
      yield { type: 'symbol', range: { start: 0, end: 2 } };
    },
  });
  const issues = [
    { type: 'difficulty.hard', range: { start: 0, end: 6 } },
    { type: 'marks.symbol', range: { start: 0, end: 2 } },
    { type: 'difficulty.veryHard', range: { start: 7, end: 15 } },
    { type: 'marks.ending', range: { start: 14, end: 15 } },
  ];
  const options = {
    locale: 'EN-us',
    segmenter() {
      calls.push('segment');
      return [
        { start: 0, end: 6, words: [{ start: 3, end: 5 }] },
        {
          start: 7,
          end: 15,
          words: [
            { start: 7, end: 10 },
            { start: 11, end: 14 },
          ],
        },
      ];
    },
    plugins: [marks, sentenceDifficulty({ hard: 3, veryHard: 5, minWords: 1 })],
    scoring: {
      sentence({ words }) {
        calls.push('sentence');
        return words.length * 2.5;
      },
      document(context) {
        calls.push('document');
        assert.ok(Object.isFrozen(context.issues));
        assert.deepEqual(context.issues, issues);
        return context.sentences[0].score + context.issues.length;
      },
    },
  } satisfies GraderOptions;
  const graders = [new Grader(options), new CoreGrader(options)];
  options.plugins.length = 0;
  for (const grader of graders) {
    calls.length = 0;
    assert.deepEqual(grader.grade(text), {
      score: 7,
      counts: { words: 3, letters: 8, sentences: 2 },
      issues,
    });
    assert.deepEqual(calls, [
      'segment',
      'sentence',
      'sentence',
      'plugin',
      'document',
    ]);
  }
});

test('explicit plugins replace defaults and document scoring can use either list', () => {
  const text = 'The report was quickly reviewed.';
  const original = grade(text);
  assert.deepEqual(new Grader({ plugins: [] }).grade(text), {
    ...original,
    issues: [],
  });
  const scoring = {
    document: ({ counts, issues }) => counts.sentences + issues.length,
  } satisfies GraderOptions['scoring'];
  assert.equal(
    new Grader({ plugins: [passive(), adverb()], scoring }).grade(text).score,
    3
  );
  assert.equal(new Grader({ scoring }).grade(text).score, 2);
  assert.deepEqual(new Grader({ plugins: [passive()], scoring }).grade(text), {
    ...original,
    score: 2,
    issues: [{ type: 'english.passive', range: { start: 11, end: 31 } }],
  });

  const custom = definePlugin<{ custom: null }>()({
    name: 'opening',
    mode: 'sync',
    scope: 'document',
    run: () => [{ type: 'custom', range: { start: 0, end: 3 } }],
  });
  const grader = new Grader({ plugins: [passive(), adverb(), custom] });
  const types: ('english.passive' | 'english.adverb' | 'opening.custom')[] =
    grader.grade(text).issues.map(({ type }) => type);
  assert.deepEqual(types, [
    'opening.custom',
    'english.passive',
    'english.adverb',
  ]);
});

test('wordless input still runs plugins but skips scoring', () => {
  const grader = new Grader({
    plugins: [
      {
        name: 'tone',
        mode: 'sync',
        scope: 'document',
        *run({ text }) {
          for (const { index } of text.matchAll(/!/g))
            yield {
              type: 'exclamation',
              range: { start: index, end: index + 1 },
            };
        },
      },
    ],
    scoring: {
      sentence: () => assert.fail('unexpected sentence'),
      document: () => assert.fail('unexpected document score'),
    },
  });
  assert.deepEqual(grader.grade('!'), {
    score: 0,
    counts: { letters: 0, words: 0, sentences: 0 },
    issues: [{ type: 'tone.exclamation', range: { start: 0, end: 1 } }],
  });
});

test('grader scoring overrides language scoring independently', () => {
  const languages = [
    {
      locale: 'en-US',
      segmenter: native,
      scoring: { sentence: () => 4.75, document: () => 8 },
    },
  ];
  const grader = new CoreGrader({
    languages,
    scoring: {
      document({ sentences }) {
        return sentences[0].score;
      },
    },
  });
  assert.equal(grader.grade('Look.').score, 5);
  const sentence = ({ words }: { words: readonly unknown[] }) =>
    words.length * 2;
  // The default average weights the two scores by word count before rounding.
  const text = 'Look. Now go home.';
  assert.equal(new Grader({ scoring: { sentence } }).grade(text).score, 5);
  const core = new CoreGrader({ languages, scoring: { sentence } });
  assert.equal(core.grade(text).score, 8);
});

test('invalid plugins, ranges and scores fail before reaching later stages', () => {
  assert.throws(
    () =>
      new Grader({
        plugins: [
          { name: ' ', mode: 'sync', scope: 'document', run: () => [] },
        ],
      }),
    TypeError
  );
  assert.throws(
    () => sentenceDifficulty({ hard: 10, veryHard: 9 }),
    RangeError
  );
  assert.throws(() => sentenceDifficulty({ minWords: 1.5 }), RangeError);
  const wrongMode: SyncPlugin = {
    name: 'async',
    mode: 'sync',
    scope: 'document',
    // @ts-expect-error JavaScript callers may return a promise from a sync plugin.
    run: async () => [],
  };
  const grader = new Grader({ plugins: [wrongMode] });
  assert.throws(() => grader.grade('Try.'), /synchronous iterable/);
  const invalid = new Grader({
    plugins: [
      {
        name: 'split',
        mode: 'sync',
        scope: 'document',
        run: () => [{ type: 'split', range: { start: 0, end: 1 } }],
      },
    ],
    scoring: { document: () => assert.fail('invalid issue reached scorer') },
  });
  assert.throws(() => invalid.grade('🙂 Go.'), RangeError);
  for (const scoring of [{ sentence: () => NaN }, { document: () => 19 }]) {
    assert.throws(() => new Grader({ scoring }).grade('A.'), RangeError);
  }
});
