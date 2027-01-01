// Internal entry for gt-grader/plugins, which bundles the matchers without
// segmentation or scoring. The package's public entry is index.ts.
import { createRules } from '../../en/src/rules.js';
import { americanWording } from './wording.js';

export { difficulty } from '../../en/src/difficulty.js';
type Rules = ReturnType<typeof createRules>;
const english = createRules(americanWording);
// Plugins can select any check, including those that are off by default.
export const rules: Rules['rules'] & Rules['optionalRules'] = {
  ...english.rules,
  ...english.optionalRules,
};
