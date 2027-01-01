// Everything that is compared, and how one of them is run.
import * as checked from 'ours/checked';
import * as fast from 'ours/fast';
import { Chance } from './chance.mjs';
import { copy, paste } from './clipboard.mjs';
import { parse } from './html.mjs';
import { read } from './read.mjs';
import { styles } from './styles.mjs';
import { write } from './write.mjs';

const all = { styles, read, write, copy, paste, parse };

/**
 * Runs a check `often` times, each with a seed of its own. It gets chance, and a function that asks our code. Gives some
 * of the questions with their answers, for the native program, or says what went wrong.
 */
export function run(name, seed, often) {
  const asked = [];
  for (let i = 0; i < often; i++) {
    const own = (seed + i * 7919) >>> 0;
    // The checked build is much slower.
    const builds = i < often / 10 ? [fast, checked] : [fast];
    for (const ours of builds) {
      const ask = (question) => {
        const text = JSON.stringify(question);
        const answer = ours.answer(text);
        if (ours === checked) asked.push([text, answer]);
        return answer;
      };
      // Only the fast build counts characters as the original does.
      ask.countsBytes = ours === checked;
      try {
        all[name](new Chance(own), ask);
      } catch (error) {
        const build = ours === fast ? 'fast' : 'checked';
        return { wrong: `SEED=${own} (${build})\n${error.stack}`, done: i + 1 };
      }
    }
  }
  return { asked };
}

export { chrome } from './html.mjs';

/** What one question gives, for looking at it alone. */
export const ask = (question) => fast.answer(JSON.stringify(question));
