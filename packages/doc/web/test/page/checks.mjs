// Random checks in a page, by their names.
import { Chance } from '../../../test/random.mjs';
import { coords } from './coords.mjs';
import { draw } from './draw.mjs';
import { edges } from './edges.mjs';

const checks = { draw, coords, edges };

/** Runs a check with each of these seeds, and says what went wrong. */
export function run(name, seeds) {
  const root = document.body.appendChild(document.createElement('div'));
  for (const [i, own] of seeds.entries()) {
    const story = [];
    root.textContent = '';
    try {
      checks[name](new Chance(own), root, story);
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
  return { done: seeds.length };
}
