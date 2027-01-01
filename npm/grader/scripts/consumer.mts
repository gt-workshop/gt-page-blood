import assert from 'node:assert/strict';
import * as bundle from 'gt-grader';
import * as factories from 'gt-grader/plugins';

await assert.rejects(
  // @ts-expect-error The neutral engine lives in its own package.
  import('gt-grader/core'),
  { code: 'ERR_PACKAGE_PATH_NOT_EXPORTED' }
);
const { Grader, grade } = bundle;
const text = 'The report was quickly reviewed.';
// Consumers can expose inferred results and wrappers from their own libraries.
export const result = grade(text) satisfies bundle.ReadabilityResult;
export const fromInstance = new Grader().grade(text);
// Only valid opaque ranges are accepted, never an array index or a typo.
// @ts-expect-error The second argument is not an index.
assert.throws(() => [text].map(grade), TypeError);
// @ts-expect-error Options require an opaque array.
assert.throws(() => grade(text, {}), TypeError);
// @ts-expect-error Unknown options are rejected.
assert.throws(() => grade(text, { opaqe: [] }), TypeError);
// @ts-expect-error Each range needs both offsets.
assert.throws(() => grade(text, { opaque: [{ start: 0 }] }), RangeError);
const live = new Grader().createSession();
// @ts-expect-error Sessions require an opaque array too.
assert.throws(() => live.update(text, {}), TypeError);
assert.throws(
  // @ts-expect-error An edit takes an array of ranges.
  () => live.apply({ from: 0, to: 0, insert: 'A', opaque: 'A' }),
  TypeError
);
const options: bundle.GradeOptions = { opaque: [{ start: 4, end: 10 }] };
assert.deepEqual(new Grader().grade(text, options), grade(text, options));
assert.deepEqual(live.update(text, options).result, grade(text, options));
// Consumers must be able to emit declarations for inferred inline contexts.
export const inline = new Grader({
  plugins: [
    {
      name: 'probe',
      mode: 'sync',
      scope: 'sentence',
      run({ range }) {
        return [{ type: 'whole', range, data: { confidence: 0.8 } }];
      },
    },
  ],
  scoring: {
    document: ({ issues }) => (issues[0]?.data.confidence ?? 0) * 10,
  },
});
assert.equal(inline.grade(text).issues[0]?.type, 'probe.whole');
assert.equal(inline.grade(text).score, 8);
export function check(input: string) {
  return grade(input);
}
assert.deepEqual(result, {
  score: 5,
  counts: { letters: 27, words: 5, sentences: 1 },
  issues: [{ type: 'english.passive', range: { start: 11, end: 31 } }],
});
for (const locale of ['en-US', 'en'])
  assert.deepEqual(new Grader({ locale }).grade(text), result);
assert.throws(() => new Grader({ locale: 'en-GB' }), RangeError);
assert.deepEqual(fromInstance, result);
assert.deepEqual(check(text), result);

// Use the plugin subpath without installing either component package.
const plugins = [factories.passive(), factories.adverb()];
const configured = new Grader({
  plugins,
  scoring: {
    document({ counts, issues }) {
      const types: ('english.passive' | 'english.adverb')[] = issues.map(
        ({ type }) => type
      );
      return Math.min(18, counts.sentences + types.length);
    },
  },
});
export const scored = configured.grade(text);
assert.deepEqual(scored, {
  ...result,
  score: 3,
  issues: [
    ...result.issues,
    { type: 'english.adverb', range: { start: 15, end: 22 } },
  ],
});

// Rewrapping an English factory keeps its prefix. Async adapters use their name.
const wrapped = factories.definePlugin<{ passive: null }>()(
  factories.passive()
);
const wrappedGrader = new Grader({ plugins: [wrapped] });
const wrappedType: 'english.passive' =
  wrappedGrader.grade(text).issues[0]!.type;
assert.equal(wrappedType, 'english.passive');
const adapted = new Grader({
  plugins: [
    {
      ...wrapped,
      mode: 'async',
      async run({ range }) {
        return [{ type: 'flag' as const, range }];
      },
    },
  ],
});
const adaptedResult = await adapted.gradeAsync(text);
const adaptedType: 'passive.flag' = adaptedResult.issues[0]!.type;
assert.equal(adaptedType, 'passive.flag');

// @ts-expect-error The annotation would lose the built-in namespace.
const erased: factories.Plugin<{ passive: null }, 'sentence', 'passive'> =
  wrapped;
assert.equal(erased, wrapped);
// @ts-expect-error Omitting the list would allow unrelated default issues.
new Grader<readonly [typeof wrapped]>();
// @ts-expect-error Explicit undefined also omits the required list.
new Grader<readonly [typeof wrapped]>(undefined);
// @ts-expect-error A possibly absent list cannot guarantee a single issue type.
new Grader({ plugins: text.length ? [wrapped] : undefined });

const sentence =
  'The museum will offer free admission to all visitors on Saturday morning.';
assert.deepEqual(grade(sentence).issues, []);
const difficulty = new Grader({
  plugins: [factories.sentenceDifficulty({ hard: 8, veryHard: 11 })],
});
assert.deepEqual(difficulty.grade(sentence).issues, [
  { type: 'difficulty.hard', range: { start: 0, end: sentence.length } },
]);

// Inferred declarations and batch sessions work in consumers without workspace links.
type GlossaryIssues = { pronoun: { confidence: number } };
const glossary = factories.definePlugin<GlossaryIssues>()({
  name: 'glossary',
  mode: 'async',
  scope: 'word',
  async run({ text, range, signal }) {
    if (signal.aborted || text !== 'We') return [];
    const issue: factories.Issue<GlossaryIssues> = {
      type: 'pronoun',
      range,
      data: { confidence: 0.9 },
    };
    return [issue];
  },
});
const mixed = new Grader({
  plugins: [factories.adverb(), glossary],
  scoring: {
    document({ issues }) {
      const first = issues[0];
      if (first?.type !== 'glossary.pronoun') return 1;
      const confidence: number = first.data.confidence;
      return confidence * 10;
    },
  },
});
// @ts-expect-error A sync-only annotation must not erase the async plugin.
const invalid: bundle.Grader = new Grader({ plugins: [glossary] });
assert.throws(() => invalid.grade(text), TypeError);
// @ts-expect-error Picking the method alone cannot bypass the mode check.
const invalidMethod: Pick<bundle.Grader, 'grade'> = mixed;
assert.throws(() => invalidMethod.grade(text), TypeError);
// @ts-expect-error Async plugins require gradeAsync or a session.
assert.throws(() => mixed.grade(text), TypeError);
export const session = mixed.createSession();
session.update('We quickly agree.');
const { result: reviewed } = await session.flush();
assert.equal(reviewed.score, 9);
const types: ('glossary.pronoun' | 'english.adverb')[] = reviewed.issues.map(
  ({ type }) => type
);
assert.deepEqual(types, ['glossary.pronoun', 'english.adverb']);
assert.deepEqual(reviewed, await mixed.gradeAsync('We quickly agree.'));
for (const issue of reviewed.issues) {
  if (issue.type === 'glossary.pronoun') {
    assert.equal(issue.data.confidence, 0.9);
    // @ts-expect-error Metadata is limited to the fields declared by the plugin.
    assert.equal(issue.data.model, undefined);
  }
}
session.dispose();
const grouped = new Grader({
  plugins: [
    {
      name: 'batch',
      mode: 'async',
      scope: factories.passages({ minWords: 1, targetWords: 2 }),
      batchSize: 2,
      async runBatch({ texts }) {
        return texts.map((text) => [
          { type: 'passage', range: { start: 0, end: text.length } },
        ]);
      },
    },
  ],
});
assert.deepEqual((await grouped.gradeAsync('We agree. They agree.')).issues, [
  { type: 'batch.passage', range: { start: 0, end: 9 } },
  { type: 'batch.passage', range: { start: 10, end: 21 } },
]);
