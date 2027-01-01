// The engine that the original runs rules in, as `rules.find` answers.
import { ruleErrors } from '../../../apps/page/src/remix/errors.ts';
import { createRuleEngine } from '../../../apps/page/src/remix/ruleEngine.ts';

const run = await createRuleEngine();
const name = (error) => {
  const key = Object.keys(ruleErrors).find((key) => ruleErrors[key] === error);
  return key[0].toUpperCase() + key.slice(1);
};
/** What a rule marks in a text, or the reason why it can't: `Syntax`, `Failed`, `Range`, `Limit` or `Input`. */
export function original(source, text) {
  const { matches, error } = run({ source, text });
  return matches ? { matches } : { trouble: name(error) };
}
