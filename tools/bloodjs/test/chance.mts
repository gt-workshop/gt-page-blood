// Random numbers that a seed decides. Whoever changes how they are made changes what every seed stands for.

import { seedOr } from './seeds.mts';

/** Chance that can be repeated. `pick` takes one of a list, and `below` a whole number. */
export class Chance {
  /** It is a seed too, for everything that comes from here on. */
  state: number;
  constructor(seed = seedOr(1)) {
    this.state = seed >>> 0 || 1;
  }
  /** From 0 to 1, and never 1. */
  next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  }
  below(n: number): number {
    return Math.floor(this.next() * n);
  }
  /** Whether what happens in this share of all cases does. */
  is(share: number): boolean {
    return this.next() < share;
  }
  pick<T>(items: readonly T[]): T {
    return items[this.below(items.length)]!;
  }
  /** Up to `most` of what `make` makes, and mostly few. */
  some<T>(most: number, make: (_: unknown, i: number) => T): T[] {
    const count = Math.floor(this.next() * this.next() * (most + 1));
    return Array.from({ length: count }, make);
  }
}
