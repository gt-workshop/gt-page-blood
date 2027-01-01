import { Chance as Shared } from '../../../../../tools/bloodjs/test/chance.mts';

/** The chance of all tests, with a `some` of its own. */
export class Chance extends Shared {
  /** What `make` gives a few times, and seldom many times. */
  some(make, least = 0, more = 0.5) {
    const items = [];
    while (items.length < least || this.is(more)) items.push(make());
    return items;
  }
}
