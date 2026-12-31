import assert from 'node:assert/strict';
import test from 'node:test';
import {
  expectedIssues,
  loadDev,
  parseCorpus,
  requireDisjoint,
  type Example,
} from '../benchmark/corpus.ts';
import { Grader as CoreGrader } from '@gt-grader/core';
import { enUS } from '@gt-grader/en-us';
import { Grader, grade } from 'gt-grader';
import { withDifficulty } from './difficulty.ts';
import { aggregate, evaluate } from '../benchmark/score.ts';

const row: Example = {
  id: 'repeated',
  locale: 'en-US',
  group: 'contract',
  text: '🙂 Slowly. Slowly.',
  check: ['adverb'],
  issues: [{ type: 'adverb', match: 'Slowly', occurrence: 2 }],
};

test('the evaluator requires exact original offsets for each checked type', () => {
  const expected = expectedIssues(row);
  assert.deepEqual(expected, [{ type: 'adverb', start: 11, end: 17 }]);
  const issue = {
    type: 'english.adverb' as const,
    range: { start: 11, end: 17 },
  };
  const analyze = () => ({
    score: 2,
    counts: { letters: 12, words: 2, sentences: 2 },
    issues: [issue],
  });
  const pass = evaluate(row, analyze, () => []);
  const extra = evaluate(
    row,
    () => ({
      ...analyze(),
      issues: [{ type: 'english.adverb', range: { start: 3, end: 9 } }, issue],
    }),
    () => []
  );
  assert.deepEqual(pass.failures, []);
  assert.equal(extra.failures[0]?.check, 'issues');
  assert.deepEqual(aggregate([pass, extra]), {
    passed: 1,
    total: 2,
    groups: { contract: { passed: 1, total: 2 } },
    pairs: {},
    rules: {
      'english.adverb': {
        checked: 2,
        exact: 2,
        falsePositives: 1,
        falseNegatives: 0,
        partial: 0,
        precision: 2 / 3,
        recall: 1,
      },
    },
  });
});

test('partial spans, duplicate predictions and wrong namespaces lose exact credit', () => {
  const issue = {
    type: 'english.adverb' as const,
    range: { start: 11, end: 17 },
  };
  const inspect = (...issues: (typeof issue)[]) =>
    evaluate(
      row,
      () => ({ ...grade(row.text), issues }),
      () => []
    );
  const partial = inspect({ ...issue, range: { start: 11, end: 16 } });
  const duplicate = inspect(issue, issue);
  // @ts-expect-error Simulate a malformed result from a candidate bundle.
  const wrong = inspect({ ...issue, type: 'language.adverb' });
  assert.deepEqual(wrong.failures[0]?.actual, ['language.adverb/11/17']);
  const summary = aggregate([partial, duplicate, wrong]);
  assert.equal(summary.passed, 0);
  assert.deepEqual(summary.rules['english.adverb'], {
    checked: 3,
    exact: 1,
    falsePositives: 3,
    falseNegatives: 2,
    partial: 1,
    precision: 1 / 4,
    recall: 1 / 3,
  });
});

test('malformed or ambiguous labels fail before evaluation', () => {
  for (const change of [
    { locale: 'en' },
    { check: ['unknown'] },
    { check: [] },
    { issues: undefined },
    { words: -1 },
    { unrecognized: 0 },
    { issues: [{ type: 'adverb', match: 'Slowly', occurrence: 3 }] },
    { issues: [{ type: 'passive', match: 'Slowly' }] },
    { segments: ['Slowly.'] },
    { equivalent: row.text },
    { text: '\ud800' },
  ]) {
    assert.throws(() => parseCorpus(JSON.stringify({ ...row, ...change })));
  }
  const composed = {
    ...row,
    text: 'Café',
    check: undefined,
    issues: undefined,
    words: 1,
  };
  const variant = { ...composed, id: 'variation', text: 'Cafe\u0301' };
  assert.throws(() =>
    parseCorpus(JSON.stringify(composed) + '\n' + JSON.stringify(variant))
  );
  assert.throws(() =>
    requireDisjoint(
      [composed],
      [{ ...variant, text: 'Different', harder: variant.text }]
    )
  );
  assert.throws(() =>
    requireDisjoint([composed], [{ ...composed, text: 'Something else' }])
  );
});

test('a tied or reversed rewrite fails even when counts match', () => {
  const example: Example = {
    id: 'rank',
    group: 'contract',
    locale: 'en-US',
    text: 'One',
    words: 1,
    harder: 'Two',
  };
  const analyze = () => ({
    score: 2,
    counts: { letters: 3, words: 1, sentences: 1 },
    issues: [],
  });
  const results = [1, 2, 3].map((score) =>
    evaluate(
      example,
      (text) => (text === example.harder ? { ...analyze(), score } : analyze()),
      () => []
    )
  );
  assert.deepEqual(
    results.map((r) => r.failures[0]?.check),
    ['harder', 'harder', undefined]
  );
  assert.deepEqual(aggregate(results).pairs, {
    contract: { correct: 1, tied: 1, reversed: 1 },
  });
});

test('public spans detect changes to the word minimum and both difficulty thresholds', () => {
  const controls = loadDev().rows.filter(({ group }) => group === 'difficulty');
  for (const example of controls) {
    assert.deepEqual(
      evaluate(example, grade, () => []).failures,
      [],
      example.id
    );
  }
  for (const options of [
    { minWords: 1 },
    { minWords: 11 },
    { minWords: 13 },
    { hard: 9 },
    { hard: 11 },
    { veryHard: 13 },
    { veryHard: 15 },
  ]) {
    const grader = new Grader({ plugins: withDifficulty(options) });
    const analyze = (text: string) => grader.grade(text);
    assert.ok(
      controls.some((example) =>
        evaluate(example, analyze, () => []).failures.some(
          ({ check }) => check === 'issues'
        )
      ),
      JSON.stringify(options)
    );
  }
});

test('core with enUS matches the bundled grader on all inputs and thresholds', () => {
  const english = new CoreGrader({ languages: [enUS] });
  const pairs = [
    { hard: 10, veryHard: 14 },
    { hard: 7, veryHard: 10 },
    { hard: 12, veryHard: 18 },
  ].map((thresholds) => {
    const plugins = withDifficulty(thresholds);
    return {
      bundle: new Grader({ plugins }),
      core: new CoreGrader({ languages: [enUS], plugins }),
    };
  });
  for (const row of loadDev().rows) {
    for (const text of [row.text, row.equivalent, row.harder]) {
      if (text === undefined) continue;
      const reference = grade(text);
      assert.deepEqual(english.grade(text), reference, row.id);
      assert.deepEqual(pairs[0].bundle.grade(text), reference, row.id);
      for (const { bundle, core } of pairs) {
        assert.deepEqual(bundle.grade(text), core.grade(text), row.id);
      }
    }
  }
});
