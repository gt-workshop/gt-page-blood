// Random numbers that a seed decides.
export function random(seed) {
  let state = (seed % 2147483646) + 1;
  const next = () => (state = (state * 48271) % 2147483647) / 2147483647;
  const below = (n) => Math.floor(next() * n);
  return {
    below,
    chance: (part) => next() < part,
    pick: (list) => list[below(list.length)],
    /** Up to `most` of the list, where one can be there twice. */
    some: (list, most) =>
      Array.from(
        { length: list.length && below(most + 1) },
        () => list[below(list.length)]
      ),
  };
}

/** A new seed on each run, unless `SEED` has one to repeat. */
export const seed = Number(process.env.SEED ?? Date.now() % 1_000_000_000);
