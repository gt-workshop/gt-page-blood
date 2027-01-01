// Time for two versions of something that waits, so that a test decides how much of it passes.

/** Time for everything that uses `setTimeout` and `Date.now`, until `end` brings back the real one. */
export class Time {
  #real = {
    setTimeout,
    clearTimeout,
    now: Date.now,
    Temporal: globalThis.Temporal,
  };
  #timers = [];
  #count = 0;
  #comesLast = false;
  /** `turns` says how often everything gets a turn after something happened. React needs a few. */
  constructor(now = 1e9, turns = 1) {
    this.now = now;
    this.turns = turns;
    globalThis.setTimeout = (run, ms = 0) => {
      const timer = {
        at:
          this.now + Math.max(0, Math.round(ms)) + (this.#comesLast ? 0.5 : 0),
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
    // Blood's clock looks here first.
    globalThis.Temporal = undefined;
  }
  end() {
    const { now, ...real } = this.#real;
    Object.assign(globalThis, real);
    Date.now = now;
  }
  /** Forgets all that waits. */
  clear() {
    this.#timers = [];
  }
  /**
   * The timers that `set` sets come after all others that are due at the same moment. Otherwise those come first that were set
   * first, and the original sets the one for saving anew with every change of its state, whether it has to or not.
   */
  last(set) {
    const before = this.#comesLast;
    this.#comesLast = true;
    try {
      return set();
    } finally {
      this.#comesLast = before;
    }
  }
  /** Lets a session save last of all that is due at a moment. */
  saveLast(session) {
    const { autosave, subscribe } = session;
    session.autosave = () => {
      session.subscribe = (notify) => subscribe(() => this.last(notify));
      const stop = this.last(() => autosave.call(session));
      session.subscribe = subscribe;
      return stop;
    };
  }
  /** Lets everything happen that doesn't wait for a timer. */
  async settle() {
    for (let i = 0; i < this.turns; i++)
      await new Promise((resolve) => setImmediate(resolve));
  }
  /** Lets this much time pass, and waits for `check` whenever something has happened in both worlds. */
  async pass(ms, check = () => {}) {
    const end = this.now + Math.round(ms);
    const next = () =>
      this.#timers.reduce(
        (first, timer) => (timer.at < first.at ? timer : first),
        { at: end + 1 }
      );
    for (let timer = next(); timer.at < end + 1; timer = next()) {
      this.now = Math.max(this.now, Math.floor(timer.at));
      clearTimeout(timer);
      timer.run();
      await this.settle();
      if (next().at >= this.now + 1) await check();
    }
    this.now = end;
  }
}
