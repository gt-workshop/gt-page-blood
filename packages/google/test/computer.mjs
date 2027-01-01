// The computer that our test programs run on: Google's own window, where the test answers for the person, the jobs that wait
// for that and for the network, and the timers.
import { LINE } from './line.mjs';

/** Google's window, the network and the room for copies, for a program of ours that runs in a test. */
export const COMPUTER = String.raw`
${LINE}
/// Google's own window, where the test answers for the person.
priv layer Window: google.SignIn needs { std.tasks.Tasks } {
    fn prepare() fails { google.Trouble } {}
    fn ask(move task: google.Task) -> google.Grant { granted(answer(asked(task))) }
    fn revoke(token: google.Token) fails { google.Trouble } { if !gives_back(token.reveal()) { fail .Revoke } }
}
priv fn answer(task: str) -> str needs { std.tasks.Tasks } { js.expr("globalThis.googleWindow.ask(#0)", wait: true) }
priv fn gives_back(token: str) -> bool needs { std.tasks.Tasks } { js.expr("globalThis.googleWindow.revoke(#0)", wait: true) }
fn asked(task: google.Task) -> str {
    let o = json.object()
    o.put("pick", json.boolean(task.pick))
    if task.only is .Some(id) { o.put("id", json.text(id)) }
    if task.token is .Some(token) { o.put("session", json.text(token.reveal())) }
    o.done().write()
}
fn granted(answer: str) -> google.Grant {
    let v = read(answer)
    google.Grant {
        token: if v.get("token") is .Some(own) { .Some(google.Token.new(own.as_str() ?? "", (value_of(v, "expires").as_f64() ?? 0.0))) } else { .None }
        file: value_of(v, "id").as_str()
        trouble: match text_of(v, "failure") { "auth" => .Some(.Auth), "load" => .Some(.Load), "file" => .Some(.File), "expired" => .Some(.Expired), "browser" => .Some(.Browser), "setup" => .Some(.Setup), _ => .None }
    }
}

/// Keeps nothing. The test says how long it takes and whether there is room.
priv layer Room: library.Store needs { std.tasks.Tasks } {
    fn list() -> Vec<library.Entry> fails { library.NotKept } { [] }
    fn read(_id: str) -> Option<library.Document> fails { library.NotKept } { .None }
    fn save(_document: library.Document) fails { library.NotKept } { if !has_room() { fail .Full } }
    fn remove(_id: str, _is_confirmed: bool, _other: Option<library.Document>) -> library.Removal fails { library.NotKept } { .Removed }
    fn versions(_id: str) -> Vec<library.Document> fails { library.NotKept } { [] }
    fn snapshot(_document: library.Document) -> bool fails { library.NotKept } { false }
}
priv fn has_room() -> bool needs { std.tasks.Tasks } { js.expr("globalThis.googleRoom()", wait: true) }

fn read(text: str) -> json.Value { json.parse(text) ?? json.null() }
fn value_of(v: json.Value, key: str) -> json.Value { v.get(key) ?? json.null() }
fn text_of(v: json.Value, key: str) -> str { value_of(v, key).as_str() ?? "" }
`;

/** What a program of ours tells the test about Google Docs. */
export const TOLD = String.raw`
/// All that a person can see of Google Docs, as the test writes the same about the original. Its document is in this pool.
fn told_all(s: google.State, p: doc.Pool, l: library.Links) -> json.Object {
    let o = json.object()
    put_page(mut o, s, p)
    o.put("connected", json.boolean(s.is_connected()))
    o.put("busy", json.boolean(s.is_busy()))
    o.put("signingIn", json.boolean(s.is_signing_in()))
    o.put("message", json.text(if s.notice() is .Some(n) { n.text() } else { "" }))
    o.put("error", json.boolean(s.has_error()))
    o.put("discarding", json.boolean(s.is_discarding()))
    let (discards, highlights) = (s.discards, s.highlights)
    o.put("counts", json.text("$discards $highlights"))
    o.put("guarded", json.boolean(s.holds_window()))
    o.put("dialog", if s.dialog() is .Some(d) { dialog(s, d) } else { json.null() })
    o.put("link", json.list([json.text(part) for part in link_parts(l)]))
    o
}
fn put_page(mut o: json.Object, s: google.State, p: doc.Pool) {
    let .Some(f) = s.session.file else { return }
    o.put("page", json.text(f.page_id()))
    o.put("title", json.text(f.document.title))
    o.put("content", p.to_json(f.content()))
    o.put("status", json.text(s.status().text()))
    o.put("readOnly", json.boolean(s.is_read_only()))
    o.put("comments", json.boolean(s.has_panel()))
    o.put("canComment", json.boolean(s.can_comment()))
    o.put("offers", json.boolean(s.offers_comment()))
    o.put("anchor", json.text(if s.chosen is .Some(own) { own.thread.clone() } else { "" }))
    let t = s.threads
    o.put("threads", json.text(if t.all is .Some(all) { std.text.join([told_thread(one) for one in all], " | ") } else { "none" }))
    o.put("targets", json.list([json.text(s.tab_of(one.post.id) ?? "") for one in t.all ?? []]))
    o.put("quotes", json.list([json.text(q.id) for q in s.quotes()]))
    o.put("unsent", json.boolean(t.is_unsent()))
    o.put("posting", json.boolean(t.posting is .Some(_)))
    o.put("problems", json.list([json.text(if why is .Some(own) { own.text() } else { "" }) for why in [t.unread, t.unsent]]))
    if s.composing() is .Some(c) {
        o.put("draft", json.text(c.draft.text))
        if s.has_panel() { o.put("canPost", json.boolean(c.can_post)) }
    }
}
fn told_thread(t: google.Thread) -> str {
    let parts: Vec<str> = [told_post(t.post), t.quote.clone(), if t.is_resolved { "true" } else { "false" }]
    for r in t.replies { parts.push(told_post(r)) }
    std.text.join(parts, " ")
}
fn told_post(p: google.Post) -> str { std.text.join([p.id.clone(), p.author.clone(), p.text.clone(), if p.is_mine { "true" } else { "false" }], " ") }
fn dialog(s: google.State, d: google.Dialog) -> json.Value {
    let o = json.object()
    let kind = match d.kind { .Settings => "settings", .New { .. } => "new", .Rename { .. } => "rename", .Recent { .. } => "recent" }
    o.put("kind", json.text(kind))
    o.put("problem", json.text(if d.problem is .Some(why) { why.text() } else { "" }))
    o.put("busy", json.boolean(d.is_busy))
    o.put("canSubmit", json.boolean(!d.is_busy && s.can_submit(d)))
    match d.kind {
        .Settings => ()
        .New { name, created } => { o.put("name", json.text(name)); o.put("created", json.boolean(created is .Some(_))) }
        .Rename { name, .. } => o.put("name", json.text(name))
        .Recent { files, chosen } => { o.put("name", json.text(chosen)); o.put("files", json.list([json.text(std.text.join([f.id.clone(), f.title.clone()], " ")) for f in files])) }
    }
    o.done()
}
/// What loads, what is asked with what it says went wrong before and whether it is at work, and what went wrong.
fn link_parts(l: library.Links) -> Vec<str> {
    let parts: Vec<str> = [l.loading(), l.problem.clone()]
    if l.prompt() is .Some((p, url)) {
        for part in [p.title, p.message, p.problem, if p.is_busy { p.pending.clone() } else { p.label.clone() }, p.view, url] { parts.push(part.clone()) }
    }
    parts
}
`;

/** Does what ours asks for. Each program has a `tell` that gets the message of a timer or a job. */
export class Computer {
  /** What came of it for the rest of GT Page, with the time. */
  log = [];
  #timers = new Map();
  /** The jobs that have a name. */
  #jobs = new Map();
  /** The tokens with the time that they were given until. */
  #ends = new Map();
  constructor(drive) {
    this.drive = drive;
    globalThis.googleRoom = () => drive.keep();
    globalThis.googleWindow = {
      revoke: (value) => drive.revoke({ value }),
      ask: (task) => this.#ask(JSON.parse(task)),
    };
  }
  end() {
    for (const timer of this.#timers.values()) clearTimeout(timer);
  }
  note = (...what) => this.log.push(JSON.stringify([Date.now(), ...what]));

  async #ask({ session: value, ...asked }) {
    const before = value && { value, expires: this.#ends.get(value) };
    const { id, session, failure } = await this.drive.ask({
      ...asked,
      session: before,
    });
    // What the page in the browser sends has to be right, which the layer of the app checks.
    const isOver = session && session.expires <= Date.now();
    // As soon as anything happens after that, ours says that the access has ended.
    if (session)
      this.after(session.expires, session.expires - Date.now(), () =>
        this.wake()
      );
    return JSON.stringify(
      isOver
        ? { failure: 'browser' }
        : { id, failure, token: session?.value, expires: session?.expires }
    );
  }
  /** Keeps what a job found out about the access. `done` is what Google Docs hears of it. */
  #keep(done) {
    const token = done?._0?.what?.grant?.token;
    if (token) this.#ends.set(token.secret(), token.until);
  }

  /** Does a job. Nobody does two with the same name. `perform` gives the message, and `done` what Google Docs hears in it. */
  async run(name, perform, done) {
    if (name) this.stop(name);
    const own = {};
    if (name) this.#jobs.set(name, own);
    const msg = await perform();
    if (name && this.#jobs.get(name) !== own) return;
    if (name) this.#jobs.delete(name);
    this.#keep(done(msg));
    this.tell(msg);
  }
  stop(name) {
    if (this.#jobs.delete(name)) this.drive.note('cancel', []);
  }
  after(name, ms, act) {
    this.forget(name);
    this.#timers.set(name, setTimeout(act, ms));
  }
  /** The same for the timer that saves, which comes after everything else that is due then, as the original's does. */
  afterAll(name, ms, act) {
    this.drive.time.last(() => this.after(name, ms, act));
  }
  forget(name) {
    clearTimeout(this.#timers.get(name));
    this.#timers.delete(name);
  }
}
