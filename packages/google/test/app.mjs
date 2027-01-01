// All of our Google Docs as a program for tests: the account, the document that is open, its comments and its dialogs. The
// person's answers at Google and the connection come from the test.
import { build } from '../../../tools/bloodjs/test/build.mjs';
import { LINE } from './line.mjs';

const source = String.raw`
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
        token: if v.get("token") is .Some(own) { .Some(google.Token.new(own.as_str() ?? "", (at(v, "expires").as_f64() ?? 0.0))) } else { .None }
        file: at(v, "id").as_str()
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

pub struct App {
    pool: doc.Pool
    state: google.State
    links: library.Links
    asks: Vec<google.Ask> = []
    is_covered: bool = false
}
pub fn start(can_sign_in: bool) -> App { App { pool: doc.Pool.new(), state: google.State.start(can_sign_in), links: library.Links {} } }
pub fn tell(mut a: App, move msg: google.Msg, now: f64) {
    if msg is .Covered(is_covered) { a.is_covered = is_covered }
    a.state.on(mut a.pool, move msg, now, mut a.asks)
    let acts = a.links.watch(opened(a))
    follow_links(mut a, move acts, now)
}
pub fn next_ask(mut a: App) -> Option<google.Ask> { a.asks.try_remove(0) }
/// The person's text, as the editor gives it.
pub fn edit(mut a: App, content: str, now: f64) {
    let n = a.pool.from_json(read(content)) ?? a.pool.node(.Title, [])
    tell(mut a, .Edit(n), now)
}

// Links, which the library leads.

fn opened(a: App) -> library.Open { library.Open { id: "local", is_busy: a.state.is_busy() || a.is_covered } }
pub fn paste(mut a: App, text: str, now: f64) -> bool {
    let .Some(link) = google.library_link(text) else { return false }
    let can_open = opened(a).can_open()
    if can_open { tell_links(mut a, .Paste { link, text: text.clone() }, now) }
    can_open
}
pub fn tell_links(mut a: App, move msg: library.LinkMsg, now: f64) {
    let acts = a.links.on(move msg, opened(a))
    acts.append_move(a.links.watch(opened(a)))
    follow_links(mut a, move acts, now)
}
fn follow_links(mut a: App, move acts: Vec<library.LinkAct>, now: f64) {
    for act in move acts {
        match move act {
            .Open { link, turn } => if google.read_link(link.url) is .Some(own) { tell(mut a, .Link(.Open { link: own, turn }), now) }
            .Proceed { turn, .. } => tell(mut a, .Link(.Proceed(turn)), now)
            .Stop => tell(mut a, .Link(.Stop), now)
            .ShowLive => tell(mut a, .Link(.Show), now)
            _ => ()
        }
    }
}
pub fn perform(move job: google.Job) -> google.Msg needs { std.tasks.Tasks } {
    provide { Line, js.Clock, js.Random, Window, Room } { google.perform(move job) }
}

/// All that a person can see of it, as the test writes the same about the original.
pub fn shown(a: App) -> str {
    let s = a.state
    let o = json.object()
    put_page(mut o, a)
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
    o.put("link", json.list([json.text(part) for part in link_parts(a.links)]))
    o.done().write()
}
fn put_page(mut o: json.Object, a: App) {
    let s = a.state
    let .Some(f) = s.session.file else { return }
    o.put("page", json.text(f.page_id()))
    o.put("title", json.text(f.document.title))
    o.put("content", a.pool.to_json(f.content()))
    o.put("status", json.text(s.status().text()))
    o.put("readOnly", json.boolean(s.is_read_only()))
    o.put("comments", json.boolean(s.has_panel()))
    o.put("canComment", json.boolean(s.can_comment()))
    o.put("offers", json.boolean(s.offers_comment()))
    o.put("anchor", json.text(if s.chosen is .Some(own) { own.thread.clone() } else { "" }))
    let t = s.threads
    o.put("threads", json.text(if t.all is .Some(all) { std.text.join([told(one) for one in all], " | ") } else { "none" }))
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
fn told(t: google.Thread) -> str {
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

fn read(text: str) -> json.Value { json.parse(text) ?? json.null() }
fn at(v: json.Value, key: str) -> json.Value { v.get(key) ?? json.null() }
fn text_of(v: json.Value, key: str) -> str { at(v, key).as_str() ?? "" }
`;
export const { fast: ours, folder } = await build(
  source,
  ['host', 'json', 'doc', 'library', 'google'],
  { onlyFast: true }
);
