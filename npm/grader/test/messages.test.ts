import assert from 'node:assert/strict';
import test from 'node:test';
import { issueLabels } from '@gt-grader/en-us';
import { Grader } from 'gt-grader';
import * as core from '@gt-grader/core';
import { sentenceDifficulty } from 'gt-grader/plugins';
import { everyCheck } from './findings.ts';
import { native } from './native.ts';

test('the English package labels the bundled grader’s stable issue codes', () => {
  assert.ok(Object.isFrozen(issueLabels));
  const text = 'It was quickly reviewed.';
  const { issues } = everyCheck.grade(text);
  assert.deepEqual(
    issues.map(({ type, range: { start, end } }) => [
      type,
      issueLabels[type],
      text.slice(start, end),
    ]),
    [
      ['english.passive', 'Passive voice', 'was quickly reviewed'],
      ['english.adverb', 'Adverb', 'quickly'],
    ]
  );
});

test('validation messages preserve plugin and issue names literally for any locale', () => {
  const name = 'check $& {name}';
  assert.throws(
    () => new Grader({ locale: 'en_US' }),
    (error) => {
      assert.ok(error instanceof RangeError);
      assert.ok(error.cause instanceof RangeError);
      assert.equal(
        error.message,
        'The locale is not a valid language tag. Use a BCP 47 tag such as “fr-CA”.'
      );
      return true;
    }
  );
  const issue = { type: name, range: { start: 0, end: 1 } };
  const plugin: core.SyncPlugin = {
    name,
    mode: 'sync',
    scope: 'document',
    // @ts-expect-error A single issue is not an iterable.
    run: () => issue,
  };
  const invalid = new Grader({ plugins: [plugin] });
  assert.throws(() => invalid.grade('A'), {
    name: 'TypeError',
    message:
      'The plugin “check $& {name}” returned an unsupported result. Return an array or another synchronous iterable of issues.',
  });
  const grader = new Grader({
    locale: 'fr',
    segmenter: native,
    scoring: { sentence: () => 1 },
    plugins: [{ name, mode: 'sync', scope: 'document', run: () => [issue] }],
  });
  assert.throws(() => grader.grade(''), {
    name: 'RangeError',
    message:
      'Invalid UTF-16 range for “check $& {name}”. Use a nonempty range inside the document with integer offsets that do not split surrogate pairs.',
  });
});

test('invalid settings explain how to choose thresholds and segmenters', () => {
  assert.throws(() => sentenceDifficulty({ hard: 10, veryHard: 10 }), {
    name: 'RangeError',
    message: /grades.*1 <= hard < veryHard <= 18/,
  });
  const scoring = { sentence: () => 1 };
  const segmenter = 'intl' as unknown as core.Segmenter;
  for (const build of [
    () => new Grader({ segmenter }),
    () => new core.Grader({ segmenter, scoring }),
  ])
    assert.throws(build, {
      name: 'TypeError',
      message:
        'The segmenter option is unsupported. Supply a synchronous function that splits text into sentences.',
    });
});
