import { isGradable, phraseDetector } from './phrases.js';
import {
  ruleTerms,
  ruleAdverb,
  ruleBe,
  ruleDeterminers,
  rulePronouns,
} from './words.js';

const ruleHedges = ruleTerms('kind sort');
const ruleThoughtObjects = ruleTerms(
  'of about through over on in so otherwise deeply carefully'
);

export const qualifier = phraseDetector('qualifier', (forms, i) => {
  const form = forms[i]!;
  const next = forms[i + 1];
  const prev = forms[i - 1] ?? '';
  const after = forms[i + 2] ?? '';
  if (
    form === 'i' &&
    (next === 'think' || next === 'believe') &&
    !ruleThoughtObjects.has(after) &&
    // "It knows how I think" describes the thinking.
    !(!after && /^(?:how|what|why)$/u.test(prev))
  )
    return i + 1;
  if (
    ruleHedges.has(form) &&
    next === 'of' &&
    !ruleDeterminers.has(prev) &&
    after &&
    (isGradable(after) ||
      ruleAdverb(after) ||
      ruleBe.has(prev) ||
      rulePronouns.has(prev))
  )
    return i + 1;
  return -1;
});
