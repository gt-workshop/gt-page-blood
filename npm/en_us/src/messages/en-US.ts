import type { en } from '@gt-grader/en';

type IssueCode =
  | `english.${keyof typeof en.rules | keyof typeof en.optionalRules}`
  | 'difficulty.hard'
  | 'difficulty.veryHard';

// Keys are stable API identifiers. Only the displayed values are translated.
export const labels = {
  'difficulty.hard': 'Hard to read',
  'difficulty.veryHard': 'Very hard to read',
  'english.complex': 'Complex wording',
  'english.passive': 'Passive voice',
  'english.adverb': 'Adverb',
  'english.qualifier': 'Qualifier',
  'english.intensifier': 'Intensifier',
  'english.filler': 'Filler',
  'english.weakVerbUse': 'Weak verb',
  'english.hiddenAction': 'Hidden action',
  'english.negativeOrIndirect': 'Negative or indirect wording',
} as const satisfies Record<IssueCode, string>;
