import assert from 'node:assert/strict';
import test from 'node:test';
import { Grader, grade } from 'gt-grader';
import { enUS } from '@gt-grader/en-us';
import {
  Grader as CoreGrader,
  type AsyncPlugin,
  type BatchPlugin,
  type SyncPlugin,
} from '@gt-grader/core';
import { defaultPlugins, passages } from 'gt-grader/plugins';
import { native } from './native.ts';

test('incremental results match fresh grades across line, sentence and Unicode edits', () => {
  for (const grader of [new Grader(), new CoreGrader({ languages: [enUS] })]) {
    const session = grader.createSession();
    let text = 'We waited. It was quickly reviewed.\r\nCafe\u0301 closed.';
    assert.deepEqual(session.update(text).result, grade(text));
    function replace(before: string, insert: string) {
      const from = text.indexOf(before);
      assert.ok(from >= 0);
      const to = from + before.length;
      text = text.slice(0, from) + insert + text.slice(to);
      assert.deepEqual(session.apply({ from, to, insert }).result, grade(text));
    }
    replace('We waited.', '🙂 Wait!\nWe left.');
    replace('We left. It', 'It');
    replace('\r\n', ' ');
    replace('quickly', 'very carefully');
    replace('Cafe\u0301', 'Café');
    replace(text, '');
    replace('', 'New.\n\nIt was reviewed.');
    session.dispose();
  }
});

test('an address keeps its words when an edit parts it from an @', () => {
  const session = new Grader().createSession();
  session.update('@www./o');
  const { result } = session.apply({ from: 1, to: 1, insert: ' ' });
  assert.deepEqual(result, grade('@ www./o'));
  assert.equal(result.counts.words, 1);
});

test('edits inside long paragraphs preserve fresh scores, boundaries and shifted findings', () => {
  const padding = 'The boat came home. '.repeat(120);
  const original =
    'We left.\n' +
    padding +
    'We met Dr. Riley at 5 p.m. Friday morning before lunch. ' +
    '“Ready?” Dr. Ada May Brooks ran quietly. The note was quickly reviewed. ' +
    padding +
    'We waited patiently.\nThey slowly left.';
  for (const grader of [
    new Grader(),
    new Grader({ plugins: defaultPlugins }),
  ]) {
    const session = grader.createSession();
    let text = original;
    assert.deepEqual(session.update(text).result, grade(text));
    // Changing the verb can move a boundary several words before the edit.
    for (const [before, insert] of [
      ['ran quietly', 'said quietly'],
      ['before lunch', 'came quickly'],
      ['Dr. Riley', '🙂 Cafe\u0301'],
      ['quickly. “Ready?”', 'quickly, “Ready?”'],
      ['quietly. The note', 'quietly.\r\nThe note'],
      ['\r\nThe note', ' The note'],
      ['patiently.\nThey', 'patiently while they'],
    ]) {
      const from = text.indexOf(before);
      assert.ok(from >= 0);
      const to = from + before.length;
      text = text.slice(0, from) + insert + text.slice(to);
      assert.deepEqual(session.apply({ from, to, insert }).result, grade(text));
    }
    assert.deepEqual(session.update(original).result, grade(original));
    session.dispose();
  }
});

test('paragraph plugins still receive complete long lines after an edit', () => {
  const calls: string[] = [];
  function run({ text }: { text: string }) {
    calls.push(text);
    return [];
  }
  const line = 'We waited. '.repeat(400) + 'We left.';
  const plugins: SyncPlugin[] = [
    { name: 'paragraph', mode: 'sync', scope: 'paragraph', run },
  ];
  for (const plugin of plugins) {
    const session = new Grader({ plugins: [plugin] }).createSession();
    session.update('Before.\n' + line + '\nAfter.');
    assert.deepEqual(calls, ['Before.', line, 'After.']);
    calls.length = 0;
    const from = 'Before.\n'.length;
    session.apply({ from, to: from + 2, insert: 'They' });
    assert.deepEqual(calls, ['They' + line.slice(2)]);
    calls.length = 0;
    session.dispose();
  }
});

test('each scope reuses exact inputs, including misses, moves and undo', () => {
  const calls: string[] = [];
  function trace(
    scope: SyncPlugin['scope'] & string
  ): SyncPlugin<{ go: null }> {
    return {
      name: scope,
      mode: 'sync',
      scope,
      run({ text }) {
        calls.push(scope + '/' + text);
        return scope === 'sentence' && text === 'Go.'
          ? [{ type: 'go', range: { start: 0, end: 2 } }]
          : [];
      },
    };
  }
  const session = new Grader({
    plugins: [
      trace('word'),
      trace('sentence'),
      trace('paragraph'),
      trace('document'),
    ],
  }).createSession();
  const original = 'Wait. Go.\nGo.';
  const first = session.update(original);
  assert.deepEqual(first.result.issues, [
    { type: 'sentence.go', range: { start: 6, end: 8 } },
    { type: 'sentence.go', range: { start: 10, end: 12 } },
  ]);
  assert.equal(calls.length, 7);
  calls.length = 0;
  const changed = session.apply({ from: 0, to: 4, insert: '🙂 Stay' });
  assert.deepEqual(calls.sort(), [
    'document/🙂 Stay. Go.\nGo.',
    'paragraph/🙂 Stay. Go.',
    'sentence/🙂 Stay.',
    'word/Stay',
  ]);
  assert.deepEqual(changed.result.issues, [
    { type: 'sentence.go', range: { start: 9, end: 11 } },
    { type: 'sentence.go', range: { start: 13, end: 15 } },
  ]);
  calls.length = 0;
  assert.deepEqual(session.update(original).result, first.result);
  assert.deepEqual(calls, []);
  session.dispose();
});

test('many plugins reuse empty results independently even with no history', () => {
  const calls = Array.from({ length: 65 }, () => 0);
  const plugins = calls.map(
    (_, index): SyncPlugin => ({
      name: 'probe-' + index,
      mode: 'sync',
      scope: 'sentence',
      run() {
        calls[index]++;
        return [];
      },
    })
  );
  const grader = new Grader({ plugins });
  const session = grader.createSession({ historyBytes: 0 });
  session.update('One. Two.\nOne.');
  assert.deepEqual(calls, Array(65).fill(2));
  session.update('One. Three.\nOne.');
  assert.deepEqual(calls, Array(65).fill(3));
  session.update('One. Two.\nOne.');
  assert.deepEqual(calls, Array(65).fill(4));
  session.dispose();
  const other = grader.createSession();
  other.update('One.');
  assert.deepEqual(calls, Array(65).fill(5));
  other.dispose();
});

// Deliberately ignore cancellation in the mock service. A late reply must
// still be safe, even when a provider cannot stop an already-submitted job.
function mockService() {
  const requests: { text: string; aborted(): boolean; finish(): void }[] = [];
  let started = Promise.withResolvers<void>();
  const plugin: AsyncPlugin<{ possibleAI: null }> = {
    name: 'remote',
    mode: 'async',
    scope: 'sentence',
    async run({ text, signal }) {
      const { promise, resolve } = Promise.withResolvers<void>();
      requests.push({ text, aborted: () => signal.aborted, finish: resolve });
      started.resolve();
      started = Promise.withResolvers<void>();
      await promise;
      return [{ type: 'possibleAI', range: { start: 0, end: text.length } }];
    },
  };
  async function waitFor(count: number) {
    while (requests.length < count) await started.promise;
  }
  return { plugin, requests, waitFor };
}

test('ongoing work follows moved text, ignores stale replies and stops on dispose', async () => {
  const mock = mockService();
  const session = new Grader({ plugins: [mock.plugin] }).createSession({
    concurrency: 4,
  });
  const first = session.update('Old.\nStay.\nStay.');
  assert.deepEqual(first.pending, ['remote']);
  assert.equal(first.result.score, grade('Old.\nStay.\nStay.').score);
  await mock.waitFor(2);
  const old = mock.requests.find((r) => r.text === 'Old.')!;
  const stay = mock.requests.find((r) => r.text === 'Stay.')!;
  const next = session.apply({ from: 0, to: 3, insert: '🙂 New' });
  await mock.waitFor(3);
  const current = mock.requests[2];
  assert.equal(current.text, '🙂 New.');
  assert.ok(next.revision > first.revision);
  assert.ok(old.aborted());
  assert.ok(!stay.aborted());
  assert.equal(mock.requests.length, 3);
  current.finish();
  stay.finish();
  old.finish();
  const final = await session.flush();
  assert.equal(final.revision, next.revision);
  assert.deepEqual(final.errors, []);
  assert.deepEqual(final.pending, []);
  assert.deepEqual(final.result.issues, [
    { type: 'remote.possibleAI', range: { start: 0, end: 7 } },
    { type: 'remote.possibleAI', range: { start: 8, end: 13 } },
    { type: 'remote.possibleAI', range: { start: 14, end: 19 } },
  ]);
  assert.deepEqual(first.result.issues, []);
  session.update('Last.');
  await mock.waitFor(4);
  const last = mock.requests[3];
  session.dispose();
  assert.ok(last.aborted());
  last.finish();
});

test('debounced analysis publishes local findings first and scores dependencies once', async () => {
  const requests: string[] = [];
  let localRuns = 0;
  let scores = 0;
  const remote: AsyncPlugin<{ remote: null }> = {
    name: 'remote',
    mode: 'async',
    scope: 'sentence',
    debounce: 60_000,
    async run({ text }) {
      requests.push(text);
      return [{ type: 'remote', range: { start: 0, end: text.length } }];
    },
  };
  const local: SyncPlugin<{ local: null }, 'document'> = {
    name: 'local',
    mode: 'sync',
    scope: 'document',
    run({ text }) {
      localRuns++;
      return [{ type: 'local', range: { start: 0, end: text.length } }];
    },
  };
  const grader = new Grader({
    plugins: [remote, local],
    scoring: {
      dependsOn: ['remote'],
      document({ issues }) {
        scores++;
        return 1 + issues.length;
      },
    },
  });
  // @ts-expect-error Mixed graders are async-only.
  assert.throws(() => grader.grade('Wait.'));
  const session = grader.createSession();
  const updates: (number | null)[] = [];
  const unsubscribe = session.subscribe(({ result }) =>
    updates.push(result.score)
  );
  session.update('Wait.');
  const partial = session.update('Go.');
  assert.deepEqual(requests, []);
  assert.equal(partial.result.score, null);
  assert.deepEqual(partial.result.issues, [
    { type: 'local.local', range: { start: 0, end: 3 } },
  ]);
  const final = await session.flush();
  assert.deepEqual(requests, ['Go.']);
  assert.deepEqual(
    final.result.issues.map((i) => i.type),
    ['remote.remote', 'local.local']
  );
  assert.equal(final.result.score, 3);
  assert.equal(localRuns, 2);
  assert.equal(scores, 1);
  assert.ok(updates.includes(null));
  assert.equal(updates.at(-1), 3);
  unsubscribe();
  session.dispose();
  assert.deepEqual(await grader.gradeAsync('Go.'), final.result);
  assert.equal(scores, 2);
});

test('session and plugin concurrency limits bound parallel requests', async () => {
  for (const [globalLimit, pluginLimit] of [
    [2, 1],
    [1, 2],
  ]) {
    const mock = mockService();
    const grader = new Grader({
      plugins: [{ ...mock.plugin, concurrency: pluginLimit }],
    });
    const session = grader.createSession({ concurrency: globalLimit });
    session.update('One. Two. Three.');
    for (let i = 0; i < 3; i++) {
      await mock.waitFor(i + 1);
      assert.equal(mock.requests.length, i + 1);
      mock.requests[i].finish();
    }
    assert.equal((await session.flush()).result.issues.length, 3);
    session.dispose();
  }
});

test('one failed service and one invalid range leave successful findings intact', async () => {
  const plugins: AsyncPlugin[] = [
    {
      name: 'unavailable',
      mode: 'async',
      scope: 'document',
      async run() {
        throw new Error('offline');
      },
    },
    {
      name: 'split',
      mode: 'async',
      scope: 'sentence',
      async run() {
        return [{ type: 'bad', range: { start: 0, end: 1 } }];
      },
    },
    {
      name: 'working',
      mode: 'async',
      scope: 'word',
      async run({ text }) {
        return [{ type: 'ok', range: { start: 0, end: text.length } }];
      },
    },
  ];
  const session = new CoreGrader({
    plugins,
    segmenter: native,
    scoring: { sentence: () => 1 },
  }).createSession();
  session.update('🙂 Go.');
  const done = await session.flush();
  assert.deepEqual(done.pending, []);
  assert.deepEqual(done.errors.map((e) => e.plugin).sort(), [
    'split',
    'unavailable',
  ]);
  assert.deepEqual(done.result.issues, [
    { type: 'working.ok', range: { start: 3, end: 5 } },
  ]);
  session.dispose();
});

test('one shared custom scope, batch order, repeated passages and minimum lengths', async () => {
  let splits = 0;
  const scope: SyncPlugin['scope'] = (analysis) => {
    splits++;
    return passages({ minWords: 2, targetWords: 3 })(analysis);
  };
  const batches: string[][] = [];
  const grader = new Grader({
    plugins: [
      { name: 'sync', mode: 'sync', scope, run: () => [] },
      {
        name: 'review',
        mode: 'async',
        scope,
        batchSize: 2,
        concurrency: 1,
        async runBatch({ texts, signal }) {
          assert.ok(!signal.aborted);
          batches.push([...texts]);
          return texts.map((text) => [
            { type: 'review', range: { start: 0, end: text.length } },
          ]);
        },
      },
    ],
  });
  const session = grader.createSession();
  session.update('Short.');
  assert.deepEqual(batches, []);
  const text =
    'We wrote this.\nWe wrote this.\nThey wrote that.\nTwo more.\nEnd.';
  session.update(text);
  const seen = (await session.flush()).result.issues;
  assert.deepEqual(batches, [
    ['We wrote this.', 'They wrote that.'],
    ['Two more.\nEnd.'],
  ]);
  assert.equal(splits, 2);
  assert.deepEqual(
    seen.map((i) => text.slice(i.range.start, i.range.end)),
    ['We wrote this.', 'We wrote this.', 'They wrote that.', 'Two more.\nEnd.']
  );
  session.dispose();
});

test('a partly obsolete batch can still finish the unchanged sentences', async () => {
  const started = Promise.withResolvers<AbortSignal>();
  const ready = Promise.withResolvers<void>();
  const grader = new Grader({
    plugins: [
      {
        name: 'group',
        mode: 'async',
        scope: 'sentence',
        batchSize: 10,
        async runBatch({ texts, signal }) {
          started.resolve(signal);
          await ready.promise;
          return texts.map((text) => [
            { type: 'seen', range: { start: 0, end: text.length } },
          ]);
        },
      },
    ],
  });
  const session = grader.createSession();
  session.update('Wait. Stop.');
  const signal = await started.promise;
  session.update('Stop.');
  assert.ok(!signal.aborted);
  ready.resolve();
  const { result } = await session.flush();
  assert.deepEqual(result.issues, [
    { type: 'group.seen', range: { start: 0, end: 5 } },
  ]);
  session.dispose();
});

test('undo reuses completed bits when other plugins were cancelled', async () => {
  const calls = Array.from({ length: 67 }, () => 0);
  const plugins: AsyncPlugin[] = calls.map((_, i) => ({
    name: 'probe-' + i,
    mode: 'async',
    scope: 'sentence',
    debounce: i === 64 || i === 31 ? 60000 : 0,
    async run() {
      calls[i]++;
      return [];
    },
  }));
  const session = new Grader({ plugins }).createSession();
  const settled = Promise.withResolvers<void>();
  session.subscribe(({ pending }) => {
    if (pending.length === 2) settled.resolve();
  });
  session.update('Wait.');
  await settled.promise;
  session.update('');
  session.update('Wait.');
  assert.deepEqual((await session.flush()).errors, []);
  assert.deepEqual(calls, Array(67).fill(1));
  session.dispose();
});

test('document scoring can wait for a subset while other results remain visible', async () => {
  let calls = 0;
  const grader = new Grader({
    plugins: ['needed', 'optional'].map(
      (name): AsyncPlugin => ({
        name,
        mode: 'async',
        scope: 'sentence',
        async run() {
          return [{ type: name, range: { start: 0, end: 1 } }];
        },
      })
    ),
    scoring: {
      dependsOn: ['needed'],
      document({ issues }) {
        calls++;
        assert.deepEqual(
          issues.map((i) => i.type),
          ['needed.needed']
        );
        return 3;
      },
    },
  });
  const result = await grader.gradeAsync('Text.');
  assert.equal(result.score, 3);
  assert.equal(calls, 1);
  assert.equal(result.issues.length, 2);
});

test('invalid async output and scoring failures settle without hanging', async () => {
  const plugin: BatchPlugin = {
    name: 'batch',
    mode: 'async',
    scope: 'word',
    batchSize: 8,
    async runBatch() {
      return [];
    },
  };
  await assert.rejects(
    new Grader({ plugins: [plugin] }).gradeAsync('One.'),
    /batch/
  );
  const session = new Grader({
    plugins: [
      {
        name: 'ok',
        mode: 'async',
        scope: 'word',
        async run() {
          return [];
        },
      },
    ],
    scoring: { document: () => NaN },
  }).createSession();
  session.update('Word.');
  const done = await session.flush();
  assert.equal(done.result.score, null);
  assert.equal(done.errors[0].plugin, 'scoring');
  session.dispose();
});

test('invalid edits never mutate a session and disposed sessions cannot be reused', () => {
  const grader = new Grader();
  const session = grader.createSession();
  const text = '🙂 Go.';
  session.update(text);
  for (const [from, to] of [
    [1, 1],
    [-1, 0],
    [0, 20],
    [2, 0],
    [0.5, 1],
  ]) {
    assert.throws(() => session.apply({ from, to, insert: 'x' }), RangeError);
  }
  assert.deepEqual(
    session.apply({ from: 0, to: 2, insert: '' }).result,
    grade(' Go.')
  );
  session.dispose();
  assert.throws(() => session.update('Again.'), /disposed/);
  assert.throws(() => grader.createSession({ concurrency: 0 }), RangeError);
});
