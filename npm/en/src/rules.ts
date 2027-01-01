import { adverb } from './rules/adverb.js';
import { complex } from './rules/complex.js';
import { filler } from './rules/filler.js';
import { hiddenAction } from './rules/hiddenAction.js';
import { intensifier } from './rules/intensifier.js';
import { negativeOrIndirect } from './rules/negativeOrIndirect.js';
import { passive } from './rules/passive.js';
import { qualifier } from './rules/qualifier.js';
import { weakVerbUse } from './rules/weakVerbUse.js';
import { createPhrases, type DialectWording } from './rules/phrases.js';
import {
  runRules,
  type RuleSentence,
  type RuleDefinition,
} from './rules/run.js';

const definitions = {
  passive,
  hiddenAction,
  weakVerbUse,
  qualifier,
  filler,
  complex,
  negativeOrIndirect,
  intensifier,
  adverb,
};

export type RuleType = keyof typeof definitions;
/** Checks that run only when selected. Most adverbs are not a problem. */
type OptionalRule = 'adverb';

// Public matchers return qualified codes. The language compiler keeps the
// detectors private and shares one scan across the selected rules.
type Matchers = {
  readonly [K in RuleType]: (
    text: string,
    sentence: RuleSentence
  ) => { type: `english.${K}`; start: number; end: number }[];
};

/** Build the matchers for one dialect. Only the phrase lists differ. */
export function createRules(wording?: DialectWording) {
  const phrases = createPhrases(wording);
  const rules = Object.freeze(
    Object.fromEntries(
      Object.values(definitions).map(({ type, detect }) => {
        const checks = [{ type: `english.${type}` as const, detect }];
        return [
          type,
          (text: string, sentence: RuleSentence) =>
            runRules(text, sentence, checks, phrases),
        ];
      })
    )
  ) as Matchers;

  function isEnglishRule(name: string, rule: unknown): name is RuleType {
    return Object.hasOwn(rules, name) && rules[name as RuleType] === rule;
  }

  const { adverb: adverbMatcher, ...defaults } = rules;
  return {
    rules: Object.freeze(defaults) as Omit<Matchers, OptionalRule>,
    optionalRules: Object.freeze({ adverb: adverbMatcher }) as Pick<
      Matchers,
      OptionalRule
    >,
    // Extensions can mix original and custom rules even without compileRules.
    ruleNamespace(name: string, rule: unknown): 'english' | 'language' {
      return isEnglishRule(name, rule) ? 'english' : 'language';
    },
    compileRules(selected: ReadonlyMap<string, unknown>) {
      const checks: RuleDefinition<RuleType>[] = [];
      for (const [name, check] of selected) {
        if (!isEnglishRule(name, check)) return;
        checks.push(definitions[name]);
      }
      return (text: string, sentence: RuleSentence) =>
        runRules(text, sentence, checks, phrases);
    },
  };
}
