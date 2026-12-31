import { defineEnglish } from '@gt-grader/en';
import { labels } from './messages/en-US.js';
import { americanTerms } from './terms.js';
import { americanWording } from './wording.js';

// Libraries that extend enUS need these names to emit their declarations.
export type { Sentence, Word } from '@gt-grader/en/segmenter';

/** Shared English with American spellings and terms. */
export const enUS = /* @__PURE__ */ defineEnglish({
  locale: 'en-US',
  ...americanWording,
  terms: americanTerms,
});

/** US English labels keyed by fully qualified built-in issue types. */
export const issueLabels: Readonly<typeof labels> & {
  // Core graders can also report codes from other languages and custom plugins.
  readonly [type: `${string}.${string}`]: string | undefined;
} = Object.freeze(labels);
