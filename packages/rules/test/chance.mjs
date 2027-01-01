// Random numbers that a seed decides.

/** A new seed for every run, unless `SEED` has one to repeat. */
export const seed = Number(
  process.env.SEED ?? Math.floor(Math.random() * 2 ** 32)
);

let state = seed >>> 0 || 1;
/** A whole number below `n`. */
export function below(n) {
  state = (state + 0x6d2b79f5) >>> 0;
  let t = Math.imul(state ^ (state >>> 15), state | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return Math.floor((((t ^ (t >>> 14)) >>> 0) / 2 ** 32) * n);
}
/** Whether what happens once in `n` times does. */
export const once = (n) => below(n) === 0;
export const pick = (list) => list[below(list.length)];
/** From one to `n` of what `make` makes. */
export const some = (n, make) => Array.from({ length: 1 + below(n) }, make);
