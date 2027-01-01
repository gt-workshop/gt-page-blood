import { isGradable } from './phrases.js';
import { ruleAdverb, ruleDeterminers, ruleTerms } from './words.js';

// Words that only add emphasis. Leave out limits and comparisons such as
// "especially", "highly" and "quite", which often carry meaning.
export const ruleIntensifiers = ruleTerms(`
  absolutely completely enormously entirely exceedingly exceptionally extremely hugely
  immensely incredibly really remarkably totally tremendously utterly very
`);
// In “this very room”, very identifies a noun. A gradable adjective or
// adverb after the determiner still admits degree (“this very small room”).
function ruleIdentity(before: string, after: string): boolean {
  return (
    ruleDeterminers.has(before) &&
    before !== 'a' &&
    before !== 'an' &&
    !isGradable(after) &&
    !ruleAdverb(after) &&
    !/(?:able|ible|ive|ous|less|ful|ish|ent|ant|ed|ing)$/.test(after)
  );
}

export function isDegree(forms: string[], i: number): boolean {
  const form = forms[i]!;
  const next = forms[i + 1];
  return (
    !!next &&
    ruleIntensifiers.has(form) &&
    !(form === 'very' && ruleIdentity(forms[i - 1] ?? '', next))
  );
}
