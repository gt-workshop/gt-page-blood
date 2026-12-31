import assert from 'node:assert/strict';
import { enUS, issueLabels } from '@gt-grader/en-us';

// This package bundles the shared English code, so it needs nothing else.
const text = 'It was quickly reviewed.';
assert.equal(enUS.locale, 'en-US');
const [sentence] = enUS.segmenter(text);
assert.ok(sentence);
export const issues = enUS.rules.passive(text, sentence);
assert.deepEqual(issues, [{ type: 'english.passive', start: 3, end: 23 }]);
const type: 'english.passive' = issues[0]!.type;
assert.equal(issueLabels[type], 'Passive voice');
assert.equal(issueLabels['difficulty.hard'], 'Hard to read');
for (const name of Object.keys(enUS.rules))
  assert.ok(issueLabels[`english.${name}`]);
// A library that extends US English must be able to emit its declarations.
export const extended = { ...enUS, locale: 'en-US-x-house' };
const grade: number = extended.scoring.sentence(sentence, text);
assert.ok(grade >= 1 && grade <= 18);
