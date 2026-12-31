import { difficulty } from './difficulty.js';
import { createRules } from './rules.js';
import type { DialectWording } from './rules/phrases.js';
import { createSentenceGrade } from './scoring.js';
import { normalizeWord, segment } from './segmenter.js';
import type { DialectTerms } from './vocabulary.js';

export type { DialectTerms, DialectWording };

/** What one variety of English adds to the shared configuration. */
export interface Dialect extends DialectWording {
  /** The dialect's language tag, such as `en-US`. */
  readonly locale: string;
  readonly terms?: DialectTerms;
}

/** Build an English configuration from the shared words and a dialect's own. */
export function defineEnglish({ locale, terms, ...wording }: Dialect) {
  const { rules, ruleNamespace, compileRules } = createRules(wording);
  const sentence = createSentenceGrade(terms);
  return Object.freeze({
    locale,
    ruleNamespace,
    segmenter: segment,
    blockLocal: Object.freeze([
      sentence,
      compileRules,
      ...Object.values(rules),
    ]),
    normalizeWord,
    scoring: Object.freeze({ sentence }),
    difficulty,
    rules,
    compileRules,
  });
}

/** Dialect-neutral English. It holds only words that dialects share. */
export const en = /* @__PURE__ */ defineEnglish({ locale: 'en' });
