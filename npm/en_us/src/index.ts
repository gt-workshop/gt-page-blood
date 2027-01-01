import {
  issueLabels as createLabels,
  language,
  type LABELS,
} from '../../build/npm/en_us.js';
import type { EnglishRules, OptionalEnglishRules } from '../../en/src/types.js';

// Libraries that extend enUS need these names to emit their declarations.
export type { Sentence, Word } from '../../build/grader/core.js';

type Labels = {
  readonly [Pair in (typeof LABELS)[number] as Pair[0]]: Pair[1];
};

/** Shared English with American spellings and terms. */
export const enUS = /* @__PURE__ */ language<
  EnglishRules,
  OptionalEnglishRules
>();

/** US English labels keyed by fully qualified built-in issue types. */
export const issueLabels: Labels & {
  // Core graders can also report codes from other languages and custom plugins.
  readonly [type: `${string}.${string}`]: string | undefined;
} = /* @__PURE__ */ createLabels();
