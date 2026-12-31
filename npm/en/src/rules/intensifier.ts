import { isDegree } from './degree.js';
import { phraseDetector } from './phrases.js';

export const intensifier = phraseDetector('intensifier', (forms, i) => {
  // Depth here specifies which nested values an operation reaches.
  if (
    forms[i] === 'deeply' &&
    /^(?:frozen|read-?only|immutable|nested|cloned|copied)$/u.test(
      forms[i + 1] ?? ''
    )
  )
    return -1;
  return isDegree(forms, i) ? i : -1;
});
