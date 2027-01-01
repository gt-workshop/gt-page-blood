// Ours as the tests run it: GT Page with the connection, and a small app around it that does what it asks for. Each object
// is one run of the app.
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from '../../../../../tools/bloodjs/test/build.mjs';

const { fast: blood, folder } = await build(
  String.raw`
/// GT Page in the app, when its documents are there.
pub fn start() -> page.State needs { host.Settings } {
    let s = page.start(1440.0, false)
    page.connections.add(mut s, "x")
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
    needs { host.Net, host.Secrets, host.Settings, host.Files, host.Browser, host.Visits, crypto.Crypto, chatgpt.Signatures, std.sys.Clock, std.sys.Random } {
    chatgpt.perform(move job) { is_connected => site.answer_signin(.Chatgpt, is_connected) }
}
pub fn card(s: page.State, mark: u32) -> Option<chatgpt.Card> { if s.chatgpt is .Some(own) { own.card(mark) } else { .None } }
pub fn text_of(why: chatgpt.Trouble) -> str { why.problem().text() }

/// What its window shows of the connection.
fn show(s: page.State, mut v: view.View<page.Msg>) {
    if s.chatgpt is .Some(own) { page.connections.chatgpt.button(mut v, own, s.files.is_ready) }
    page.connections.setups(mut v, s)
    page.connections.dialogs(mut v, s)
}
fn drawn(s: page.State) -> view.Tree { view.draw<page.Msg>({ mut v => show(s, mut v) }) }
pub fn html(s: page.State) -> str { drawn(s).to_html() }

/// What comes of a click on the button, field or link with this number, as a browser does it.
pub fn click(s: page.State, number: u64) -> Option<chatgpt.Msg> {
    let t = drawn(s)
    let controls = [i.to_u32() for i in 0..t.nodes.len() if t.nodes[i].tag is .Button | .Input | .A]
    let at = controls[number]
    let is_on = t.attr(at, .Checked) == .Some("true")
    if t.attr(at, .Disabled) is .Some(_) { return .None }
    match t.attr(at, .Type) ?? "" {
        "checkbox" => hear(s, t, at, .Change, .On(!is_on))
        "radio" => if is_on { .None } else { hear(s, t, at, .Change, .Plain) }
        "submit" => hear(s, t, form_around(t, at), .Submit, .Plain)
        _ => hear(s, t, at, .Click, .Plain)
    }
}
fn form_around(t: view.Tree, at: u32) -> u32 {
    let form = at
    while t.nodes[form.to_u64()].tag != .Form { form = t.nodes[form.to_u64()].parent }
    form
}
/// What comes of Escape in the dialog, or else on the first button.
pub fn escape(s: page.State) -> Option<chatgpt.Msg> {
    let t = drawn(s)
    if t.nodes.find_index({ n => n.tag == .Dialog }) is .Some(i) { return hear(s, t, i.to_u32(), .Dismiss, .Plain) }
    let i = t.nodes.find_index({ n => n.tag == .Button }) ?? return .None
    hear(s, t, i.to_u32(), .KeyDown, .Key(view.Key { key: "Escape" }))
}
fn hear(s: page.State, t: view.Tree, at: u32, kind: view.Event.Kind, move event: view.Event) -> Option<chatgpt.Msg> {
    let n = t.nodes[at.to_u64()]
    let listener = for i in n.hears_from..n.hears_to { if t.hears[i.to_u64()] == kind { break i } } else { return .None }
    let heard = view.hear<page.Msg>(listener, move event) { mut v => show(s, mut v) }
    match move heard.sent { .Some(.Chatgpt(own)) => .Some(own), _ => .None }
}`,
  ['chatgpt', 'crypto', 'host', 'page', 'site', 'view'],
  { onlyFast: true }
);
export { blood };
globalThis.IS_APP = true;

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

export class Ours {
  jobs = [];
  timers = new Map();
  /** `isHeld` says for which jobs to wait, and `patience` how long that may take. */
  constructor(services, screen, { isHeld, patience }) {
    Object.assign(this, { services, screen, isHeld, patience });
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
    const msg = call(blood.perform, [one.job], this.services);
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
  /** Somebody uses the control with this number. */
  click = (at) => this.#take(blood.click(this.state, at));
  escape = () => this.#take(blood.escape(this.state));
  #take = (msg) => msg && this.tell(msg);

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
