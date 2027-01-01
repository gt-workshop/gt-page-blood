// Random numbers that a seed decides.

/** A new seed for every run, unless `SEED` has one to repeat. */
export const seed = Number(
  process.env.SEED ?? Math.floor(Math.random() * 1_000_000_000)
);

export class Chance {
  #state;
  constructor(...seeds) {
    // Seeds that are close to each other have to give other numbers from the first one on.
    let state = 0x9e3779b9;
    for (const seed of seeds) {
      state = Math.imul(state ^ seed, 0x85ebca6b);
      state ^= state >>> 13;
    }
    this.#state = state >>> 0 || 1;
  }
  /** A whole number below `n`. */
  below(n) {
    let x = this.#state;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.#state = x >>> 0;
    return this.#state % n;
  }
  /** Whether what happens once in `n` times does. */
  once(n) {
    return this.below(n) === 0;
  }
  pick(list) {
    return list[this.below(list.length)];
  }
  /** As many as `n` or fewer, and at least one, each made by `make`. */
  some(n, make) {
    return Array.from({ length: 1 + this.below(n) }, make);
  }
  shuffled(list) {
    const out = [...list];
    for (let i = out.length - 1; i > 0; i--) {
      const k = this.below(i + 1);
      [out[i], out[k]] = [out[k], out[i]];
    }
    return out;
  }
}
