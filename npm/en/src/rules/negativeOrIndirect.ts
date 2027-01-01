import { phraseDetector } from './phrases.js';
import { ruleAdjuncts, ruleTerms } from './words.js';

const ruleIndirect = ruleTerms(`
  impossible improbable inaccessible inaccurate inadequate inappropriate incorrect
  insignificant infrequent invalid invisible irrelevant uncommon unclear unexpected
  unheard unlikely unnecessary unreasonable unrelated unusual unimportant unknown
  untrue wrong dissimilar ineffective inconsistent
`);

export const negativeOrIndirect = phraseDetector(
  'negativeOrIndirect',
  (forms, i) => {
    const form = forms[i]!;
    if (form !== 'not' && !form.endsWith("n't")) return -1;
    let j = i + 1;
    if (forms[j] === 'be') j++;
    const next = forms[j];
    if (!next) return -1;
    if (ruleIndirect.has(next)) {
      // A contrast can rule out a noun: "required keys, not unexpected keys".
      const after = forms[j + 1];
      return form === 'not' &&
        i === 0 &&
        after &&
        !ruleAdjuncts.has(after) &&
        after !== 'to'
        ? -1
        : j;
    }
    return next === 'able' && forms[j + 1] === 'to' ? j + 1 : -1;
  }
);
