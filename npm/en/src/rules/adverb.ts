import { isDegree, ruleIntensifiers, ruleSoftDegree } from './degree.js';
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
  if (
    form === 'always' ||
    form === 'never' ||
    form === 'not' ||
    form === 'literally'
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
    ruleAdverb(form);
  return matches && !isDegree(forms, i) ? i : -1;
});
