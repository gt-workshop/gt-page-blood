// Chance for tests, which say with `seed` how to get the same again.
import { seedOr } from '../../../tools/bloodjs/test/seeds.mts';

export const seed = seedOr(1);
let state = seed || 1;
/** The seed for everything that comes from here on. */
export const seedNow = () => state;

/** A whole number below `n`. */
export function below(n) {
  state = (state * 48271) % 2147483647;
  return state % n;
}
export const pick = (list) => list[below(list.length)];
/** One of the rare values about once in `n` times, and the usual one otherwise. */
export const rarely = (n, usual, rare) => (below(n) ? usual : pick(rare));
