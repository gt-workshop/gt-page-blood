// The engine that the original runs rules in, as `rules.find` answers.
import { ruleErrors } from '../../../apps/page/src/remix/errors.ts';
import { createRuleEngine } from '../../../apps/page/src/remix/ruleEngine.ts';

const run = await createRuleEngine();
const name = (error) => {
  const key = Object.keys(ruleErrors).find((key) => ruleErrors[key] === error);
  return key[0].toUpperCase() + key.slice(1);
};
/** It gives a rule 150 ms. They pass with its steps here, or else a busy machine would stop rules that are fast. */
function steadily(run) {
  const { now } = performance;
  let steps = 0;
  performance.now = () => ++steps;
  try {
    return run();
  } finally {
    performance.now = now;
  }
}
/** What a rule marks in a text, or the reason why it can't: `Syntax`, `Failed`, `Range`, `Limit` or `Input`. */
export function original(source, text) {
  const { matches, error } = steadily(() => run({ source, text }));
  return matches ? { matches } : { trouble: name(error) };
}
