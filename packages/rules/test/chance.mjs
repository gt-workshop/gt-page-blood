// Random numbers that a seed decides.

import { Chance } from '../../../tools/bloodjs/test/chance.mts';
import { seedOr } from '../../../tools/bloodjs/test/seeds.mts';

export const seed = seedOr(1);
const c = new Chance(seed);
/** A whole number below `n`. */
export const below = (n) => c.below(n);
/** Whether what happens once in `n` times does. */
export const once = (n) => below(n) === 0;
export const pick = (list) => c.pick(list);
/** From one to `n` of what `make` makes. */
export const some = (n, make) => Array.from({ length: 1 + below(n) }, make);
