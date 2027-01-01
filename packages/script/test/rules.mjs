// The engine that the original runs rules in, and the world for ours. Both stop a rule by the time in which this thread
// computes, so that a busy computer changes nothing.
import { ruleErrors } from '../../../apps/page/src/remix/errors.ts';
import { createRuleEngine } from '../../../apps/page/src/remix/ruleEngine.ts';

const run = await createRuleEngine();
const names = new Map(
  Object.entries(ruleErrors).map(([name, text]) => [text, name])
);
/** A machine at GitHub computes a few times slower, so this clock is slower there too, for both engines. */
const SLOWER = process.env.CI ? 4 : 1;
/** Milliseconds */
const computed = () => {
  const { user, system } = process.threadCpuUsage();
  return (user + system) / 1000 / SLOWER;
};

/**
 * What a rule marks in a text, or why it can't: `Syntax`, `Failed`, `Range`, `Limit` or `Input`. It gets 150 milliseconds of
 * the clock.
 */
export function original(source, text, clock = computed) {
  performance.now = clock;
  const { matches, error } = run({ source, text });
  delete performance.now;
  if (matches) return { matches };
  const name = names.get(error);
  return { trouble: name[0].toUpperCase() + name.slice(1) };
}

/** The world of `script.machine` in a fast build. */
export const world = {
  now: () => computed() * 1e6,
  date: () => Date.now(),
  zone: (date) => -new Date(date).getTimezoneOffset(),
  chance: () => Math.random(),
};
