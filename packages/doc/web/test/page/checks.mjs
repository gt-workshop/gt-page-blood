// Random checks in a page, by their names.
import { Chance } from '../../../test/random.mjs';
import { coords } from './coords.mjs';
import { draw } from './draw.mjs';
import { edges } from './edges.mjs';
import { far } from './far.mjs';

const checks = { draw, coords, edges, far };
/** What went wrong in something that the browser has called, where no check can catch it. */
const unheard = [];
addEventListener('error', ({ error, message }) =>
  // Browsers say this when a size changes once more while they tell of others.
  message.startsWith('ResizeObserver loop')
    ? null
    : unheard.push(error ?? new Error(message))
);

/** Runs a check `often` times, each with a seed of its own, and says what went wrong. */
export async function run(name, seed, often) {
  const root = document.body.appendChild(document.createElement('div'));
  for (let i = 0; i < often; i++) {
    const own = (seed + i * 7919) >>> 0;
    const story = [];
    root.textContent = '';
    try {
      await checks[name](new Chance(own), root, story);
      if (unheard.length) throw unheard[0];
    } catch (error) {
      const told = story
        .slice(-2)
        .map((part) => JSON.stringify(part))
        .join('\n');
      // Only Chrome begins it with what was wrong.
      const stack = error.stack.replace(`${error}\n`, '');
      return {
        done: i,
        wrong: `SEED=${own}\n${error}\n${stack}\n${told}\n${root.innerHTML}`,
      };
    }
  }
  return { done: often };
}
