import assert from 'node:assert/strict';
import test from 'node:test';
import { loadDev } from '../benchmark/corpus.ts';
import { Grader as CoreGrader, defineLanguage } from '@gt-grader/core';
import { enUS } from '@gt-grader/en-us';
import { Grader, grade } from 'gt-grader';
import {
  defaultPlugins,
  definePlugin,
  passive,
  sentenceDifficulty,
} from 'gt-grader/plugins';
import { native } from './native.ts';

// Mark opaque ranges with backticks, as a Markdown reader would.
function read(source: string) {
  const opaque: { start: number; end: number }[] = [];
  let text = '';
  for (const [i, part] of source.split('`').entries()) {
    const start = text.length;
    text += part;
    if (i % 2) opaque.push({ start, end: text.length });
  }
  return { text, opaque };
}
function found(source: string) {
  const { text, opaque } = read(source);
  return grade(text, { opaque }).issues.map(({ type, range }) => [
    type,
    text.slice(range.start, range.end),
  ]);
}

test('an opaque range counts as one word at a cost independent of its contents', () => {
  const scores = [
    'x',
    "ReadabilityResult['counts']",
    'a. B! C?\n\nD',
    '😀',
  ].map((code) => {
    const { text, opaque } = read('Import `' + code + '` to read the totals.');
    const result = grade(text, { opaque });
    assert.equal(result.counts.words, 6, code);
    assert.equal(result.counts.sentences, 1, code);
    return new CoreGrader({
      languages: [enUS],
      plugins: [sentenceDifficulty({ hard: 1, veryHard: 18, minWords: 1 })],
      scoring: {
        document({ sentences }) {
          assert.equal(sentences[0]!.words[1]!.opaque, true);
          assert.equal(sentences[0]!.end, text.length);
          return sentences[0]!.score;
        },
      },
    }).grade(text, { opaque }).score;
  });
  assert.equal(new Set(scores).size, 1);
});

test('plugins and scoring recognize opaque words in every scope', async () => {
  const { text, opaque } = read(
    'Hello there.\n\nRun `a.b()` now. Then `c`s stop.'
  );
  const expected = ['a.b()', 'cs'];
  const seen = new Map<string, string[]>();
  function record(
    name: string,
    source: string,
    sentences: readonly {
      words: readonly { start: number; end: number; opaque?: true }[];
    }[]
  ) {
    const found = seen.get(name) ?? [];
    for (const { words } of sentences)
      for (const word of words) {
        // Ordinary words have no flag at all.
        assert.equal('opaque' in word, word.opaque === true);
        if (word.opaque) found.push(source.slice(word.start, word.end));
      }
    seen.set(name, found);
  }
  const custom = (analysis: { text: string }) => [
    { start: 14, end: analysis.text.length },
  ];
  const plugins = [
    ...(['document', 'paragraph'] as const).map((scope) =>
      definePlugin<never>()({
        name: scope,
        mode: 'sync',
        scope,
        run(context) {
          record(scope, context.text, context.sentences);
          return [];
        },
      })
    ),
    definePlugin<never>()({
      name: 'passage',
      mode: 'sync',
      scope: custom,
      run(context) {
        record('passage', context.text, context.sentences);
        return [];
      },
    }),
    definePlugin<never>()({
      name: 'sentence',
      mode: 'sync',
      scope: 'sentence',
      run(context) {
        record('sentence', context.text, [context.sentence]);
        return [];
      },
    }),
    definePlugin<never>()({
      name: 'word',
      mode: 'sync',
      scope: 'word',
      run({ word }) {
        assert.ok(!('opaque' in word));
        return [];
      },
    }),
  ];
  const grader = new CoreGrader({
    languages: [enUS],
    plugins,
    scoring: {
      sentence(sentence, source) {
        record('scoring', source, [sentence]);
        return 1;
      },
      document({ sentences }) {
        record('score', text, sentences);
        return 1;
      },
    },
  });
  const names = ['document', 'paragraph', 'passage', 'score', 'scoring'];
  function check() {
    assert.deepEqual([...seen.keys()].sort(), [...names, 'sentence']);
    for (const [name, found] of seen) assert.deepEqual(found, expected, name);
    seen.clear();
  }
  grader.grade(text, { opaque });
  check();
  await grader.gradeAsync(text, { opaque });
  check();
  const session = grader.createSession();
  session.update(text, { opaque });
  check();
  session.dispose();
});

test('the contents of a range never change scores or findings around it', () => {
  function run(text: string, start: number, code: string, end: number) {
    let scores: number[] = [];
    const grader = new CoreGrader({
      languages: [enUS],
      scoring: {
        document({ sentences }) {
          scores = sentences.map((sentence) => sentence.score);
          return 1;
        },
      },
    });
    const { counts, issues } = grader.grade(
      text.slice(0, start) + code + text.slice(end),
      { opaque: [{ start, end: start + code.length }] }
    );
    // Measure offsets after the range from its end.
    const shift = (offset: number) =>
      offset > start ? offset - code.length : offset;
    return {
      scores,
      words: counts.words,
      sentences: counts.sentences,
      issues: issues.map(({ type, range }) => [
        type,
        shift(range.start),
        shift(range.end),
      ]),
    };
  }
  // Code sits between "syllable" and "stress", which read as one subject.
  const linguistic = 'In each pair the second syllable gets the stress.';
  const texts = [linguistic, ...loadDev().rows.map((row) => row.text)];
  for (const text of texts) {
    const words = Array.from(text.matchAll(/(?<=^| )\w+(?= |$)/g));
    // One word in the middle of each public text keeps this fast.
    const middle = words.length >> 1;
    const chosen =
      text === linguistic ? words : words.slice(middle, middle + 1);
    for (const { 0: word, index } of chosen) {
      const end = index + word.length;
      const plain = run(text, index, 'x', end);
      for (const code of ['a, b; c: d', 'f(—', 'was reviewed. B', 'and', '\n'])
        assert.deepEqual(run(text, index, code, end), plain, text);
    }
  }
});

test('counts.letters still covers the whole text', () => {
  const { text, opaque } = read('Call `grade` now.');
  assert.equal(grade(text, { opaque }).counts.letters, 12);
});

test('findings inside a range disappear and those around it keep their offsets', () => {
  assert.deepEqual(found('We `utilize` it.'), []);
  assert.deepEqual(found('We utilize `utilize`.'), [
    ['english.complex', 'utilize'],
  ]);
  assert.deepEqual(found('The `foo.bar()` was called by the server.'), [
    ['english.passive', 'was called'],
  ]);
  assert.deepEqual(found('`parse` was called by the server.'), [
    ['english.passive', 'was called'],
  ]);
});

test('sentences can start and end with an opaque range', () => {
  for (const [source, sentences] of [
    ['Call `x`. Then wait.', 2],
    ['Call it. `grade` returns a score.', 2],
    ['Is it done? `grade` returns a score.', 2],
    ['Pass a name, e.g. `grade`, to start.', 1],
    ['`a``b` and `c`', 1],
    ['Use the `id`s from `a`/`b`.', 1],
  ] as const) {
    const { text, opaque } = read(source);
    assert.equal(grade(text, { opaque }).counts.sentences, sentences, source);
    // The platform's rules don't know this abbreviation.
    if (source.includes('e.g.')) continue;
    const { counts } = new Grader({ segmenter: native }).grade(text, {
      opaque,
    });
    assert.equal(counts.sentences, sentences, source);
  }
});

test('the default, plugin and asynchronous paths agree', async () => {
  const { text, opaque } = read(
    'The `very.really()` helper was quickly reviewed.\n\nWe `utilize` it, but `a. B` and other things were sent to `x`.'
  );
  const expected = grade(text, { opaque });
  assert.ok(expected.issues.length > 1);
  const plugins = new Grader({ plugins: defaultPlugins });
  assert.deepEqual(plugins.grade(text, { opaque }), expected);
  assert.deepEqual(await plugins.gradeAsync(text, { opaque }), expected);
  const core = new CoreGrader({ languages: [enUS] });
  assert.deepEqual(core.grade(text, { opaque }), expected);

  const seen: string[] = [];
  const words = definePlugin<{ hit: null }>()({
    name: 'words',
    mode: 'async',
    scope: 'word',
    async run({ text, range }) {
      seen.push(text);
      return text === 'We' ? [{ type: 'hit', range }] : [];
    },
  });
  const mixed = new Grader({ plugins: [passive(), words] });
  const promise = mixed.gradeAsync(text, { opaque });
  opaque.length = 0; // The caller may reuse its array.
  const { issues } = await promise;
  assert.deepEqual(
    issues.map(({ type }) => type),
    ['english.passive', 'words.hit', 'english.passive']
  );
  // Word plugins never receive opaque text.
  assert.ok(!seen.some((word) => /utilize|very|^x$/.test(word)));
});

test('document plugins read the original text but cannot flag inside a range', () => {
  const marks = definePlugin<{ mark: null }>()({
    name: 'marks',
    mode: 'sync',
    scope: 'document',
    run: ({ text }) =>
      Array.from(text.matchAll(/!/g), ({ index }) => ({
        type: 'mark' as const,
        range: { start: index, end: index + 1 },
      })),
  });
  const { text, opaque } = read('Use `!a` now!');
  const { issues, score } = new Grader({
    plugins: [marks],
    scoring: { document: ({ issues }) => 1 + issues.length },
  }).grade(text, { opaque });
  assert.deepEqual(issues, [
    { type: 'marks.mark', range: { start: 10, end: 11 } },
  ]);
  assert.equal(score, 2);
});

test('a splitter that divides a placeholder still yields one word', () => {
  const { text, opaque } = read('a `code` b');
  const letters = new Grader({
    plugins: [],
    segmenter: (source) => [
      {
        start: 0,
        end: source.length,
        words: Array.from(source.matchAll(/\S/g), ({ index }) => ({
          start: index,
          end: index + 1,
        })),
      },
    ],
  });
  assert.equal(letters.grade(text, { opaque }).counts.words, 3);
});

test('a splitter that ends a sentence inside a placeholder cannot overlap sentences', () => {
  const { text, opaque } = read('a `code` b');
  // The splitter reads "a Xxxx b" and cuts it after "Xx".
  for (const first of [
    [
      { start: 0, end: 1 },
      { start: 2, end: 4 },
    ],
    [{ start: 0, end: 1 }],
  ]) {
    const spans: [number, number][] = [];
    new Grader({
      plugins: [],
      segmenter: (source) => {
        assert.equal(source.length, 8);
        return [
          { start: 0, end: 4, words: first },
          {
            start: 4,
            end: 8,
            words: [
              { start: 4, end: 6 },
              { start: 7, end: 8 },
            ],
          },
        ];
      },
      scoring: {
        document({ sentences }) {
          for (const { start, end } of sentences) spans.push([start, end]);
          return 1;
        },
      },
    }).grade(text, { opaque });
    assert.deepEqual(spans, [
      [0, 6],
      [6, 8],
    ]);
  }
});

test('language rules cannot flag inside a range either', () => {
  const language = defineLanguage({
    locale: 'qaa',
    segmenter: native,
    rules: { word: (_text, sentence) => sentence.words },
  });
  const grader = new CoreGrader({
    languages: [language],
    scoring: { sentence: () => 1 },
  });
  const opaque = [{ start: 4, end: 8 }];
  assert.deepEqual(grader.grade('Use name', { opaque }).issues, [
    { type: 'language.word', range: { start: 0, end: 3 } },
  ]);
});

test('touching ranges hide a finding that covers both', () => {
  const whole = definePlugin<{ all: null }>()({
    name: 'whole',
    mode: 'sync',
    scope: 'document',
    run: ({ range }) => [{ type: 'all', range }],
  });
  const grader = new Grader({ plugins: [whole] });
  const text = 'abcd';
  const touching = [
    { start: 0, end: 2 },
    { start: 2, end: 4 },
  ];
  assert.deepEqual(grader.grade(text, { opaque: touching }).issues, []);
  assert.equal(grader.grade(text).issues.length, 1);
});

test('a sentence made only of opaque text gets no difficulty finding', () => {
  const plugins = [sentenceDifficulty({ hard: 1, veryHard: 18, minWords: 1 })];
  for (const grader of [
    new Grader({ plugins }),
    new CoreGrader({ languages: [enUS], plugins }),
  ]) {
    assert.equal(grader.grade('name').issues.length, 1);
    const opaque = [{ start: 0, end: 4 }];
    assert.deepEqual(grader.grade('name', { opaque }).issues, []);
  }
});

test('an empty list matches plain grading and invalid ranges throw', () => {
  const text = 'We 😀 left.';
  assert.deepEqual(grade(text, { opaque: [] }), grade(text));
  for (const opaque of [
    [{ start: 1, end: 1 }],
    [{ start: 0, end: 99 }],
    [{ start: 3, end: 4 }],
    [
      { start: 6, end: 10 },
      { start: 0, end: 2 },
    ],
    [
      { start: 0, end: 5 },
      { start: 3, end: 6 },
    ],
  ])
    assert.throws(() => grade(text, { opaque }), RangeError);
  // @ts-expect-error Ranges must be in an array.
  assert.throws(() => grade(text, { opaque: 'We' }), TypeError);
  // @ts-expect-error A range cannot be null.
  assert.throws(() => grade(text, { opaque: [null] }), RangeError);
  for (const options of [null, 0, 'opaque', true, {}])
    // @ts-expect-error Options must be an object with an opaque array.
    assert.throws(() => grade(text, options), TypeError);
});

test('asynchronous grading rejects invalid ranges with either plugin mode', async () => {
  const opaque = [{ start: 0, end: 99 }];
  const wait = definePlugin<{ hit: null }>()({
    name: 'wait',
    mode: 'async',
    scope: 'sentence',
    run: async () => [],
  });
  for (const grader of [new Grader(), new Grader({ plugins: [wait] })])
    await assert.rejects(grader.gradeAsync('We left.', { opaque }), RangeError);
});

test('a document made only of opaque text is one word without findings', () => {
  for (const text of ['utilize', 'a b\nc. D', '...', '🌲']) {
    const result = grade(text, { opaque: [{ start: 0, end: text.length }] });
    assert.equal(result.counts.words, 1, text);
    assert.equal(result.counts.sentences, 1, text);
    assert.deepEqual(result.issues, [], text);
  }
});
