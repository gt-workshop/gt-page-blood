import { phraseDetector } from './phrases.js';
import { ruleAdjuncts, ruleBe, rulePronouns } from './words.js';

export const filler = phraseDetector('filler', (forms, i) => {
  const next = forms[i + 1];
  // "Literally" after a verb or object can specify the manner of an
  // action ("take those words literally"). It can also describe spelling.
  if (forms[i] === 'literally') {
    const prev = forms[i - 1];
    if (
      prev &&
      (!next || ruleAdjuncts.has(next)) &&
      !ruleBe.has(prev) &&
      !rulePronouns.has(prev)
    )
      return -1;
    return /^(?:written|quoted|printed|rendered|translated)$/u.test(next ?? '')
      ? -1
      : i;
  }
  return forms[i] === 'just' &&
    (next === 'want' || next === 'wanted' || next === 'think')
    ? i
    : -1;
});
