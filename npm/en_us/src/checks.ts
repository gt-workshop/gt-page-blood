// Internal entry for gt-grader/plugins, which bundles the matchers without
// segmentation or scoring. The package's public entry is index.ts.
import { createRules } from '../../en/src/rules.js';
import { americanWording } from './wording.js';

export { difficulty } from '../../en/src/difficulty.js';
export const rules: ReturnType<typeof createRules>['rules'] =
  createRules(americanWording).rules;
