import type { DialectWording } from '@gt-grader/en';

/** American spellings of wording that has a simpler alternative. */
export const americanWording = {
  complexVerbs: ['endeavor', 'utilize'],
  complexPhrases: ['utilization'],
} as const satisfies DialectWording;
