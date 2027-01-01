// Time for two versions of something that waits, so that a test decides how much of it passes.

/** Time for everything that uses `setTimeout` and `Date.now`, until `end` brings back the real one. */
export class Time {
  #real = { setTimeout, clearTimeout, now: Date.now };
  #timers = [];
  #count = 0;
  constructor(now = 1e9) {
    this.now = now;
    globalThis.setTimeout = (run, ms = 0) => {
      const timer = {
        at: this.now + Math.max(0, Math.round(ms)),
        id: ++this.#count,
        run,
      };
      this.#timers.push(timer);
      return timer;
    };
    globalThis.clearTimeout = (timer) => {
      this.#timers = this.#timers.filter((other) => other !== timer);
    };
    Date.now = () => this.now;
  }
  end() {
    Object.assign(globalThis, {
      setTimeout: this.#real.setTimeout,
      clearTimeout: this.#real.clearTimeout,
    });
    Date.now = this.#real.now;
  }
  /** Forgets all that waits. */
  clear() {
    this.#timers = [];
  }
  /** Lets everything happen that doesn't wait for a timer. */
  settle = () => new Promise((resolve) => setImmediate(resolve));
  /** Lets this much time pass, and calls `check` whenever something has happened in both worlds. */
  async pass(ms, check = () => {}) {
    const end = this.now + Math.round(ms);
    const next = () =>
      this.#timers.reduce(
        (first, timer) => (timer.at < first.at ? timer : first),
        { at: end + 1 }
      );
    for (let timer = next(); timer.at <= end; timer = next()) {
      this.now = Math.max(this.now, timer.at);
      clearTimeout(timer);
      timer.run();
      await this.settle();
      if (next().at > this.now) check();
    }
    this.now = end;
  }
}
