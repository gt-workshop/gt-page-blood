import assert from 'node:assert/strict';
import { en } from '@gt-grader/en';
import { enUS, issueLabels } from '@gt-grader/en-us';
import { grade, Grader as EnglishGrader } from 'gt-grader';
import { Grader, defineLanguage, defineSegmenter } from '@gt-grader/core';

const text = 'It was quickly reviewed.';
const standard = new Grader({ languages: [enUS] });
const report = grade(text);
assert.deepEqual(standard.grade(text), report);
assert.deepEqual(new Grader({ languages: [en] }).grade(text), report);
for (const result of [report, standard.grade(text)]) {
  assert.deepEqual(
    result.issues.map((issue) => issueLabels[issue.type]),
    ['Passive voice']
  );
}
const known: string[] = report.issues.map(({ type }) => issueLabels[type]);
assert.equal(known[0], 'Passive voice');
// @ts-expect-error Local names are not lookup keys.
assert.equal(issueLabels.passive, undefined);

// Declaration emit must reference only public subpaths, even for spread rules.
export const custom = defineLanguage({
  ...enUS,
  rules: {
    ...enUS.rules,
    ...enUS.optionalRules,
    opening: (_text, { words }) => words.slice(0, 1),
  },
});
export const result = new Grader({ languages: [custom] }).grade(text);
assert.deepEqual(
  result.issues.map(({ type }) => type),
  ['language.opening', 'english.passive', 'english.adverb']
);

const labels = { ...issueLabels, 'language.opening': 'Opening' };
assert.deepEqual(
  result.issues.map(({ type }) => issueLabels[type]),
  [undefined, 'Passive voice', 'Adverb']
);
assert.equal(labels['language.opening'], 'Opening');

// The core and the bundled grader ship in separate archives. An opt-in
// segmenter defined by one must also be recognized by the other.
const scanned: string[] = [];
const segmenter = defineSegmenter((part) => {
  scanned.push(part);
  return enUS.segmenter(part);
});
const session = new EnglishGrader({ segmenter }).createSession();
session.update('We left.\n' + text);
scanned.length = 0;
const edited = session.apply({ from: 0, to: 2, insert: 'They' });
assert.deepEqual(scanned, ['They left.']);
assert.deepEqual(edited.result, grade('They left.\n' + text));
session.dispose();
