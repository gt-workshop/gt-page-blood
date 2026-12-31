import { isGradable } from './phrases.js';
import {
  ruleAdjuncts,
  ruleAdverb,
  ruleBe,
  ruleDeterminers,
  ruleModal,
  rulePronouns,
  ruleTerms,
} from './words.js';

export const ruleIntensifiers = ruleTerms(`
  absolutely awfully completely decidedly deeply downright enormously especially
  exceptionally excessively extraordinarily extremely highly immensely incredibly
  intensely overly particularly perfectly positively profoundly purely quite really
  remarkably ridiculously seriously terribly thoroughly totally tremendously
  truly unbelievably utterly very wildly
`);
export const ruleSoftDegree = ruleTerms('pretty rather fairly so');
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

// A clause after “so” may begin with an adjective (“so small boats fit”)
// or a modified participle (“so newly built boats fit”).
function soStartsClause(forms: string[], i: number): boolean {
  const next = forms[i + 1]!;
  if (ruleBe.has(forms[i - 1] ?? '') || /^(?:many|few|much)$/u.test(next))
    return false;
  let noun = i + 2;
  if (ruleAdverb(next)) {
    const modifier = forms[noun] ?? '';
    if (ruleAdjuncts.has(modifier) || !/(?:ed|ing|en|[lpn]t)$/u.test(modifier))
      return false;
    noun++;
  }
  const subject = forms[noun];
  const verb = forms[noun + 1];
  return (
    !!subject &&
    !!verb &&
    !ruleAdjuncts.has(subject) &&
    !rulePronouns.has(subject) &&
    !ruleDeterminers.has(subject) &&
    (ruleBe.has(verb) ||
      ruleModal.has(verb) ||
      (subject.endsWith('s') && !ruleAdjuncts.has(verb)))
  );
}

export function isDegree(forms: string[], i: number): boolean {
  const form = forms[i]!;
  const next = forms[i + 1];
  if (!next) return false;
  return (
    (ruleSoftDegree.has(form) &&
      (isGradable(next) || ruleAdverb(next)) &&
      !(form === 'so' && soStartsClause(forms, i))) ||
    (ruleIntensifiers.has(form) &&
      !(form === 'very' && ruleIdentity(forms[i - 1] ?? '', next)))
  );
}
