import { phraseDetector } from './phrases.js';
import { ruleDeterminers, ruleModal, rulePronouns } from './words.js';

// "Buy" can replace the verb "purchase" but not the noun, as in "purchase
// approval" or "all purchases". Require a sign of the verb.
function isComplexUse(forms: string[], i: number): boolean {
  if (forms[i] !== 'purchase' && forms[i] !== 'purchases') return true;
  const prev = forms[i - 1] ?? '';
  const next = forms[i + 1] ?? '';
  if (ruleDeterminers.has(prev)) return false;
  return (
    (prev === 'to' && !/^(?:prior|due|subject)$/u.test(forms[i - 2] ?? '')) ||
    ruleModal.has(prev) ||
    rulePronouns.has(prev) ||
    /^(?:do|does|did|don't|doesn't|didn't)$/u.test(prev) ||
    (ruleDeterminers.has(next) && next !== 'that')
  );
}

export const complex = phraseDetector('complex', undefined, isComplexUse);
