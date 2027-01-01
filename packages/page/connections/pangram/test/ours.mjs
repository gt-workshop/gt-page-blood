// Ours as somebody has it on their computer, with what a shell of the app does: it runs the jobs and the timers.
import { build } from '../../../../../tools/bloodjs/test/build.mjs';
import { Ours } from '../../../../pangram/test/ours.mjs';
import { call } from '../../../../pangram/test/servers.mjs';
import { plain } from '../../../test/html.mjs';
import { PERSON } from '../../../test/ours.mjs';
import { isOtherView, page, place } from './theirs.mjs';

/** What the work of the accounts needs from a computer, apart from requests. */
const NEEDS = `host.Secrets, host.Settings, host.Files, host.Browser, host.Visits, crypto.Crypto, chatgpt.Signatures,
        std.sys.Clock, std.sys.Random, std.tasks.Tasks`;

const { fast, folder } = await build(
  `
/// GT Page once its documents are there.
pub fn open(build: str) -> page.State needs { host.Settings } {
    let s = page.start(1440.0, false)
    page.connections.add(mut s, build)
    s.files.is_ready = true
    s
}
pub fn on(mut s: page.State, now: u64, move msg: page.Msg) -> view.Commands<page.Msg, page.Job> {
    let c = view.Commands<page.Msg, page.Job>.none()
    s.now = now
    page.on(mut s, move msg, mut c)
    c
}
/// Does a job until somebody stops it.
pub fn perform(job: js.Ref<page.connections.Job>, signal: js.Signal) -> page.Msg
    needs { ${NEEDS} } {
    race { work(job.take()), stopped(signal) }
}
fn work(move job: page.connections.Job) -> page.Msg
    needs { ${NEEDS} } {
    provide { host.web.Fetch, host.Clipboard.Brief, github.Session.Brief, github.Trees.Brief, library.Store.Brief([]) } { page.connections.perform(move job) }
}
fn stopped(signal: js.Signal) -> page.Msg needs { std.tasks.Tasks } {
    signal.wait()
    .Nothing
}
pub fn marks(s: page.State) -> Option<pangram.Marks> { if s.pangram is .Some(own) { own.marks() } else { .None } }
pub fn is_checking(s: page.State) -> bool { s.pangram is .Some(own) && own.is_checking() }
pub fn advice(c: Option<pangram.Confidence>) -> str { pangram.advice(c) }

fn shown(mut v: view.View<page.Msg>, s: page.State) {
    if s.pangram is .Some(own) { page.connections.pangram.button(mut v, own, s.files.is_ready) }
    page.connections.setups(mut v, s)
    page.connections.dialogs(mut v, s)
}
${PERSON}`,
  ['chatgpt', 'crypto', 'github', 'host', 'host.web', 'js', 'library', 'page', 'pangram', 'view'],
  { onlyFast: true }
);

/** What the original calls the reasons why a document can't be checked. */
const BARRIERS = { custom: 'CustomEditor', restricted: 'NoCopy' };
const pangram = (own) => ({ $: 'Pangram', _0: own });

export class OurComputer extends Ours {
  #clock;
  #running = new Map();
  #visits = 0;
  static async make(clock, line, keychain, bytes) {
    const ours = await super.make(fast, folder, keychain, {
      clock: clock.service,
      random: { bytes },
    });
    ours.#clock = clock;
    ours.asked = line.asked;
    return ours;
  }
  start(build) {
    this.state = call(fast.open, [`active:${build}`], this.services);
    this.#running.clear();
    this.timers = new Map();
    this.isRead = false;
    this.shown = undefined;
  }

  tell(msg) {
    const waiting = [msg];
    while (waiting.length) {
      const { now, work, late } = fast.on(
        this.state,
        this.#clock.now,
        waiting.shift()
      );
      for (const command of now) this.#obey(command, waiting);
      for (const job of work) this.#begin(job);
      waiting.push(...late);
    }
  }
  #obey({ $, _0, name = _0, ms, msg }, waiting) {
    if ($ === 'Next') waiting.push(_0);
    if ($ !== 'After' && $ !== 'Forget') return;
    clearTimeout(this.timers.get(name));
    if ($ === 'After')
      this.timers.set(
        name,
        setTimeout(() => this.tell(msg), ms)
      );
  }
  #begin({ $, _0, name = $ === 'Run' ? undefined : _0, job = _0 }) {
    this.#running.get(name)?.abort();
    this.#running.delete(name);
    if ($ === 'Stop' || job.$ !== 'Account') return;
    const stopper = new AbortController();
    if (name) this.#running.set(name, stopper);
    // The browser comes back when the person says so.
    if (job._0._0 === 'Visit') return;
    const given = [job._0, stopper.signal];
    void call(fast.perform, given, this.services).then((msg) => {
      if (!stopper.signal.aborted) this.tell(msg);
    });
  }

  visit({ query }) {
    const headers = [['host', '127.0.0.1:9465']];
    const path = '/pangram/callback';
    const visit = {
      id: ++this.#visits,
      method: 'GET',
      path,
      query,
      headers,
      body: '',
    };
    this.#running.delete('pangram visit');
    this.tell(pangram({ $: 'Done', _0: { $: 'Visited', _0: visit } }));
  }
  press(name) {
    const msg =
      name === 'Escape'
        ? fast.dismiss(this.state)
        : fast.press(this.state, name);
    if (msg) this.tell(msg);
    return !!msg;
  }
  open({ key, doc, barrier }) {
    const last = this.shown;
    this.shown = { key, barrier };
    this.tell(
      pangram({ $: 'Open', document: key, barrier: BARRIERS[barrier] })
    );
    if (!last || isOtherView(this.shown, last)) {
      this.#read(barrier === 'custom' ? undefined : doc, 0);
    } else if (this.isRead) this.#say();
  }
  edit({ doc, before }) {
    this.tell(pangram('Edit'));
    const isLarge = Math.abs(doc.content.size - before.content.size) >= 32;
    this.#read(doc, isLarge ? 0 : doc.content.size <= 50_000 ? 60 : 130);
  }
  /** Reads the text when the original does. */
  #read(doc, ms) {
    clearTimeout(this.reading);
    this.isRead = false;
    this.doc = doc;
    if (!doc) return;
    this.reading = setTimeout(() => {
      this.isRead = true;
      this.snapshot = page.project(doc);
      this.#say();
    }, ms);
  }
  #say() {
    const { text, opaque } = this.snapshot;
    const gaps = opaque.map(({ start, end }) => ({ from: start, to: end }));
    this.tell(pangram({ $: 'Read', text, gaps }));
  }

  html = () => plain(fast.html(this.state));
  controls = () => fast.controls(this.state);
  /** What the editor shows of the check, where it is in the document. */
  marks() {
    const marks = this.isRead && fast.marks(this.state);
    if (!marks) return undefined;
    const find = (places) =>
      page.externalFindings(
        this.snapshot,
        page.rule,
        places.map(({ from, to, confidence }) => ({
          type: page.rule.id,
          start: from,
          end: to,
          advice: fast.advice(confidence),
        }))
      );
    // Nothing is said in an empty document.
    const isChecking =
      fast.isChecking(this.state) && !!this.doc.textContent.trim();
    return {
      // As the editor puts them among the other notes.
      passages: find(marks.passages).sort(
        (a, b) => a.from - b.from || b.to - a.to
      ),
      waiting: isChecking ? find(marks.waiting ?? []).map(place) : [],
      isChecking,
    };
  }
}
