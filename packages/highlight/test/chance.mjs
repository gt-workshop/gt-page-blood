// Random numbers that a seed decides.

/** A new seed for every run, unless `SEED` has one to repeat. */
export const seed = Number(
  process.env.SEED ?? Math.floor(Math.random() * 1_000_000_000)
);

/**
 * The generator is Chris Doty-Humphrey's sfc32. It has 128 bits of state: with 32 bits all runs take their numbers from one
 * row of four billion, and some thousand runs have seen all of it.
 */
export class Chance {
  #state = [0x9e3779b9, 0x243f6a88, 0xb7e15162, 1];
  constructor(...seeds) {
    for (const seed of seeds) {
      this.#state[0] ^= seed;
      // Seeds that are close to each other have to give other numbers from the first one on.
      for (let i = 0; i < 15; i++) this.#next();
    }
  }
  #next() {
    const [a, b, c, count] = this.#state;
    const sum = (a + b + count) | 0;
    this.#state[0] = b ^ (b >>> 9);
    this.#state[1] = (c + (c << 3)) | 0;
    this.#state[2] = (((c << 21) | (c >>> 11)) + sum) | 0;
    this.#state[3] = (count + 1) | 0;
    return sum >>> 0;
  }
  /** A whole number below `n`. */
  below(n) {
    return this.#next() % n;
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
