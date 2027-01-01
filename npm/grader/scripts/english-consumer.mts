import assert from 'node:assert/strict';
import { en } from '@gt-grader/en';
import {
  normalizeWord,
  segment,
  type Sentence,
  type Word,
} from '@gt-grader/en/segmenter';

const text = 'The photon was detected because the sensor worked.';
const [sentence]: Sentence[] = segment(text);
assert.ok(sentence);
assert.equal(en.locale, 'en');
assert.deepEqual(en.segmenter(text), [sentence]);
assert.equal(normalizeWord('CAN’T'), "can't");
const words: Word[] = sentence.words;
assert.equal(Math.round(en.scoring.sentence({ words }, text)), 10);
assert.deepEqual(en.difficulty, { hard: 10, veryHard: 14, minWords: 12 });
export const issues = en.rules.passive(text, sentence);
assert.deepEqual(issues, [{ type: 'english.passive', start: 11, end: 23 }]);
export const type: 'english.passive' = issues[0]!.type;
const ruleNames = Object.keys(en.rules);
assert.deepEqual(
  new Set(ruleNames),
  new Set([
    'passive',
    'complex',
    'filler',
    'hiddenAction',
    'intensifier',
    'negativeOrIndirect',
    'qualifier',
    'weakVerbUse',
  ])
);
assert.deepEqual(Object.keys(en.optionalRules), ['adverb']);
for (const [name, rule] of Object.entries({
  ...en.rules,
  ...en.optionalRules,
})) {
  for (const issue of rule(text, sentence)) {
    assert.equal(issue.type, `english.${name}`);
  }
}

await assert.rejects(
  // @ts-expect-error The matcher collection is available via en.rules.
  import('@gt-grader/en/rules'),
  { code: 'ERR_PACKAGE_PATH_NOT_EXPORTED' }
);
await assert.rejects(
  // @ts-expect-error The scoring adjustments are available via en.scoring.
  import('@gt-grader/en/scoring'),
  { code: 'ERR_PACKAGE_PATH_NOT_EXPORTED' }
);
for (const path of [
  'normalization',
  'words',
  'vowels',
  'syntax',
  'terminology',
  'vocabulary',
  'rules/run',
  'usage',
  'usage/run',
  ...ruleNames.map((name) => 'rules/' + name),
  ...ruleNames.map((name) => 'usage/' + name),
]) {
  await assert.rejects(
    import('@gt-grader/en/' + path),
    { code: 'ERR_PACKAGE_PATH_NOT_EXPORTED' },
    path
  );
}
