// The engine that the original runs rules in, as `rules.find` answers.
import { ruleErrors } from '../../../apps/page/src/remix/errors.ts';
import { createRuleEngine } from '../../../apps/page/src/remix/ruleEngine.ts';

const run = await createRuleEngine();
const name = (error) => {
  const key = Object.keys(ruleErrors).find((key) => ruleErrors[key] === error);
  return key[0].toUpperCase() + key.slice(1);
};
/** The time in which this thread computed, in milliseconds. */
export const computed = () => {
  const { user, system } = process.threadCpuUsage();
  return (user + system) / 1000;
};
/**
 * What a rule marks in a text, or the reason why it can't: `Syntax`, `Failed`, `Range`, `Limit` or `Input`. It stops a rule
 * by the clock, which only goes on here while it computes, however busy the computer is.
 */
export function original(source, text) {
  performance.now = computed;
  const { matches, error } = run({ source, text });
  delete performance.now;
  return matches ? { matches } : { trouble: name(error) };
}
