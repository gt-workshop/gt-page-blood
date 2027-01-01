// Ours as the tests run it: GT Page with the connection, and a small app around it that does what it asks for. Each object
// is one run of the app.
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from '../../../../../tools/bloodjs/test/build.mjs';
import { PERSON } from '../../../test/ours.mjs';

const { fast: blood, folder } = await build(
  `
/// GT Page in the app, when its documents are there.
pub fn start() -> page.State needs { host.Settings } {
    let s = page.start(1440.0, false)
    provide { pangram.Memory.Brief } { page.connections.add(mut s, "x") }
    s.files.is_ready = true
    s
}
pub fn on(mut s: page.State, move msg: chatgpt.Msg, mut asks: Vec<chatgpt.Ask>) needs { std.sys.Clock } {
    let was = s.chatgpt.take()
    let .Some(own) = move was else { return }
    own.on(move msg, mut asks)
    s.chatgpt = .Some(move own)
}
pub fn perform(move job: chatgpt.Job) -> chatgpt.Msg
    needs {
        host.Net, host.Secrets, host.Settings, host.Files, host.Browser, host.Visits, crypto.Crypto, chatgpt.Signatures
        std.sys.Clock, std.sys.Random, std.tasks.Tasks
    } {
    chatgpt.perform(move job) { is_connected => site.answer_signin(.Chatgpt, is_connected) }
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
  ['chatgpt', 'crypto', 'host', 'page', 'pangram', 'site', 'view'],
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

export class Ours {
  jobs = [];
  timers = new Map();
  /**
   * `isLocked` says which jobs can't begin yet, `isHeld` which ones have to wait for an answer, and `patience` how long that
   * may take.
   */
  constructor(services, screen, { isLocked, isHeld, patience }) {
    Object.assign(this, { services, screen, isLocked, isHeld, patience });
    this.state = call(blood.start, [], services);
  }
  /** Tells it something, and does all that comes of it but the visit, which the test makes, and what has to wait. */
  async tell(msg) {
    this.#hear(msg);
    for (;;) {
      const next = this.jobs.find(
        (one) => one.job !== 'Visit' && !one.isStarted
      );
      if (!next) return;
      next.isStarted = true;
      await this.#perform(next);
    }
  }
  async #perform(one) {
    if (this.isLocked(one)) return;
    const isHeld = this.isHeld(one);
    const work = () => call(blood.perform, [one.job], this.services);
    const msg = await quickly(work);
    if (isHeld) return void (one.lateAt = Date.now() + this.patience());
    this.jobs = this.jobs.filter((other) => other !== one);
    await this.tell(msg);
  }
  /** Does a job of one of these kinds, which had to wait. */
  letGo(...kinds) {
    return this.#perform(this.jobs.find(({ job }) => kinds.includes(job.$)));
  }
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
  async ring() {
    for (const [name, { at, msg }] of this.timers) {
      if (at > Date.now()) continue;
      this.timers.delete(name);
      await this.tell(msg);
    }
  }
}
