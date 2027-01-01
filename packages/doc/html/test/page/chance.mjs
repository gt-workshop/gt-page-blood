// Random numbers from a seed.

/** Chance that can be repeated. `pick` takes one of a list, and `below` a whole number. */
export class Chance {
  constructor(seed) {
    this.state = seed >>> 0 || 1;
  }
  next() {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  }
  below(n) {
    return Math.floor(this.next() * n);
  }
  is(share) {
    return this.next() < share;
  }
  pick(items) {
    return items[this.below(items.length)];
  }
  /** What `make` gives a few times, and seldom many times. */
  some(make, least = 0, more = 0.5) {
    const items = [];
    while (items.length < least || this.is(more)) items.push(make());
    return items;
  }
}
