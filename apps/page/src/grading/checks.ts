import type { grade, ReadabilityResult } from 'gt-grader';
import type { adverb } from 'gt-grader/plugins';

type BuiltIn =
  | ReturnType<typeof grade>['issues'][number]['type']
  | `english.${ReturnType<typeof adverb>['name']}`;
export type IssueType = ReadabilityResult['issues'][number]['type'];

// The editor toggles individual issue types, including both difficulty bands.
export const checkTypes = [
  'difficulty.hard',
  'difficulty.veryHard',
  'english.adverb',
  'english.passive',
  'english.complex',
  'english.qualifier',
  'english.intensifier',
  'english.filler',
  'english.weakVerbUse',
  'english.hiddenAction',
  'english.negativeOrIndirect',
] as const satisfies readonly BuiltIn[];
