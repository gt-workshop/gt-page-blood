// Random numbers that a seed decides.
import { Chance } from '../../../tools/bloodjs/test/chance.mts';
import { seedOr } from '../../../tools/bloodjs/test/seeds.mts';

export function random(seed) {
  const c = new Chance(seed);
  return {
    below: (n) => c.below(n),
    chance: (share) => c.is(share),
    pick: (list) => c.pick(list),
    /** Up to `most` of the list, where one can be there twice. */
    some: (list, most) =>
      Array.from({ length: list.length && c.below(most + 1) }, () =>
        c.pick(list)
      ),
  };
}

export const seed = seedOr(1);
