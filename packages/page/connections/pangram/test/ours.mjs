// Ours as somebody has it on their computer, with what a shell of the app does: it runs the jobs and the timers.
import assert from 'node:assert/strict';
import { build } from '../../../../../tools/bloodjs/test/build.mjs';
import { marks } from '../../../../grading/test/marks.mjs';
import { steps } from '../../../../grading/test/steps.mjs';
import { Ours } from '../../../../pangram/test/ours.mjs';
import { call } from '../../../../pangram/test/servers.mjs';
import { plain } from '../../../test/html.mjs';
import { PERSON } from '../../../test/ours.mjs';

/** What the work of the accounts needs from a computer, apart from requests. */
const NEEDS = `host.Secrets, host.Settings, host.Accounts, host.Files, host.Browser, host.Visits, crypto.Crypto,
        chatgpt.Signatures, pangram.Memory, std.sys.Clock, std.sys.Random, std.tasks.Tasks`;

const { fast, folder } = await build(
  `
/// GT Page once its documents are there.
pub fn open(build: str) -> page.State needs { host.Settings, pangram.Memory } {
    let s = page.start(1440.0, false)
    s.add_rest(page.Parts { follow, ..page.parts() })
    provide { chatgpt.Memory.Brief } { page.connections.add(mut s, build) }
    s.own.add(page.own.parts())
    s.own.has_browser = true
    s.files.is_ready = true
    s
}
/// Puts a document into the library.
pub fn add(mut s: page.State, move id: str, content: str) -> () fails { json.Bad } {
    s.files.shelf.add(library.Entry.of(.{ id, content: json.parse(content)?, created_at: 0.0, updated_at: 0.0 }), "")
}
/// A document says whether it may be copied as soon as it is open, as those of Google Docs do. Here its title says it.
fn follow(mut s: page.State, at: page.Moment, mut c: view.Commands<page.Msg, page.Job>) {
    if at is .After { s.editor.can_copy = !(s.files.entry(s.files.active) is .Some(e) && e.document.title == PRIVATE) }
    (page.parts().follow)(mut s, at, mut c)
}
const PRIVATE: str = "private"
pub fn set_can_copy(mut s: page.State, id: str, can_copy: bool) {
    s.files.shelf.edit(s.files.place_of(id) ?? return) { mut e => e.document.title = if can_copy { "" } else { PRIVATE } }
}
/// From now on documents are shown by an editor of somebody's own, or by ours again.
pub fn change_editor(is_custom: bool) -> page.Msg {
    let own = library.OwnEditor { id: "own", js: "", css: "", is_current: true }
    .Own(.Editor { saved: if is_custom { .Some(own) } else { .None }, can_undo: false })
}
/// The edit of the document that these steps make.
pub fn edit(mut s: page.State, steps: str) -> page.Msg fails { json.Bad } {
    let was = std.mem.take(mut s.editor.open)
    let .Some(o) = move was else { return .Nothing }
    let tr = o.now.tr()
    for own in json.decode<Vec<json.Value>>(steps)? {
        let step = step_in(own, mut o.pool, tr.doc)?
        tr.step(mut o.pool, step) ?? fail json.Bad { wanted: "a step that fits" }
    }
    s.editor.open = .Some(move o)
    .Editor(.Edit(move tr))
}

pub fn on(mut s: page.State, now: u64, move msg: page.Msg) -> view.Commands<page.Msg, page.Job> {
    let c = view.Commands<page.Msg, page.Job>.none()
    s.now = now
    page.on(mut s, move msg, mut c)
    c
}
pub fn analyzer() -> grading.Analyzer { grading.Analyzer.new() }
pub fn grade(mut a: grading.Analyzer, move job: grading.Job) -> page.Msg { page.editor.writing.graded(a.perform(move job)) }
/// Does a job until somebody stops it.
pub fn perform(job: js.Ref<page.connections.Job>, signal: js.Signal) -> page.Msg
    needs { ${NEEDS} } {
    race { work(job.take()), stopped(signal) }
}
fn work(move job: page.connections.Job) -> page.Msg
    needs { ${NEEDS} } {
    // The jobs of ChatGPT and GitHub don't come here, but they are done by the same function.
    provide {
        host.web.Fetch, host.Clipboard.Brief, chatgpt.Memory.Brief, github.Session.Brief, github.Trees.Brief, library.Store.Brief([])
        library.files.Pictures.Given("")
    } {
        page.connections.perform(move job)
    }
}
fn stopped(signal: js.Signal) -> page.Msg needs { std.tasks.Tasks } {
    signal.wait()
    .Nothing
}

fn shown(mut v: view.View<page.Msg>, s: page.State) {
    if s.pangram is .Some(own) { page.connections.pangram.button(mut v, own, s.files.is_ready) }
    page.editor.notes.draw(mut v, s)
    page.connections.setups(mut v, s)
    page.connections.dialogs(mut v, s)
}
/// The grade in the bar, and its popup with all that was found.
pub fn grade_html(s: page.State) -> str { view.draw<page.Msg>({ mut v => page.editor.writing.bar(mut v, s) }).to_html() }
/// Opens the list of Pangram's passages there, or closes it.
pub fn expand() -> page.Msg { .Editor(.Writing(.Expand(page.editor.writing.PANGRAM))) }
pub fn marks(s: page.State) -> Vec<Mark> {
    if s.editor.open is .Some(o) { marks_in(s.editor.writing.checks, o.pool, o.now.doc) } else { [] }
}
${PERSON}${steps}${marks}`,
  [
    ...['chatgpt', 'crypto', 'doc', 'doc.decorations', 'github', 'grading'],
    ...['host', 'host.web', 'js', 'json', 'library', 'page', 'pangram', 'view'],
  ],
  { onlyFast: true }
);

export class OurComputer extends Ours {
  #clock;
  #running = new Map();
  #visits = 0;
  #analyzer = fast.analyzer();
  /** The documents that are in the library, and whether an editor of somebody's own shows them. */
  #library = new Set();
  #isCustom = false;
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
    super.start(`active:${build}`);
  }
  reload() {
    for (const stopper of this.#running.values()) stopper.abort();
    for (const timer of this.timers.values()) clearTimeout(timer);
    this.state = call(fast.open, [this.build], this.services);
    this.#running.clear();
    this.#library.clear();
    this.#isCustom = false;
    this.timers = new Map();
    this.tell({ $: 'Pangram', _0: 'Start' });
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
      for (const job of work) this.#begin(job, waiting);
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
  #begin({ $, _0, name = $ === 'Run' ? undefined : _0, job = _0 }, waiting) {
    this.#running.get(name)?.abort();
    this.#running.delete(name);
    if ($ === 'Stop') return;
    if (job.$ === 'Grade') waiting.push(fast.grade(this.#analyzer, job._0));
    if (job.$ !== 'Account') return;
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
    assert.ok(this.#running.delete('pangram visit'), 'somebody waits for it');
    const _0 = { $: 'Done', _0: { $: 'Visited', _0: visit } };
    this.tell({ $: 'Pangram', _0 });
  }
  press(name) {
    const msg =
      name === 'Escape'
        ? fast.dismiss(this.state)
        : fast.press(this.state, name);
    if (msg) this.tell(msg);
    return !!msg;
  }
  open({ key, doc, canCopy }, isCustom) {
    if (!this.#library.has(key)) fast.add(this.state, key, JSON.stringify(doc));
    this.#library.add(key);
    fast.setCanCopy(this.state, key, canCopy);
    if (isCustom !== this.#isCustom) this.tell(fast.changeEditor(isCustom));
    this.#isCustom = isCustom;
    this.tell({ $: 'Files', _0: { $: 'Open', _0: key } });
  }
  edit = ({ steps }) => this.tell(fast.edit(this.state, JSON.stringify(steps)));

  expand = () => this.tell(fast.expand());

  html = () => plain(fast.html(this.state) + fast.gradeHtml(this.state));
  marks = () => fast.marks(this.state);
}
