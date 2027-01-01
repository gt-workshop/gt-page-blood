// Ours as the tests run it: its state, and a small app around it that does what it asks for.
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { call } from './servers.mjs';

/** What both pages say. A browser gets one of them at the end of a sign-in. */
export const ENDINGS = {
  connected: 'Pangram connected {nonce}',
  stopped: 'Pangram didn’t connect {nonce}',
};

export class Ours {
  opened = [];
  pages = [];
  timers = new Map();
  /** What the app knows until it ends, and whether work on the account is under way. */
  #earlier;
  #isAtWork = false;
  /** `services` are the network, the clock and chance, and `blood` has `start`, `on`, `perform` and what the screens show. */
  static async make(blood, folder, keychain, services) {
    const ours = new this();
    const { BloodError } = await import(
      pathToFileURL(join(folder, 'blood-runtime.js')).href
    );
    const locked = () =>
      new BloodError('host.Locked', { detail: 'private-keychain' });
    const secrets = new Map();
    const settings = new Map();
    const read = (name) => {
      if (keychain.noReading) throw locked();
      return secrets.get(name);
    };
    ours.blood = blood;
    ours.secrets = secrets;
    ours.settings = settings;
    ours.services = {
      ...services,
      settings: {
        get: (name) => settings.get(name),
        set: (name, text) => void settings.set(name, text),
        remove: (name) => void settings.delete(name),
      },
      secrets: {
        get: read,
        getQuietly: read,
        set(name, text) {
          if (keychain.noWriting) throw locked();
          secrets.set(name, text);
        },
        remove: (name) => void secrets.delete(name),
      },
      memory: {
        earlier: () => ours.#earlier,
        keep: (now) => void (ours.#earlier = now),
        takeAccount: () => !ours.#isAtWork && (ours.#isAtWork = true),
        leaveAccount: () => void (ours.#isAtWork = false),
      },
      browser: { open: (url) => void ours.opened.push(url) },
      visits: {
        listen() {},
        next: () => assertNever('a visit'),
        answer: (_, page) =>
          void ours.pages.push({
            status: page.status,
            headers: Object.fromEntries(page.headers),
            body: page.body,
          }),
      },
    };
    return ours;
  }
  /** Starts this build of the app, which knows nothing of the time before. */
  start(build) {
    this.#earlier = undefined;
    this.build = build;
    this.reload();
  }
  /** Loads its window. */
  reload() {
    this.state = call(this.blood.start, [this.build], this.services);
    this.isExpecting = false;
    this.jobs = [];
    this.timers = new Map();
    this.hear('Start');
  }
  /** Tells it something, and does all that comes of it. */
  async tell(msg) {
    this.hear(msg);
    while (this.jobs.length) {
      const { job } = this.jobs.shift();
      this.hear(await call(this.blood.perform, [job, ENDINGS], this.services));
    }
  }
  /** A browser comes, which somebody has to wait for. */
  async visit(visit) {
    if (!this.isExpecting) assertNever('this visit');
    this.isExpecting = false;
    await this.tell({ $: 'Done', _0: { $: 'Visited', _0: visit } });
  }
  hear(msg) {
    const asks = [];
    call(this.blood.on, [this.state, msg, asks], this.services);
    for (const ask of asks) {
      const name = ask.name ?? ask._0;
      if (ask.$ === 'DoAs' || ask.$ === 'Stop')
        this.jobs = this.jobs.filter((other) => other.name !== name);
      if (ask.$ === 'Do') this.jobs.push({ job: ask._0 });
      if (ask.job === 'Visit') this.isExpecting = true;
      else if (ask.$ === 'DoAs') this.jobs.push({ name, job: ask.job });
      if (ask.$ === 'After')
        this.timers.set(name, {
          at: this.services.clock.now() + ask.ms * 1e6,
          msg: ask.msg,
        });
      if (ask.$ === 'Forget') this.timers.delete(name);
    }
  }
  /** Lets a timer end whose time is over. */
  async ring(name) {
    const timer = this.timers.get(name);
    if (!timer || timer.at > this.services.clock.now()) return;
    this.timers.delete(name);
    await this.tell(timer.msg);
  }
  kept() {
    const account = this.secrets.get('pangram');
    return {
      account: account && JSON.parse(account),
      name: this.settings.get('pangram-client'),
      build: this.settings.get('pangram-automatic'),
    };
  }
}
const assertNever = (what) => {
  throw new Error(`Nobody waits for ${what}`);
};
