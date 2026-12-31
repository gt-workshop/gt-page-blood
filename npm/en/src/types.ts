import type { Rule } from '../../build/grader/en.js';
import type { Matcher } from '../../build/npm/en.js';

/** The rules of every variety of English, by the names that issues have. */
export type EnglishRules = {
  readonly [Name in Rule]: Matcher<`english.${Name}`>;
};
