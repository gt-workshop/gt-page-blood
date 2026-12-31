import assert from 'node:assert/strict';
import test from 'node:test';
import { Grader } from 'gt-grader';
import {
  Grader as CoreGrader,
  passages as corePassages,
  type SyncPlugin,
} from '@gt-grader/core';
import { enUS } from '@gt-grader/en-us';
import { adverb, passages, type PluginContext } from 'gt-grader/plugins';

type PassageScope = ReturnType<typeof passages>;

// Expose the entire local analysis to catch stale offsets inside a passage
// as well as incorrect document ranges, counts or sentence scores.
function inspect(name: string, scope: PassageScope): SyncPlugin {
  return {
    name,
    scope,
    mode: 'sync',
    run({ text, range, counts, sentences }: PluginContext<PassageScope>) {
      return [{ type: 'passage', range, data: { text, counts, sentences } }];
    },
  };
}

function compareEdits(
  original: string,
  edits: [string, string][],
  options: { minWords: number; targetWords: number }[]
) {
  const scopes = options.map((config) => passages(config));
  // Wrapping the splitter forces fresh, full-document analysis as the oracle.
  const reference = new Grader({
    plugins: [
      adverb(),
      ...scopes.map((scope, i) =>
        inspect('review' + i, (analysis) => scope(analysis))
      ),
    ],
  });
  for (const grader of [
    new Grader({
      plugins: [
        adverb(),
        ...scopes.map((scope, i) => inspect('review' + i, scope)),
      ],
    }),
    new CoreGrader({
      languages: [enUS],
      plugins: [
        adverb(),
        ...options.map((config, i) =>
          inspect('review' + i, corePassages(config))
        ),
      ],
    }),
  ]) {
    const delta = grader.createSession({ historyBytes: 0 });
    const full = grader.createSession();
    let text = original;
    for (const session of [delta, full])
      assert.deepEqual(session.update(text).result, reference.grade(text));
    for (const [before, insert] of edits) {
      const from = text.indexOf(before);
      assert.ok(from >= 0, before);
      const to = from + before.length;
      text = text.slice(0, from) + insert + text.slice(to);
      const expected = reference.grade(text);
      assert.deepEqual(delta.apply({ from, to, insert }).result, expected);
      assert.deepEqual(full.update(text).result, expected);
    }
    assert.deepEqual(full.update(original).result, reference.grade(original));
    delta.dispose();
    full.dispose();
  }
}

test('passages regroup across lines and absorb or release a short final passage', () => {
  compareEdits(
    'We left.\nWe left.\nThey moved quickly.\nEnd.',
    [
      ['End.', 'End it now.'],
      ['We left.\nWe', '🙂 Cafe\u0301.\r\n\nWe'],
      ['left.\nThey', 'left. They'],
      ['quickly.', 'quickly.\u2028Wait.'],
      ['\r\n\n', ' '],
      ['End it now.', 'End.'],
      ['🙂 Cafe\u0301. We left. They moved quickly.\u2028Wait.\n', ''],
      ['End.', ''],
      ['', 'Here we go.'],
    ],
    [
      { minWords: 2, targetWords: 4 },
      { minWords: 3, targetWords: 7 },
    ]
  );
});

test('edits inside one long paragraph propagate until passage boundaries align again', () => {
  const padding = 'The boat came home. '.repeat(100);
  compareEdits(
    padding + 'We met Dr. Riley. They waited quietly. ' + padding + 'Stop.',
    [
      ['Dr. Riley.', 'Riley,'],
      ['Riley, They', 'Riley.\nThey'],
      ['\nThey', ' They'],
      ['quietly.', 'quietly! It was late.'],
      ['Stop.', ''],
    ],
    [{ minWords: 50, targetWords: 150 }]
  );
});

test('splitting the tail cancels only the obsolete passage and reuses repeated in-flight text', async () => {
  const started = Promise.withResolvers<void>();
  const ready = Promise.withResolvers<void>();
  const requests: { text: string; signal: AbortSignal }[] = [];
  const session = new Grader({
    plugins: [
      {
        name: 'review',
        scope: passages({ minWords: 2, targetWords: 4 }),
        mode: 'async',
        async run({ text, range, signal }) {
          requests.push({ text, signal });
          if (requests.length === 2) started.resolve();
          await ready.promise;
          return [{ type: 'flag', range }];
        },
      },
    ],
  }).createSession();
  const text = 'We agree.\nWe agree.\nThey wait.\nEnd.';
  session.update(text);
  await started.promise;
  const next = text.replace('End.', 'End now.');
  session.update(next);
  assert.ok(
    requests.find((r) => r.text === 'They wait.\nEnd.')!.signal.aborted
  );
  assert.ok(!requests.find((r) => r.text === 'We agree.')!.signal.aborted);
  ready.resolve();
  const { result, errors } = await session.flush();
  assert.deepEqual(errors, []);
  assert.deepEqual(requests.map((r) => r.text).sort(), [
    'End now.',
    'They wait.',
    'They wait.\nEnd.',
    'We agree.',
  ]);
  assert.deepEqual(
    result.issues.map(({ range }) => next.slice(range.start, range.end)),
    next.split('\n')
  );
  session.dispose();
});

test('passage boundaries never split the input of a paragraph plugin', () => {
  const line = 'The crew went home. '.repeat(80).trimEnd();
  const text = 'Before.\r\n' + line + '\u2028After.';
  const session = new Grader({
    plugins: [
      {
        name: 'line',
        mode: 'sync',
        scope: 'paragraph',
        run: ({ range }) => [{ type: 'complete', range }],
      },
      inspect('review', passages({ minWords: 1, targetWords: 20 })),
    ],
  }).createSession();
  session.update(text);
  const from = text.indexOf('home');
  const { result } = session.apply({ from, to: from + 4, insert: 'outside' });
  const updated = text.replace('home', 'outside');
  assert.deepEqual(
    result.issues
      .filter((i) => i.type === 'line.complete')
      .map(({ range }) => updated.slice(range.start, range.end)),
    ['Before.', line.replace('home', 'outside'), 'After.']
  );
  session.dispose();
});
