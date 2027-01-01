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
  /** `services` are the network, the clock and chance, and `blood` has `start`, `on`, `perform` and what the screens show. */
  static async make(blood, folder, keychain, services) {
    const ours = new Ours();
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
  start(build) {
    this.state = call(this.blood.start, [build], this.services);
    this.jobs = [];
    this.timers = new Map();
  }
  /** Tells it something, and does all that comes of it but the visit, which the test makes. */
  async tell(msg) {
    this.hear(msg);
    for (;;) {
      const i = this.jobs.findIndex(({ job }) => job !== 'Visit');
      if (i < 0) return;
      const [{ job }] = this.jobs.splice(i, 1);
      this.hear(await call(this.blood.perform, [job, ENDINGS], this.services));
    }
  }
  hear(msg) {
    const asks = [];
    call(this.blood.on, [this.state, msg, asks], this.services);
    for (const ask of asks) {
      const name = ask.name ?? ask._0;
      if (ask.$ === 'DoAs' || ask.$ === 'Stop')
        this.jobs = this.jobs.filter((other) => other.name !== name);
      if (ask.$ === 'Do') this.jobs.push({ job: ask._0 });
      if (ask.$ === 'DoAs') this.jobs.push({ name, job: ask.job });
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
  throw new Error(`Nobody asks for ${what}`);
};
