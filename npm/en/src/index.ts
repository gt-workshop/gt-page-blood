import {
  defineEnglish as createEnglish,
  type Dialect,
  type Language,
} from '../../build/npm/en.js';
import type { EnglishRules, OptionalEnglishRules } from './types.js';

export type { Dialect, DialectTerms } from '../../build/npm/en.js';

export type DialectWording = Pick<Dialect, 'complexVerbs' | 'complexPhrases'>;

/** Build an English configuration from the shared words and a dialect's own. */
export function defineEnglish(
  dialect: Dialect
): Language<EnglishRules, OptionalEnglishRules> {
  return createEnglish(dialect);
}

/** Dialect-neutral English. It holds only words that dialects share. */
export const en = /* @__PURE__ */ defineEnglish({ locale: 'en' });
