import { phraseDetector } from './phrases.js';
import { ruleTerms } from './words.js';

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
    if (ruleIndirect.has(next)) return j;
    return next === 'able' && forms[j + 1] === 'to' ? j + 1 : -1;
  }
);
