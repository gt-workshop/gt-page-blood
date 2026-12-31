import assert from 'node:assert/strict';
import test from 'node:test';
import { Grader } from 'gt-grader';
import type { AsyncPlugin, BatchPlugin } from '@gt-grader/core';

test('a batch excludes text removed before dispatch and maps the remaining results in order', async () => {
  const calls: string[][] = [];
  const plugin: BatchPlugin = {
    name: 'review',
    mode: 'async',
    scope: 'sentence',
    batchSize: 8,
    async runBatch({ texts }) {
      calls.push([...texts]);
      return texts.map((text, i) => [
        { type: String(i), range: { start: 0, end: text.length } },
      ]);
    },
  };
  const session = new Grader({ plugins: [plugin] }).createSession();
  session.update('Remove everything.');
  session.update('We stayed. Remove this. They left.');
  session.update('We stayed. They left.');
  const { result, errors } = await session.flush();
  assert.deepEqual(errors, []);
  assert.deepEqual(calls, [['We stayed.', 'They left.']]);
  assert.deepEqual(result.issues, [
    { type: 'review.0', range: { start: 0, end: 10 } },
    { type: 'review.1', range: { start: 11, end: 21 } },
  ]);
  session.dispose();
});

test('retry only rechecks failed active inputs and rescoring waits for success', async () => {
  const attempts: string[] = [];
  const checked: string[] = [];
  let scores = 0;
  const session = new Grader({
    plugins: [
      {
        name: 'review',
        mode: 'async',
        scope: 'word',
        async run({ text, range }) {
          attempts.push(text);
          if (text !== 'Keep' && attempts.indexOf(text) === attempts.length - 1)
            throw new Error('Try again');
          return [{ type: 'match', range }];
        },
      },
      {
        name: 'other',
        mode: 'async',
        scope: 'word',
        async run({ text }) {
          checked.push(text);
          return [];
        },
      },
    ],
    scoring: {
      dependsOn: ['review'],
      document({ issues }) {
        scores++;
        return issues.length;
      },
    },
  }).createSession();

  session.update('Keep Repeat Repeat Delete');
  const failed = await session.flush();
  assert.deepEqual(failed.errors, [{ plugin: 'review', message: 'Try again' }]);
  assert.equal(failed.result.score, null);
  assert.equal(failed.result.issues.length, 1);
  const { revision } = session.update('Keep Repeat Repeat');
  assert.deepEqual((await session.flush()).errors, failed.errors);
  assert.equal(scores, 0);

  const retry = session.retryFailed();
  assert.deepEqual(retry.pending, ['review']);
  assert.deepEqual(retry.errors, []);
  assert.equal(retry.revision, revision);
  assert.equal(retry.result.score, null);
  assert.deepEqual(session.retryFailed(), retry);
  const done = await session.flush();
  assert.equal(done.revision, revision);
  assert.deepEqual(done.errors, []);
  assert.equal(done.result.score, 3);
  assert.deepEqual(
    done.result.issues.map(({ range }) => range.start),
    [0, 5, 12]
  );
  assert.deepEqual(session.retryFailed(), done);
  assert.deepEqual(attempts, ['Keep', 'Repeat', 'Delete', 'Repeat']);
  assert.deepEqual(checked, ['Keep', 'Repeat', 'Delete']);
  assert.equal(scores, 1);
  session.dispose();
  assert.throws(() => session.retryFailed(), /disposed/);
});

test('multiple failed plugins can retry while an unrelated request is still running', async () => {
  const hold = Promise.withResolvers<void>();
  const failures = Promise.withResolvers<void>();
  const calls = Array.from({ length: 34 }, () => 0);
  const plugins = calls.map(
    (_, i): AsyncPlugin => ({
      name: 'check' + i,
      mode: 'async',
      scope: 'word',
      async run() {
        calls[i]++;
        if (i === 1) await hold.promise;
        if ((i === 0 || i === 33) && calls[i] === 1)
          return Promise.reject(Object.create(null));
        return [];
      },
    })
  );
  let scores = 0;
  const session = new Grader({
    plugins,
    scoring: { dependsOn: [], document: () => ++scores },
  }).createSession();
  session.subscribe(({ errors }) => {
    if (errors.length === 2) failures.resolve();
  });
  session.update('Once');
  await failures.promise;
  const retry = session.retryFailed();
  assert.deepEqual(retry.errors, []);
  assert.deepEqual(retry.pending, ['check0', 'check1', 'check33']);
  hold.resolve();
  const done = await session.flush();
  assert.deepEqual(done.errors, []);
  assert.equal(done.result.score, 1);
  assert.equal(scores, 1);
  assert.deepEqual(
    calls,
    calls.map((_, i) => (i === 0 || i === 33 ? 2 : 1))
  );
  session.dispose();
});

test('document scoring failures settle every waiter and can recover on edit', async () => {
  const failure = new Error('No score');
  const scoring = {
    document({ text }: { text: string }) {
      if (text === 'Fail') throw failure;
      return 4;
    },
  };
  const plugin: AsyncPlugin = {
    name: 'review',
    mode: 'async',
    scope: 'word',
    async run() {
      return [];
    },
  };
  for (const dependsOn of [[], ['review']]) {
    const grader = new Grader({
      plugins: [plugin],
      scoring: { ...scoring, dependsOn },
    });
    const session = grader.createSession();
    session.update('Fail');
    const [first, second] = await Promise.all([
      session.flush(),
      session.flush(),
    ]);
    assert.deepEqual(first.errors, [
      { plugin: 'scoring', message: 'No score' },
    ]);
    assert.equal(first.result.score, null);
    assert.deepEqual(first, second);
    session.update('Recover');
    const done = await session.flush();
    assert.equal(done.result.score, 4);
    assert.deepEqual(done.errors, []);
    session.dispose();
    await assert.rejects(grader.gradeAsync('Fail'), { cause: first.errors });
  }
  const sync = new Grader({
    plugins: [{ name: 'local', scope: 'word', mode: 'sync', run: () => [] }],
    scoring,
  });
  assert.throws(
    () => sync.grade('Fail'),
    (cause) => cause === failure
  );
});

test('throwing and rejecting subscribers cannot interrupt delivery or grading', async () => {
  const reported: unknown[] = [];
  const received: string[][] = [];
  const session = new Grader({
    plugins: [
      {
        name: 'review',
        mode: 'async',
        scope: 'word',
        async run() {
          return [];
        },
      },
    ],
  }).createSession({
    async onListenerError(cause) {
      reported.push(cause);
      throw new Error('Diagnostic hook failed');
    },
  });
  const sync = new Error('Listener failed');
  const asyncFailure = new Error('Async listener failed');
  session.subscribe(() => {
    throw sync;
  });
  session.subscribe(async () => {
    throw asyncFailure;
  });
  session.subscribe(({ pending }) => received.push([...pending]));
  session.update('Hello');
  assert.deepEqual((await session.flush()).errors, []);
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.deepEqual(received, [['review'], []]);
  assert.deepEqual(reported, [sync, asyncFailure, sync, asyncFailure]);
  session.dispose();
});

test('a failed batch entry cannot duplicate an earlier success on retry', async () => {
  const batches: string[][] = [];
  const session = new Grader({
    plugins: [
      {
        name: 'review',
        mode: 'async',
        scope: 'word',
        batchSize: 4,
        async runBatch({ texts }) {
          batches.push([...texts]);
          const output = texts.map((text) => [
            { type: 'match', range: { start: 0, end: text.length } },
          ]);
          if (batches.length === 1)
            Object.defineProperty(output, 1, {
              get() {
                throw new Error('Missing entry');
              },
            });
          return output;
        },
      },
    ],
  }).createSession();
  session.update('First Second Third');
  const first = await session.flush();
  assert.deepEqual(first.errors, [
    { plugin: 'review', message: 'Missing entry' },
  ]);
  assert.equal(first.result.issues.length, 2);
  session.retryFailed();
  const done = await session.flush();
  assert.deepEqual(done.errors, []);
  assert.deepEqual(batches, [['First', 'Second', 'Third'], ['Second']]);
  assert.deepEqual(
    done.result.issues.map((i) => i.range.start),
    [0, 6, 13]
  );
  session.dispose();
});

test('a new cache version also discards results kept for undo', () => {
  let version = '1';
  const seen: string[] = [];
  const session = new Grader({
    plugins: [
      {
        name: 'versioned',
        mode: 'sync',
        scope: 'sentence',
        get cacheVersion() {
          return version;
        },
        run({ text }) {
          seen.push(text);
          return [];
        },
      },
    ],
  }).createSession();
  session.update('One.');
  session.update('Two.');
  session.update('One.');
  assert.deepEqual(seen, ['One.', 'Two.']);
  version = '2';
  session.update('One.');
  assert.deepEqual(seen, ['One.', 'Two.', 'One.']);
  session.update('Two.');
  assert.deepEqual(seen, ['One.', 'Two.', 'One.', 'Two.']);
});

test('invalid subscribers and cache versions are rejected', () => {
  const session = new Grader().createSession();
  // @ts-expect-error A listener must be a function.
  assert.throws(() => session.subscribe('listen'), TypeError);
  const plugin = {
    name: 'bad',
    mode: 'sync' as const,
    scope: 'sentence' as const,
    cacheVersion: 1,
    run: () => [],
  };
  // @ts-expect-error A cache version must be a string.
  assert.throws(() => new Grader({ plugins: [plugin] }), TypeError);
});
