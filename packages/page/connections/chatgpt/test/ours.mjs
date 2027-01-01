// Ours as the tests run it: GT Page with the connection, and a small app around it that does what it asks for. Each object
// is one run of the app, whose window can be loaded again.
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from '../../../../../tools/bloodjs/test/build.mjs';
import { PERSON } from '../../../test/ours.mjs';

const { fast: blood, folder } = await build(
  `
/// GT Page in the app, when its documents are there.
pub fn start(build: str) -> page.State needs { host.Settings, chatgpt.Memory } {
    let s = page.start(1440.0, false)
    provide { pangram.Memory.Brief } { page.connections.add(mut s, build) }
    s.files.is_ready = true
    s
}
/// What an app knows that has just started.
pub fn nothing() -> chatgpt.Earlier { .{} }
pub fn on(mut s: page.State, move msg: chatgpt.Msg, mut asks: Vec<chatgpt.Ask>) needs { std.sys.Clock } {
    let was = s.chatgpt.take()
    let .Some(own) = move was else { return }
    own.on(move msg, mut asks)
    s.chatgpt = .Some(move own)
}
/// Does a job until somebody stops it.
pub fn perform(job: js.Ref<chatgpt.Job>, signal: js.Signal) -> chatgpt.Msg
    needs {
        host.Net, host.Secrets, host.Settings, host.Accounts, host.Files, host.Browser, host.Visits, crypto.Crypto, chatgpt.Signatures
        chatgpt.Memory, std.sys.Clock, std.sys.Random, std.tasks.Tasks
    } {
    race { chatgpt.perform(job.take(), { is_connected => site.answer_signin(.Chatgpt, is_connected) }), stopped(signal) }
}
fn stopped(signal: js.Signal) -> chatgpt.Msg needs { std.tasks.Tasks } {
    signal.wait()
    .Done(.Nothing)
}
pub fn card(s: page.State, mark: u32) -> Option<chatgpt.Card> { if s.chatgpt is .Some(own) { own.card(mark) } else { .None } }
pub fn text_of(why: chatgpt.Trouble) -> str { why.problem().text() }

/// What its window shows of the connection.
fn shown(mut v: view.View<page.Msg>, s: page.State) {
    if s.chatgpt is .Some(own) { page.connections.chatgpt.button(mut v, own, !s.is_opening()) }
    page.connections.setups(mut v, s)
    page.connections.dialogs(mut v, s)
}
${PERSON}`,
  ['chatgpt', 'crypto', 'host', 'js', 'page', 'pangram', 'site', 'view'],
  { onlyFast: true }
);
export { blood };

const { BloodError } = await import(
  pathToFileURL(join(folder, 'blood-runtime.js')).href
);
/** Fails as a service of ours does. */
export const fail = (type, value) => {
  throw new BloodError(type, value);
};

/** Calls a function of Blood with the services that it needs. In which order it takes them is up to the compiler. */
function call(f, given, services) {
  const names = /\(([^)]*)\)/.exec(String(f))[1].split(', ');
  return f(
    ...given,
    ...names.slice(given.length).map((name) => services[name])
  );
}

/** Does something whose pauses are over at once, because the original has waited for the same ones before. */
async function quickly(work) {
  const { setTimeout } = globalThis;
  globalThis.setTimeout = (done) => queueMicrotask(done);
  try {
    return await work();
  } finally {
    globalThis.setTimeout = setTimeout;
  }
}

/** The jobs that work on the account. Only one of them is done at a time, and to its end, whatever becomes of the window. */
const ON_ACCOUNT = ['Open', 'Begin', 'Save', 'Renew', 'SignOut'];

export class Ours {
  jobs = [];
  /** Those of a window that has gone, which still have to end. Nobody hears what comes of them. */
  orphans = [];
  timers = new Map();
  memory = blood.nothing();
  /**
   * `isLocked` says which jobs can't begin yet, `isHeld` which ones have to wait for an answer, and `patience` how long that
   * may take.
   */
  constructor(services, screen, build, { isLocked, isHeld, patience }) {
    Object.assign(this, { screen, build, isLocked, isHeld, patience });
    const memory = {
      earlier: () => structuredClone(this.memory),
      change: (how) => how(this.memory),
    };
    this.services = { ...services, memory };
    this.#open();
  }
  #open() {
    this.state = call(blood.start, [this.build], this.services);
  }
  /** Loads the window again. */
  reload() {
    this.orphans.push(
      ...this.jobs.filter(
        ({ job, isStarted }) => isStarted && ON_ACCOUNT.includes(job.$)
      )
    );
    this.jobs = [];
    this.timers.clear();
    this.#open();
    return this.tell('Start');
  }
  /** Tells it something, and does all that comes of it but the visit, which the test makes, and what has to wait. */
  async tell(msg) {
    this.#hear(msg);
    await this.#work();
  }
  async #work() {
    const canStart = ({ job, isStarted }) =>
      job !== 'Visit' &&
      !isStarted &&
      !(this.orphans.length && ON_ACCOUNT.includes(job.$));
    for (let next; (next = this.jobs.find(canStart)); ) {
      next.isStarted = true;
      await this.#perform(next);
    }
  }
  async #perform(one) {
    if (this.isLocked(one, this.memory)) return;
    const isHeld = this.isHeld(one);
    const isOrphan = this.orphans.includes(one);
    // Here one job comes after another anyway. An orphan was stopped long before, and that takes a few steps to arrive.
    let turns = isOrphan ? 50 : 0;
    const accounts = { take: () => (turns -= 1) < 0, leave() {} };
    const msg = await quickly(() => {
      const stopper = new AbortController();
      const given = [one.job, stopper.signal];
      const work = call(blood.perform, given, { ...this.services, accounts });
      if (isOrphan) stopper.abort();
      return work;
    });
    if (isHeld) return void (one.lateAt = Date.now() + this.patience());
    const isOther = (other) => other !== one;
    this.orphans = this.orphans.filter(isOther);
    this.jobs = this.jobs.filter(isOther);
    await (isOrphan ? this.#work() : this.tell(msg));
  }
  /** Does a job of one of these kinds, which had to wait. */
  letGo(...kinds) {
    return this.#perform(this.#all().find(({ job }) => kinds.includes(job.$)));
  }
  #all = () => [...this.orphans, ...this.jobs];
  #hear(msg) {
    const asks = [];
    call(blood.on, [this.state, msg, asks], this.services);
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
  html = () => blood.html(this.state);
  controls = () => blood.controls(this.state);
  press = (name) => this.#take(blood.press(this.state, name));
  pressKey = (name, key) => this.#take(blood.pressKey(this.state, name, key));
  dismiss = () => this.#take(blood.dismiss(this.state));
  #take = (msg) => msg?.$ === 'Chatgpt' && this.tell(msg._0);

  /** The jobs that have waited for an answer for too long. */
  late = () => this.#all().filter(({ lateAt }) => lateAt <= Date.now());
  /** When something happens by itself next. */
  due() {
    const timers = [...this.timers.values()].map(({ at }) => at);
    return Math.min(
      ...timers,
      ...this.#all().map((one) => one.lateAt ?? Infinity)
    );
  }
  /** Lets the timers end whose time is over. */
  async ring() {
    for (const [name, { at, msg }] of this.timers) {
      if (at > Date.now()) continue;
      this.timers.delete(name);
      await this.tell(msg);
    }
  }
}
