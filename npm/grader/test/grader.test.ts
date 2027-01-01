import assert from 'node:assert/strict';
import test from 'node:test';
import { Grader, grade } from 'gt-grader';
import { enUS, issueLabels } from '@gt-grader/en-us';
import { Grader as CoreGrader, type SyncPlugin } from '@gt-grader/core';
import {
  adverb,
  defaultPlugins,
  definePlugin,
  sentenceDifficulty,
} from 'gt-grader/plugins';
import { native } from './native.ts';

test('each plugin runs alone or can be omitted without changing other findings', () => {
  const text = [
    'Basically, we probably made a decision. She walked slowly.',
    'It was very carefully reviewed. It is not uncommon to utilize one.',
    'The administration proposed a comprehensive decentralization strategy for interdisciplinary communication in schools.',
    'The university administration is considering the implementation of a comprehensive decentralization strategy for interdisciplinary communication and international collaboration.',
  ].join(' ');
  const builtIns = [...defaultPlugins, adverb()];
  const all = new Grader({ plugins: builtIns }).grade(text);
  // Every other check runs by default.
  assert.deepEqual(grade(text), {
    ...all,
    issues: all.issues.filter(({ type }) => type !== 'english.adverb'),
  });
  assert.deepEqual(new Grader().grade(text), grade(text));
  const types = new Set(all.issues.map(({ type }) => type));
  assert.equal(types.size, 11);
  assert.deepEqual(new Set(Object.keys(issueLabels)), types);
  for (const plugin of builtIns) {
    const matches =
      plugin.name === 'difficulty'
        ? ['difficulty.hard', 'difficulty.veryHard']
        : [`english.${plugin.name}`];
    assert.deepEqual(new Grader({ plugins: [plugin] }).grade(text), {
      ...all,
      issues: all.issues.filter(({ type }) => matches.includes(type)),
    });
    const plugins = builtIns.filter((other) => other !== plugin);
    assert.deepEqual(new Grader({ plugins }).grade(text), {
      ...all,
      issues: all.issues.filter(({ type }) => !matches.includes(type)),
    });
  }
  assert.deepEqual(new Grader({ plugins: [] }).grade(text), {
    ...all,
    issues: [],
  });
});

test('plugins see the original document once and merge findings in offset order', () => {
  const text = '🙂 Cafe\u0301. Quickly, we left.';
  const base = grade(text);
  let calls = 0;
  const scan = definePlugin<{ opening: null; symbol: null }>()({
    name: 'scan',
    mode: 'sync',
    scope: 'document',
    *run(context) {
      calls++;
      assert.equal(context.text, text);
      assert.equal(context.locale, 'en-US');
      assert.deepEqual(context.counts, base.counts);
      yield {
        type: 'opening',
        range: { start: text.indexOf('Quickly'), end: text.length },
      };
      yield { type: 'symbol', range: { start: 0, end: 2 } };
    },
  });
  const brand = Object.freeze({
    type: 'brand',
    range: { start: 3, end: 8 },
    text: 'Cafe\u0301',
  });
  const plugins = [
    ...defaultPlugins,
    adverb(),
    scan,
    definePlugin<{ brand: null }>()({
      name: 'glossary',
      mode: 'sync',
      scope: 'document',
      run: () => [brand],
    }),
  ];
  const expected = {
    ...base,
    issues: [
      { type: 'scan.symbol', range: { start: 0, end: 2 } },
      { type: 'glossary.brand', range: { start: 3, end: 8 } },
      { type: 'scan.opening', range: { start: 10, end: text.length } },
      { type: 'english.adverb', range: { start: 10, end: 17 } },
    ],
  };
  assert.deepEqual(new Grader({ plugins }).grade(text), expected);
  assert.deepEqual(
    new CoreGrader({ languages: [enUS], plugins }).grade(text),
    expected
  );
  assert.equal(calls, 2);
});

test('reusable graders keep independent plugin and threshold settings', () => {
  let calls = 0;
  const thresholds = { hard: 13, veryHard: 18, minWords: 1 };
  const plugins = [
    sentenceDifficulty(thresholds),
    definePlugin<{ surprise: null }>()({
      name: 'tone',
      mode: 'sync',
      scope: 'document',
      *run({ text, locale, range }) {
        calls++;
        assert.equal(locale, 'es-MX');
        if (text === '?!') yield { type: 'surprise', range };
      },
    }),
  ];
  const grader = new Grader({
    plugins,
    locale: 'es-mx',
    segmenter: native,
    scoring: { sentence: () => 10 },
  });
  thresholds.hard = 5;
  thresholds.veryHard = 8;
  plugins.length = 0;
  const first = grader.grade('?!');
  assert.deepEqual(first.issues, [
    { type: 'tone.surprise', range: { start: 0, end: 2 } },
  ]);
  assert.deepEqual(grader.grade('Hola.').issues, []);
  assert.deepEqual(grader.grade('?!'), first);
  assert.equal(calls, 3);
  assert.deepEqual(new Grader().grade('?!').issues, []);
});

test('malformed issues and split surrogate pairs are rejected', () => {
  for (const [start, end] of [
    [-1, 2],
    [0, 4],
    [2, 2],
    [3, 2],
    [0, 2.5],
    [1, 3],
    [0, 1],
  ]) {
    const grader = new Grader({
      plugins: [
        {
          name: 'x',
          mode: 'sync',
          scope: 'document',
          run: () => [{ type: 'x', range: { start, end } }],
        },
      ],
    });
    assert.throws(() => grader.grade('🙂!'), RangeError);
  }
  for (const issue of [
    { range: { start: 0, end: 1 } },
    { type: 7, range: { start: 0, end: 1 } },
    { type: ' ', range: { start: 0, end: 1 } },
  ]) {
    const plugin: SyncPlugin<{ probe: null }, 'document', 'invalid'> = {
      name: 'invalid',
      mode: 'sync',
      scope: 'document',
      // @ts-expect-error A JavaScript plugin may omit or mistype its issue code.
      run: () => [issue],
    };
    assert.throws(
      () => new Grader({ plugins: [plugin] }).grade('A'),
      TypeError
    );
  }
});

test('plugin errors reach the caller and leave the next call unaffected', () => {
  const failure = new Error('plugin failed');
  const grader = new Grader({
    plugins: [
      ...defaultPlugins,
      {
        name: 'probe',
        mode: 'sync',
        scope: 'document',
        run({ text }) {
          if (text === 'Fail.') throw failure;
          return [];
        },
      },
    ],
  });
  assert.throws(
    () => grader.grade('Fail.'),
    (error) => error === failure
  );
  assert.deepEqual(
    grader.grade('We arrived early.'),
    grade('We arrived early.')
  );
});

test('core and the bundled grader preserve the issue types and registration order of tied plugins', () => {
  const first = definePlugin<{ hit: null }>()({
    name: 'first',
    mode: 'sync',
    scope: 'document',
    run(context) {
      assert.equal(context.locale, 'de-DE');
      assert.ok(Object.isFrozen(context));
      return [{ type: 'hit', range: context.range }];
    },
  });
  const second = definePlugin<{ hit: null }>()({
    name: 'second',
    mode: 'sync',
    scope: 'document',
    run: ({ range }) => [{ type: 'hit', range }],
  });
  const options = {
    locale: 'de-de',
    segmenter: native,
    plugins: [first, second],
    scoring: { sentence: () => 7 },
  };
  const text = 'Etwas '.repeat(90).trim();
  const result = new Grader(options).grade(text);
  assert.deepEqual(result, new CoreGrader(options).grade(text));
  const names: ('first.hit' | 'second.hit')[] = result.issues.map(
    ({ type }) => type
  );
  assert.deepEqual(names, ['first.hit', 'second.hit']);
  assert.equal(result.score, 7);
});

test('an omitted phrase or degree check cannot expose a new adverb', () => {
  const text = 'Generally speaking, we probably work extremely slowly.';
  const grader = new Grader({ plugins: [adverb()] });
  const { issues } = grader.grade(text);
  assert.deepEqual(
    issues.map(({ range: { start, end } }) => text.slice(start, end)),
    ['slowly']
  );
});
