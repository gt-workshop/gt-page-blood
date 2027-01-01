// Chance for tests, which say with `seed` how to get the same again.
import { Chance } from '../../../tools/bloodjs/test/chance.mts';
import { seedOr } from '../../../tools/bloodjs/test/seeds.mts';

export const seed = seedOr(2);
let c = new Chance(seed);
/** Starts over with a seed of its own. */
export const startFrom = (own) => void (c = new Chance(own));

/** A whole number below `n`. */
export const below = (n) => c.below(n);
export const pick = (list) => c.pick(list);
/** One of the rare values about once in `n` times, and the usual one otherwise. */
export const rarely = (n, usual, rare) => (below(n) ? usual : pick(rare));
