import { grade, Grader } from 'gt-grader';
import {
  defineLanguage,
  defineSegmenter,
  Grader as CoreGrader,
} from '@gt-grader/core';
import { adverb, passive } from 'gt-grader/plugins';
import { enUS, issueLabels } from '@gt-grader/en-us';
import { segment } from '@gt-grader/en/segmenter';

// The emoji occupies two UTF-16 code units before the first finding.
const text = '🙂 It was quickly reviewed.';
// Emit a library's inferred declarations as well as testing the application.
export const report = grade(text);
export const customized = defineLanguage({
  ...enUS,
  rules: { ...enUS.rules, extra: () => [] },
});

for (const result of [
  report,
  new Grader().grade(text),
  new Grader({ plugins: [passive()] }).grade(text),
  new CoreGrader({ languages: [enUS] }).grade(text),
  new CoreGrader({ languages: [customized] }).grade(text),
]) {
  const [first] = result.issues;
  if (
    result.counts.words !== 4 ||
    result.issues.length !== 1 ||
    first?.type !== 'english.passive' ||
    issueLabels[first.type] !== 'Passive voice' ||
    text.slice(first.range.start, first.range.end) !== 'was quickly reviewed'
  ) {
    throw new Error(JSON.stringify(result));
  }
}

// The adverb check is off by default in both builds.
for (const { issues } of [
  new Grader({ plugins: [adverb()] }).grade(text),
  new CoreGrader({
    languages: [{ ...enUS, rules: enUS.optionalRules }],
  }).grade(text),
]) {
  if (issues.length !== 1 || issues[0]?.type !== 'english.adverb')
    throw new Error(JSON.stringify(issues));
}

let unconfigured = false;
try {
  new CoreGrader({ locale: enUS.locale });
} catch {
  unconfigured = true;
}
if (!unconfigured) throw new Error('Core accepted a language it cannot score');

const focused = defineLanguage({
  locale: enUS.locale,
  segmenter: segment,
  scoring: enUS.scoring,
  rules: { passive: enUS.rules.passive },
});
const { issues } = new CoreGrader({ languages: [focused] }).grade(text);
if (issues.length !== 1 || issues[0]?.type !== 'language.passive') {
  throw new Error(JSON.stringify(issues));
}

// Bundlers may embed a second copy of the core in the default grader.
// The default grader must recognize segmenters from the separate core.
const scanned: string[] = [];
const byLine = defineSegmenter((part) => {
  scanned.push(part);
  return segment(part);
});
const local = new Grader({ segmenter: byLine }).createSession();
local.update('First.\n' + text);
scanned.length = 0;
const edit = local.apply({ from: 0, to: 5, insert: 'Second' });
if (
  scanned.length !== 1 ||
  scanned[0] !== 'Second.' ||
  edit.result.issues[0]?.range.start !== 'Second.\n🙂 It '.length
) {
  throw new Error(JSON.stringify({ scanned, edit }));
}
local.dispose();

// Export the inferred plugin so a broken declaration is caught in every lane.
let calls = 0;
export const reviewer = new Grader({
  plugins: [
    {
      name: 'review',
      mode: 'async',
      scope: 'sentence',
      async run({ text, range, signal }) {
        if (signal.aborted || text !== 'Keep this.')
          throw new Error('Stale request');
        if (++calls === 1) throw new Error('Transient failure');
        return [{ type: 'match', range, data: { confidence: 0.8 } }];
      },
    },
  ],
  scoring: { document: ({ issues }) => (issues[0]?.data.confidence ?? 0) * 10 },
});

export async function checkSession() {
  const session = reviewer.createSession();
  try {
    session.update('Keep this. Delete this.');
    const { revision } = session.update('Keep this.');
    const first = await session.flush();
    if (
      first.result.score !== null ||
      first.errors[0]?.message !== 'Transient failure'
    )
      throw new Error(JSON.stringify(first));
    session.retryFailed();
    const done = await session.flush();
    if (
      done.revision !== revision ||
      calls !== 2 ||
      done.errors.length ||
      done.result.score !== 8 ||
      done.result.issues[0]?.type !== 'review.match'
    )
      throw new Error(JSON.stringify(done));
  } finally {
    session.dispose();
  }
}
