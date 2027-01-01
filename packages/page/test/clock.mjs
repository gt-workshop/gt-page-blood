// Time for the whole page in both versions, so that a test decides how much of it passes.
import { syncBuiltinESMExports } from 'node:module';
import timers from 'node:timers/promises';
import { Time } from '../../host/test/time.mjs';

const START = Date.UTC(new Date().getFullYear(), 5, 1);
/** How often to look whether something still goes on that doesn't wait for a timer. */
const ROUNDS = 3;
const next = setImmediate;

/** Time for everything in both versions, until the test is over. */
export class Clock extends Time {
  constructor(t) {
    super(START);
    const real = Date;
    globalThis.Date = dateOf(this);
    t.after(() => {
      globalThis.Date = real;
      this.end();
    });
    t.mock.method(performance, 'now', () => this.now);
    t.mock.method(timers, 'setTimeout', async (ms, value, options) => {
      await wait(ms, options?.signal);
      return value;
    });
    syncBuiltinESMExports();
    t.mock.method(AbortSignal, 'timeout', (ms) => {
      const controller = new AbortController();
      const late = new DOMException('Too late', 'TimeoutError');
      setTimeout(() => controller.abort(late), ms);
      return controller.signal;
    });
  }
  settle = async () => {
    for (let i = 0; i < ROUNDS; i++) await new Promise((done) => next(done));
  };
  /** What `std.sys.Clock` is for ours. */
  service = {
    now: () => (this.now - START) * 1e6 + 1e9,
    wall: () => ({ ns: BigInt(this.now) * 1_000_000n }),
    zoneOffset: ({ ns }) =>
      new Date(Number(ns) / 1e6).getTimezoneOffset() * -60,
    sleep() {},
  };
}
/** A `Date` that is made with the time of this clock, unless it is told which one. */
const dateOf = (clock) =>
  class extends Date {
    constructor(...parts) {
      super(...(parts.length ? parts : [clock.now]));
    }
    static now = () => clock.now;
  };
/** Waits for a while, or until somebody stops it. */
export function wait(ms, signal) {
  return new Promise((done, fail) => {
    signal?.throwIfAborted();
    const timer = setTimeout(done, ms);
    const stop = () => {
      clearTimeout(timer);
      fail(signal.reason);
    };
    signal?.addEventListener('abort', stop, { once: true });
  });
}
