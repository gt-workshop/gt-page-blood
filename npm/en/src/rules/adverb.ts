import { isDegree, ruleIntensifiers } from './degree.js';
import { phraseDetector } from './phrases.js';
import {
  describesKeptObject,
  ruleTerms,
  ruleDeterminers,
  ruleAdverb,
  ruleModal,
  ruleBe,
  ruleGet,
  ruleAdjuncts,
  ruleTimes,
  rulePronouns,
  rulePositionAdverbs,
} from './words.js';

const ruleLinking = ruleTerms(
  'seem seems seemed look looks looked become becomes became remain remains remained feel feels felt sound sounds sounded stay stays stayed turn turns turned'
);

const ruleSoftDegree = ruleTerms('pretty rather fairly so');

// These state when, how often or how much, or connect two statements. Unlike
// an adverb of manner, none of them stands in for a stronger verb.
const ruleStatedFacts = ruleTerms(`
  finally formerly lastly newly originally rarely recently shortly typically usually
  exactly exclusively mainly merely mostly nearly partially partly roughly solely
  additionally alternatively conversely namely respectively similarly
`);

// These forms can precede nouns or follow linking verbs as adjectives.
// After an action they can end a clause or precede another adjunct.
function rulePostAdverb(forms: string[], i: number): boolean {
  let next = forms[i + 1];
  if (forms[i] === 'hard' && next === 'of') return false;
  // Look for the shared noun in “weekly or monthly reports”.
  if (
    (next === 'or' || next === 'and') &&
    (rulePositionAdverbs.has(forms[i + 2] ?? '') || forms[i + 2] === 'annual')
  )
    next = forms[i + 3];
  if (
    next &&
    !ruleAdjuncts.has(next) &&
    !ruleTimes.has(next) &&
    next !== 'enough'
  )
    return false;
  let j = i - 1;
  while (j >= 0) {
    const modifier = forms[j]!;
    if (
      !ruleAdverb(modifier) &&
      !ruleIntensifiers.has(modifier) &&
      !ruleSoftDegree.has(modifier) &&
      !/^(?:not|too)$/u.test(modifier)
    )
      break;
    j--;
  }
  if (forms[j - 1] === 'a' && /^(?:bit|little)$/u.test(forms[j]!)) j -= 2;
  const prev = forms[j];
  return (
    !!prev &&
    prev !== 'to' &&
    !ruleModal.has(prev) &&
    !(forms[i] === 'fast' && rulePronouns.has(prev)) &&
    !ruleDeterminers.has(prev) &&
    !ruleBe.has(prev) &&
    !ruleLinking.has(prev) &&
    !describesKeptObject(forms, j, forms[i]!) &&
    !ruleGet.has(prev)
  );
}

export const adverb = phraseDetector('adverb', (forms, i) => {
  const form = forms[i]!;
  // Keep these available to other detectors ("is always checked").
  if (form === 'literally' || ruleStatedFacts.has(form)) return -1;
  // Depth here specifies which nested values an operation reaches.
  if (
    form === 'deeply' &&
    /^(?:frozen|read-?only|immutable|nested|cloned|copied)$/u.test(
      forms[i + 1] ?? ''
    )
  )
    return -1;
  // After an auxiliary, use verb endings to distinguish "were likely
  // moved" from "were likely candidates" and "were likely to move".
  if (form === 'likely') {
    const prev = forms[i - 1] ?? '';
    const next = forms[i + 1];
    return next &&
      (ruleModal.has(prev) ||
        rulePronouns.has(prev) ||
        ((ruleBe.has(prev) || /^(?:has|have|had)$/u.test(prev)) &&
          /^.{3,}(?:ed|ing)$/u.test(next)))
      ? i
      : -1;
  }
  const matches =
    (rulePositionAdverbs.has(form) && rulePostAdverb(forms, i)) ||
    // Words such as "already", "often" and "still" only tell the time.
    (form.endsWith('ly') && ruleAdverb(form));
  return matches && !isDegree(forms, i) ? i : -1;
});
