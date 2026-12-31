import assert from 'node:assert/strict';
import test from 'node:test';
import { Grader } from 'gt-grader';
import { Grader as CoreGrader } from '@gt-grader/core';
import { definePlugin, passages, type Issue } from 'gt-grader/plugins';

interface Review {
  possibleAI: { confidence: number; evidence: string[] };
  uncertain: null;
}

test('typed findings follow repeated and moved sentences without a second lookup for scoring', async () => {
  const calls: string[] = [];
  const data = { confidence: 0.9, evidence: ['example'] };
  let scores = 0;
  const review = definePlugin<Review>()({
    name: 'review',
    scope: 'sentence',
    mode: 'async',
    async run({ text, sentence, range, signal }) {
      assert.ok(!signal.aborted);
      assert.equal(sentence.start, 0);
      assert.deepEqual(range, { start: 0, end: text.length });
      assert.ok(Object.isFrozen(sentence.words));
      calls.push(text);
      if (text === 'Repeat.') return [{ type: 'possibleAI', range, data }];
      if (text === 'Maybe.') return [{ type: 'uncertain', range }];
      return [];
    },
  });
  const session = new Grader({
    plugins: [review],
    scoring: {
      document({ issues }) {
        scores++;
        let score = 1;
        for (const issue of issues) {
          if (issue.type === 'review.possibleAI')
            score += 5 * issue.data.confidence;
          else assert.equal(issue.data, undefined);
        }
        return score;
      },
    },
  }).createSession();
  const text = 'Repeat. Maybe. Repeat. Fine.';
  assert.equal(session.update(text).result.score, null);
  const first = await session.flush();
  assert.deepEqual(first.errors, []);
  assert.equal(first.result.score, 10);
  assert.equal(scores, 1);
  assert.deepEqual(calls, ['Repeat.', 'Maybe.', 'Fine.']);
  data.confidence = 0.1;
  data.evidence.push('changed');
  const prefix = '🙂 Hi.\n';
  session.apply({ from: 0, to: 0, insert: prefix });
  const { result } = await session.flush();
  assert.equal(result.score, 10);
  assert.equal(scores, 2);
  assert.equal(calls.length, 4);
  assert.deepEqual(
    result.issues.map((i) => i.range.start),
    [7, 15, 22]
  );
  for (const issue of result.issues) {
    if (issue.type === 'review.possibleAI') {
      assert.equal(issue.data.confidence, 0.9);
      assert.deepEqual(issue.data.evidence, ['example']);
      assert.ok(Object.isFrozen(issue.data.evidence));
    }
  }
  session.dispose();
});

test('custom scopes supply local sentence and word offsets and collect absolute UTF-16 ranges', async () => {
  const plugin = definePlugin<{ first: { word: string } }>()({
    name: 'passage',
    mode: 'async',
    scope: passages({ minWords: 2, targetWords: 2 }),
    async run({ text, sentences, counts, range }) {
      const first = sentences[0].words[0];
      assert.equal(first.start, 0);
      assert.equal(counts.words, 2);
      assert.equal(text.length, range.end);
      return [{ type: 'first', range: first, data: { word: first.form } }];
    },
  });
  const result = await new Grader({ plugins: [plugin] }).gradeAsync(
    'We agree.\nThey disagree.'
  );
  assert.deepEqual(result.issues, [
    {
      type: 'passage.first',
      range: { start: 0, end: 2 },
      data: { word: 'we' },
    },
    {
      type: 'passage.first',
      range: { start: 10, end: 14 },
      data: { word: 'they' },
    },
  ]);
});

test('cache identity includes the normalized word and the sentence score', () => {
  const plugin = definePlugin<{ value: { form: string } }>()({
    name: 'forms',
    mode: 'sync',
    scope: 'word',
    run({ range, word }) {
      return [{ type: 'value', range, data: { form: word.form } }];
    },
  });
  const result = new CoreGrader({
    scoring: { sentence: () => 1 },
    segmenter: () => [
      { start: 0, end: 3, words: [{ start: 0, end: 2, form: 'A' }] },
      { start: 4, end: 7, words: [{ start: 4, end: 6, form: 'B' }] },
    ],
    plugins: [plugin],
  }).grade('OK. OK.');
  assert.deepEqual(
    result.issues.map((i) => i.data.form),
    ['A', 'B']
  );
  const high = definePlugin<{ high: null }>()({
    name: 'probe',
    mode: 'sync',
    scope: 'sentence',
    run({ sentence, range }) {
      return sentence.score > 5 ? [{ type: 'high', range }] : [];
    },
  });
  const graded = new Grader({
    plugins: [high],
    scoring: { sentence: ({ start }) => (start ? 10 : 2) },
  }).grade('Hello. Hello.');
  assert.deepEqual(graded.issues, [
    { type: 'probe.high', range: { start: 7, end: 13 } },
  ]);
});

test('opting out of caching applies only to that plugin, including duplicate occurrences', async () => {
  let cached = 0,
    uncached = 0;
  const session = new Grader({
    plugins: [
      {
        name: 'shared',
        mode: 'async',
        scope: 'word',
        async run() {
          cached++;
          return [];
        },
      },
      {
        name: 'live',
        mode: 'async',
        scope: 'word',
        cache: false,
        async run() {
          uncached++;
          return [];
        },
      },
    ],
  }).createSession();
  for (let i = 0; i < 2; i++) {
    session.update('Same Same');
    await session.flush();
  }
  assert.equal(cached, 1);
  assert.equal(uncached, 4);
  session.dispose();
});

test('malformed metadata cannot enter the cache', () => {
  const cycle: { self?: object } = {};
  cycle.self = cycle;
  const invalid = [
    cycle,
    new Date(),
    [],
    { a: NaN },
    { a: undefined },
    { a: () => 1 },
    { [Symbol()]: 1 },
  ];
  for (const data of invalid) {
    const grader = new Grader({
      plugins: [
        {
          name: 'invalid',
          mode: 'sync',
          scope: 'document',
          run({ range }) {
            return [{ type: 'flag', range, data }];
          },
        },
      ],
    });
    assert.throws(() => grader.grade('Test.'), /invalid issue data/u);
  }
});

test('the issue map discriminates local findings before registration', () => {
  const range = { start: 0, end: 1 };
  const valid: Issue<Review> = { type: 'uncertain', range };
  assert.equal(valid.data, undefined);
  // @ts-expect-error possibleAI requires a confidence and evidence
  const missing: Issue<Review> = { type: 'possibleAI', range };
  // @ts-expect-error uncertain has no metadata
  const extra: Issue<Review> = {
    type: 'uncertain',
    range,
    data: { confidence: 1, evidence: [] },
  };
  assert.ok(missing && extra);
});

test('a new model refreshes only that plugin across blocks, even on an unchanged update', async () => {
  let model = 'v1',
    otherCalls = 0;
  const calls: string[] = [];
  const review = definePlugin<{ flag: { model: string } }>()({
    name: 'review',
    mode: 'async',
    scope: 'sentence',
    get cacheVersion() {
      return model;
    },
    async run({ range, text }) {
      calls.push(model + ' ' + text);
      return [{ type: 'flag', range, data: { model } }];
    },
  });
  const other = definePlugin<{ same: null }>()({
    name: 'other',
    mode: 'async',
    scope: 'sentence',
    async run({ range }) {
      otherCalls++;
      return [{ type: 'same', range }];
    },
  });
  const session = new Grader({ plugins: [review, other] }).createSession();
  const text = 'First.\nSecond.';
  session.update(text);
  await session.flush();
  model = 'v2';
  const update = session.update(text);
  assert.deepEqual(update.pending, ['review']);
  assert.deepEqual(
    update.result.issues.map((i) => i.type),
    ['other.same', 'other.same']
  );
  const { result } = await session.flush();
  assert.deepEqual(
    result.issues.map((i) => i.data?.model),
    ['v2', undefined, 'v2', undefined]
  );
  assert.deepEqual(calls, [
    'v1 First.',
    'v1 Second.',
    'v2 First.',
    'v2 Second.',
  ]);
  assert.equal(otherCalls, 2);
  session.dispose();
});

test('version changes abort stale work and replace synchronous findings on partial edits', async () => {
  let version = 'a';
  const localCalls: string[] = [];
  let previous: AbortSignal | undefined;
  const delayed = definePlugin<{ flag: { version: string } }>()({
    name: 'delayed',
    mode: 'async',
    scope: 'sentence',
    get cacheVersion() {
      return version;
    },
    async run({ range, signal }) {
      const atStart = version;
      if (version === 'a') {
        previous = signal;
        await new Promise<void>((resolve) =>
          signal.addEventListener('abort', () => resolve())
        );
      }
      return [{ type: 'flag', range, data: { version: atStart } }];
    },
  });
  const local = definePlugin<{ flag: { version: string } }>()({
    name: 'local',
    mode: 'sync',
    scope: 'sentence',
    get cacheVersion() {
      return version;
    },
    run({ range, text }) {
      localCalls.push(version + ' ' + text);
      return [{ type: 'flag', range, data: { version } }];
    },
  });
  const session = new Grader({ plugins: [delayed, local] }).createSession({
    concurrency: 1,
  });
  session.update('First.\nSecond.');
  await Promise.resolve();
  version = 'b';
  const snapshot = session.apply({ from: 7, to: 13, insert: 'Last' });
  assert.equal(previous?.aborted, true);
  assert.deepEqual(localCalls.sort(), [
    'a First.',
    'a Second.',
    'b First.',
    'b Last.',
  ]);
  assert.deepEqual(
    snapshot.result.issues.map((i) => i.data.version),
    ['b', 'b']
  );
  const { result } = await session.flush();
  assert.deepEqual(
    result.issues.map((i) => i.data.version),
    ['b', 'b', 'b', 'b']
  );
  session.update('First.\nSecond.');
  assert.deepEqual(
    (await session.flush()).result.issues.map((i) => i.data.version),
    ['b', 'b', 'b', 'b']
  );
  assert.equal(localCalls.at(-1), 'b Second.');
  session.dispose();
});
