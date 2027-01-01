// Ours as somebody has it on their computer, with what a shell of the app does: it runs the jobs and the timers.
import { globSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from '../../../../tools/bloodjs/test/build.mjs';
import { plain } from '../../test/html.mjs';
import { PERSON } from '../../test/ours.mjs';
import { byId, settingsIn } from './theirs.mjs';
import { around } from './world.mjs';

const { fast: blood, folder } = await build(
  `
/// GT Page as an app with this GitHub App starts it.
pub fn open(app: str) -> page.State needs { host.Settings } {
    let s = page.start(1440.0, false)
    provide { chatgpt.Memory.Brief, pangram.Memory.Brief } { page.connections.add(mut s, "x") }
    page.github.use_app(mut s, app)
    s
}
pub fn on(mut s: page.State, now: u64, move msg: page.Msg) -> view.Commands<page.Msg, page.Job> {
    let c = view.Commands<page.Msg, page.Job>.none()
    s.now = now
    page.on(mut s, move msg, mut c)
    c
}

// What somebody does in the document on the screen. The page looks at everything afterwards, as it does after a message.

pub fn paste(mut s: page.State, now: u64, url: str) -> Option<view.Commands<page.Msg, page.Job>> {
    let c = view.Commands<page.Msg, page.Job>.none()
    s.now = now
    if !page.links.paste(mut s, url, .Nothing, mut c) { return .None }
    page.on(mut s, .Nothing, mut c)
    .Some(c)
}
pub fn follow(mut s: page.State, now: u64, href: str) -> view.Commands<page.Msg, page.Job> {
    let c = view.Commands<page.Msg, page.Job>.none()
    s.now = now
    if page.links.can_follow(s) { page.links.go(mut s, href, mut c) }
    page.on(mut s, .Nothing, mut c)
    c
}
pub fn edit(mut s: page.State, now: u64, content: str) -> view.Commands<page.Msg, page.Job> {
    let c = view.Commands<page.Msg, page.Job>.none()
    s.now = now
    let id = s.files.active.clone()
    page.files.change(mut s, id, mut c) { mut d => d.write(json.parse(content) ?? json.null()) }
    page.on(mut s, .Nothing, mut c)
    c
}

// Documents as they are kept.

pub fn text_of(d: library.Document) -> str { library.Document.to_json(d).write() }
pub fn document_of(text: str) -> library.Document fails { json.Bad, library.Unreadable } { library.read_document(json.parse(text)?)? }
pub fn entry_of(text: str) -> library.Entry fails { json.Bad, library.Unreadable } { library.Entry.of(document_of(text)?) }

pub struct Work { pub job: js.Ref<page.Job>, pub signal: js.Signal }
/// What the app has for one run of GT Page. It does a job until somebody stops it.
pub fn shell() -> js.Fn<fn(Work) -> js.Promise<page.Msg>>
    needs { crypto.Crypto, host.Browser, host.Clipboard, host.Settings, library.Store, std.sys.Clock, std.sys.Random, std.tasks.Tasks } {
    provide {
        host.web.Fetch, host.Secrets.Brief, host.Accounts.Brief, host.Files.Brief, host.Window.Brief, chatgpt.Memory.Brief, pangram.Memory.Brief
        page.Shell.None, Nobody, github.Session.Brief, github.Trees.Brief, highlight.Painter.Blank, view.Files.Bare
        library.files.Pictures.Given("<svg/>")
    } {
        provide { library.Downloads.Relayed } { js.answer_later({ w => race { perform(w.job.take()), stopped(w.signal) } }) }
    }
}
fn perform(move job: page.Job) -> page.Msg
    needs {
        crypto.Crypto, chatgpt.Memory, chatgpt.Signatures, github.Session, github.Trees, highlight.Painter
        host.Net, host.Secrets, host.Settings, host.Accounts, host.Files, host.Browser, host.Visits, host.Clipboard, host.Window
        library.Downloads, library.Store, library.files.Pictures, page.Shell, pangram.Memory, view.Files
        std.sys.Clock, std.sys.Random, std.tasks.Tasks
    } {
    match move job {
        .Account(own) => page.connections.perform(move own)
        other => page.perform(move other)
    }
}
/// Nobody comes back from a browser to one of the other accounts.
priv layer Nobody: host.Visits, chatgpt.Signatures {
    fn listen() {}
    fn next(_paths: Vec<str>) -> host.Visit { host.Visit { id: 0, path: "", query: "" } }
    fn answer(_visit: u32, move _page: host.Page) {}
    fn is_signed(_key: chatgpt.RsaKey, _message: [u8], _signature: [u8]) -> bool { false }
}
fn stopped(signal: js.Signal) -> page.Msg needs { std.tasks.Tasks } {
    signal.wait()
    .Nothing
}

fn shown(mut v: view.View<page.Msg>, s: page.State) { page.draw(s, mut v) }
${PERSON}`,
  [
    ...['chatgpt', 'crypto', 'github', 'highlight', 'host', 'host.web', 'js'],
    ...['json', 'library', 'library.files', 'page', 'pangram', 'view'],
  ],
  { onlyFast: true }
);
// What a page loads later is there from the start, because files come in their own time.
for (const path of globSync('**/*-later.js', { cwd: folder }))
  await import(pathToFileURL(join(folder, path)).href);

/** Calls a function of Blood with the services that it needs. In which order it takes them is up to the compiler. */
function call(f, given, services) {
  const names = /\(([^)]*)\)/.exec(String(f))[1].split(', ');
  return f(
    ...given,
    ...names.slice(given.length).map((name) => services[name])
  );
}

export class OurComputer {
  opened = [];
  copied = [];
  settings = new Map();
  #kept;
  #running = new Map();
  #timers = new Map();
  constructor(app, clock, github, names, documents) {
    const { settings } = this;
    const kept = new Map(documents.map((one) => [one.id, JSON.stringify(one)]));
    const moment = (text) => JSON.parse(text).updatedAt;
    this.app = app;
    this.clock = clock;
    this.github = github;
    this.#kept = kept;
    this.services = {
      clock: clock.service,
      random: { bytes: () => names.next() },
      tasks: {},
      // Nobody signs in with the other accounts.
      crypto: {},
      browser: { open: (url) => void this.opened.push(url) },
      clipboard: {
        write: (clip) => void this.copied.push(clip.text),
        begin: () => 0,
        finish: (_, clip) => void this.copied.push(clip.text),
      },
      settings: {
        get: (name) => settings.get(name),
        set: (name, text) => void settings.set(name, text),
        remove: (name) => void settings.delete(name),
      },
      store: {
        list: () =>
          [...kept.values()]
            .sort((a, b) => moment(b) - moment(a))
            .map(blood.entryOf),
        read: (id) => kept.has(id) && blood.documentOf(kept.get(id)),
        save: (one) => void kept.set(one.id, blood.textOf(one)),
        remove(id, _, other) {
          if (other) kept.set(other.id, blood.textOf(other));
          kept.delete(id);
          return 'Removed';
        },
        versions: () => [],
        snapshot: () => false,
      },
    };
  }
  start() {
    this.end();
    this.run = {};
    this.shell = call(blood.shell, [], this.services);
    this.state = call(blood.open, [this.app], this.services);
    this.#tell('Start');
  }

  end() {
    for (const stopper of this.#running.values()) stopper.abort();
    for (const timer of this.#timers.values()) clearTimeout(timer);
    this.#running.clear();
    this.#timers.clear();
  }

  #tell(msg) {
    this.#obey(blood.on(this.state, this.clock.now, msg));
  }
  #obey({ now, work, late }) {
    const next = [];
    for (const command of now) this.#change(command, next);
    for (const one of work) this.#begin(one);
    for (const msg of [...next, ...late]) this.#tell(msg);
  }
  #change({ $, _0, name = _0, ms, msg }, next) {
    if ($ === 'Next') next.push(_0);
    if ($ !== 'After' && $ !== 'Forget') return;
    clearTimeout(this.#timers.get(name));
    if ($ !== 'After') return;
    this.#timers.set(
      name,
      setTimeout(() => this.#tell(msg), ms)
    );
  }
  #begin({ $, _0, name = $ === 'Run' ? undefined : _0, job = _0 }) {
    this.#running.get(name)?.abort();
    this.#running.delete(name);
    if ($ === 'Stop') return;
    if (job.$ === 'LinkAddress' && job._0.$ === 'Visit') {
      this.opened.push(job._0._0);
      return;
    }
    const stopper = new AbortController();
    if (name) this.#running.set(name, stopper);
    const { run } = this;
    void this.shell({ job, signal: stopper.signal }).then((msg) => {
      if (!stopper.signal.aborted && run === this.run) this.#tell(msg);
    });
  }

  html = () => plain(around(blood.html(this.state)));
  controls = () => blood.controls(this.state);
  fields = () => blood.fields(this.state);
  press(name) {
    if (name === 'Escape') return this.#hear(blood.dismiss(this.state));
    const msg = blood.press(this.state, name);
    this.#hear(blood.leave(this.state, name));
    return this.#hear(msg);
  }
  write = (name, text) => this.#hear(blood.write(this.state, name, text));
  pressKey = (name, key) => this.#hear(blood.pressKey(this.state, name, key));
  #hear(msg) {
    if (msg) this.#tell(msg);
    return !!msg;
  }
  enter = () => void this.#hear(blood.leave(this.state, ''));
  focus = () => this.#tell({ $: 'Github', _0: 'Focus' });
  paste(url) {
    const asked = blood.paste(this.state, this.clock.now, url);
    if (asked) this.#obey(asked);
    return !!asked;
  }
  follow = (href) => this.#obey(blood.follow(this.state, this.clock.now, href));
  edit = (content) =>
    this.#obey(blood.edit(this.state, this.clock.now, JSON.stringify(content)));
  kept = () =>
    [...this.#kept.values()].map((one) => JSON.parse(one)).sort(byId);
  saved = () => settingsIn(this.settings, '');
}
