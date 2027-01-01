import type { OPTIONAL_RULES, Rule } from '../../build/grader/en.js';
import type { Matcher } from '../../build/npm/en.js';

type Rules<Names extends Rule> = {
  readonly [Name in Names]: Matcher<`english.${Name}`>;
};
type OptionalRule = (typeof OPTIONAL_RULES)[number];

/** The rules of every variety of English, by the names that issues have. */
export type EnglishRules = Rules<Exclude<Rule, OptionalRule>>;
/** The ones that are off by default. */
export type OptionalEnglishRules = Rules<OptionalRule>;
