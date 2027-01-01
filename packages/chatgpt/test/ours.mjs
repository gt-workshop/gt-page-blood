// Ours as the tests run it: its state, and a small app around it that does what it asks for. Each object is one run of
// the app.

/** What both pages say. A browser gets one of them at the end of a sign-in. */
export const ENDINGS = {
  connected: 'ChatGPT connected {nonce}',
  stopped: 'ChatGPT didn’t connect {nonce}',
};

/** Calls a function of Blood with the services that it needs. In which order it takes them is up to the compiler. */
export function call(f, given, services) {
  const names = /\(([^)]*)\)/.exec(String(f))[1].split(', ');
  return f(
    ...given,
    ...names.slice(given.length).map((name) => services[name])
  );
}

export class Ours {
  jobs = [];
  timers = new Map();
  /**
   * `blood` has `start`, `on`, `perform` and what the screens show. `isHeld` says for which jobs to wait, and `patience`
   * how long that may take.
   */
  constructor(blood, services, screen, { isHeld, patience }) {
    Object.assign(this, { blood, services, screen, isHeld, patience });
    this.state = call(blood.start, [], services);
    this.tell('Start');
  }
  /** Tells it something, and does all that comes of it but the visit, which the test makes, and what has to wait. */
  tell(msg) {
    this.#hear(msg);
    for (;;) {
      const next = this.jobs.find(
        (one) => one.job !== 'Visit' && !one.isStarted
      );
      if (!next) return;
      next.isStarted = true;
      this.#perform(next);
    }
  }
  #perform(one) {
    const isHeld = this.isHeld(one);
    const msg = call(this.blood.perform, [one.job, ENDINGS], this.services);
    if (isHeld) return void (one.lateAt = Date.now() + this.patience());
    this.jobs = this.jobs.filter((other) => other !== one);
    this.tell(msg);
  }
  /** Does a job again that had to wait for its answer. */
  letGo(kind) {
    this.#perform(this.jobs.find(({ job }) => job.$ === kind));
  }
  #hear(msg) {
    const asks = [];
    call(this.blood.on, [this.state, msg, asks], this.services);
    const answers = [];
    for (const ask of asks) {
      const name = ask.name ?? ask._0;
      if (ask.$ === 'DoAs' || ask.$ === 'Stop')
        this.jobs = this.jobs.filter((other) => other.name !== name);
      if (ask.$ === 'Do') this.jobs.push({ job: ask._0 });
      if (ask.$ === 'DoAs') this.jobs.push({ name, job: ask.job });
      if (ask.$ === 'After')
        this.timers.set(name, { at: Date.now() + ask.ms, msg: ask.msg });
      if (ask.$ === 'Forget') this.timers.delete(name);
      if (ask === 'Report' && this.screen.doc)
        answers.push({ $: 'Report', _0: this.screen.report() });
      if (ask.$ === 'Try')
        answers.push({
          $: 'Tried',
          id: ask.id,
          found: this.screen.tryOut(ask.trials),
        });
    }
    for (const answer of answers) this.#hear(answer);
  }
  /** The jobs that have waited for an answer for too long. */
  late = () => this.jobs.filter(({ lateAt }) => lateAt <= Date.now());
  /** When something happens by itself next. */
  due() {
    const timers = [...this.timers.values()].map(({ at }) => at);
    return Math.min(
      ...timers,
      ...this.jobs.map((one) => one.lateAt ?? Infinity)
    );
  }
  /** Lets the timers end whose time is over. */
  ring() {
    for (const [name, { at, msg }] of this.timers) {
      if (at > Date.now()) continue;
      this.timers.delete(name);
      this.tell(msg);
    }
  }
}
