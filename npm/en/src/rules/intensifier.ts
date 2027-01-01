import { isDegree } from './degree.js';
import { phraseDetector } from './phrases.js';

export const intensifier = phraseDetector('intensifier', (forms, i) =>
  isDegree(forms, i) ? i : -1
);
