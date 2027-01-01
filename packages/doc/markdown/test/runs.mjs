// Runs comparisons with random input, with a seed of its own for each.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Chance, seed } from '../../../markdown/test/random.mjs';
import * as original from './original.mjs';
import { checked, fast } from './ours.mjs';

export const more = Number(process.env.TIMES ?? 1);

/** Compares many times, or TIMES times as often. A failure tells the seed that repeats it. */
export function runs(name, often, compare) {
  test(name, () => {
    for (let i = 0; i < often * more; i++) {
      const own = (seed + i * 7919) >>> 0;
      try {
        compare(new Chance(own), fast);
        // It does what native code does, and it is much slower.
        if (i % 10 === 0) compare(new Chance(own), checked);
      } catch (error) {
        const message = `Run it again with SEED=${own}\n${error.message}`;
        throw new Error(message, { cause: error });
      }
    }
  });
}

/** What ours gives for JSON, when the original's function with the same name gives the same. */
export function same(build, name, ...args) {
  const theirs = original[name](...args);
  const given = args.map((arg) =>
    arg && typeof arg === 'object' ? JSON.stringify(arg) : arg
  );
  const answer = build[name](...given);
  const isText = ['editItem', 'targetSource', 'write'].includes(name);
  const expected = isText ? theirs : JSON.parse(JSON.stringify(theirs ?? null));
  const call = `${name}(${given.map((x) => JSON.stringify(x)).join(', ')})`;
  assert.deepEqual(isText ? answer : JSON.parse(answer), expected, call);
  return theirs;
}
