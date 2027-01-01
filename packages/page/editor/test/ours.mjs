// GT Page built from Blood, with functions that do what a person does in it.
import { build } from '../../../../tools/bloodjs/test/build.mjs';
import '../../test/app.mjs';

export const { fast: ours } = await build(
  String.raw`
/// GT Page with one document.
pub fn open(move content: json.Value, platform: doc.Platform, usual: |u64| -> Option<f64>) -> page.State {
    provide { host.Settings.Brief } {
        let s = page.start(1440.0, false)
        s.platform = platform
        let d = library.Document { id: "a", content, created_at: 0.0, updated_at: 0.0 }
        let loaded = page.files.Loaded { entries: [library.Entry.of(d)], folders: [], is_ordered: false, active: "a" }
        let _ = tell(mut s, .Files(.Loaded(loaded)), usual)
        s
    }
}

/// What came of something: what the view of the document had to do, such as 'html <b>Snow</b>', and the work that takes a
/// while.
pub struct Done {
    pub is_handled: bool = true
    pub asks: Vec<str> = []
    pub jobs: Vec<page.Job> = []
    /// Whether the library looks for a document behind an address.
    pub is_opening: bool = false
}
/// Tells it that something has happened, and then all that comes of that.
fn does(mut s: page.State, move msg: page.Msg, usual: |u64| -> Option<f64>) -> Done {
    let next: Vec<page.Msg> = [move msg]
    let out = Done {}
    while !next.is_empty() {
        let c = view.Commands<page.Msg, page.Job>.none()
        page.on(mut s, next.try_remove(0) ?? .Nothing, mut c)
        for command in c.now { if command is .Next(.Link(_)) { out.is_opening = true } }
        for work in move c.work {
            match move work {
                .Run(job) | .RunAs { job, .. } => if note(mut s, mut out, move job, usual) is .Some(msg) { next.push(msg) }
                .Stop(_) => ()
            }
        }
        next.append_move(move c.late)
    }
    page.editor.measure(mut s, usual)
    out
}
/// Notes the work that it asks for. Only how large a text becomes is answered at once.
fn note(mut s: page.State, mut out: Done, move job: page.Job, usual: |u64| -> Option<f64>) -> Option<page.Msg> {
    match move job {
        .Document(ask) => if ask is .Resize(change) { return page.editor.resize(mut s, change, usual) } else { out.asks.push(said(ask)) }
        .Clipboard(own) => out.jobs.push(.Clipboard(move own))
        .Link(own) => if own is .Read { .. } { out.is_opening = true }
        _ => ()
    }
    .None
}
fn said(ask: page.editor.Ask) -> str {
    match ask {
        .Focus => "focus"
        .Clipboard(.Cut) => "cut"
        .Clipboard(.Copy) => "copy"
        .Clipboard(.Html(html)) => "html $html"
        .Clipboard(.Text(text)) => "text $text"
        _ => "other"
    }
}
/// The same. Says whether the document gets the focus.
fn tell(mut s: page.State, move msg: page.Msg, usual: |u64| -> Option<f64>) -> bool { does(mut s, move msg, usual).asks.any({ ask => ask == "focus" }) }

pub fn html(s: page.State) -> str { drawn(s).to_html() }
fn drawn(s: page.State) -> view.Tree { view.draw<page.Msg>({ mut v => page.editor.toolbar(mut v, s) }) }

/// Presses the button with this name.
pub fn press(mut s: page.State, label: str, usual: |u64| -> Option<f64>) -> bool {
    let tree = drawn(s)
    let found = tree.nodes.find_index { n => tree.given[n.given_from..n.given_to].any({ g => g.name == .AriaLabel && g.value == label }) } ?? return false
    hear(mut s, tree, found, .Click, .Plain, usual)
}
/// Chooses a style from the list.
pub fn choose(mut s: page.State, move style: str, usual: |u64| -> Option<f64>) -> bool {
    let tree = drawn(s)
    let found = tree.nodes.find_index { n => n.tag == .Select } ?? return false
    hear(mut s, tree, found, .Change, .Choice { value: style, is_open: false }, usual)
}
fn hear(mut s: page.State, tree: view.Tree, at: u64, kind: view.Event.Kind, move event: view.Event, usual: |u64| -> Option<f64>) -> bool {
    let n = tree.nodes[at]
    let listener = for i in n.hears_from..n.hears_to { if tree.hears[i.to_u64()] == kind { break i } } else { return false }
    let heard = view.hear<page.Msg>(listener, move event) { mut v => page.editor.toolbar(mut v, s) }
    let .Some(msg) = move heard.sent else { return false }
    tell(mut s, move msg, usual)
}
pub fn resize(mut s: page.State, points: f64, usual: |u64| -> Option<f64>) -> bool {
    tell(mut s, .Editor(.Tool(.Size { points: .Some(points), is_done: true })), usual)
}
/// Says whether the key does something.
pub fn key(mut s: page.State, k: doc.KeyPress, at_edge: |doc.Side| -> bool, usual: |u64| -> Option<f64>) -> bool {
    let .Some(msg) = page.editor.press(mut s, k, at_edge, usual) else { return false }
    let _ = tell(mut s, move msg, usual)
    true
}
pub fn select(mut s: page.State, kind: str, from: u64, to: u64, usual: |u64| -> Option<f64>) {
    edit(mut s, usual) { now, mut p =>
        let tr = now.tr()
        tr.set_selection(match kind {
            "all" => p.select_all(now.doc)
            "node" => p.select_node(now.doc, from) ?? now.selection
            _ => .Text { anchor: from, head: to }
        })
        .Some(tr)
    }
}
pub fn type_text(mut s: page.State, text: str, usual: |u64| -> Option<f64>) {
    edit(mut s, usual) { now, mut p => now.edit { tr => try tr.insert_text(mut p, text) } }
}
fn edit(mut s: page.State, usual: |u64| -> Option<f64>, change: |doc.State, mut doc.Pool| -> Option<doc.Transaction>) {
    let c = view.Commands<page.Msg, page.Job>.none()
    let _ = page.editor.carry_out(mut s, mut c, change)
    let _ = tell(mut s, .Editor(.Settle), usual)
}

/// The document, and a text with the marks that the next text gets when it was told which.
pub struct Now { pub document: json.Value, pub selection: doc.Selection, pub marked: Option<json.Value> }
pub fn now(mut s: page.State) -> Option<Now> {
    let was = std.mem.take(mut s.editor.open)
    let .Some(o) = move was else { return .None }
    let out = Now { document: o.pool.to_json(o.now.doc), selection: o.now.selection, marked: .None }
    if o.now.stored_marks is .Some(marks) { out.marked = .Some(o.pool.to_json(o.pool.text_node("x", marks))) }
    s.editor.open = .Some(move o)
    .Some(move out)
}

// The clipboard.

/// Pastes what a browser has in each format, with the slice that its view makes of it, or nothing.
pub fn paste(mut s: page.State, formats: |str| -> str, slice: Option<json.Value>, is_plain: bool, usual: |u64| -> Option<f64>) -> Done fails { doc.Invalid } {
    let pasted = page.editor.clipboard.Pasted { clip: host.Clip.of(formats), is_plain }
    if slice is .Some(slice) {
        let was = std.mem.take(mut s.editor.open)
        let .Some(o) = move was else { return Done { is_handled: false } }
        let read = try o.pool.slice_from_json(slice)
        s.editor.open = .Some(move o)
        pasted.slice = .Some(read?)
    }
    let .Some(msg) = page.editor.clipboard.paste(mut s, move pasted) else { return Done { is_handled: false } }
    does(mut s, move msg, usual)
}
/// Gives a command of the menu, such as 'pastePlain'.
pub fn command(mut s: page.State, name: str, usual: |u64| -> Option<f64>) -> Done {
    let action: page.editor.clipboard.Action = match name { "cut" => .Cut, "copy" => .Copy, "paste" => .Paste, _ => .PastePlain }
    s.editor.problem = ""
    does(mut s, .Editor(.Clipboard(.Do(action))), usual)
}
/// Finishes the work of one of them. The browser can refuse to read the clipboard.
pub fn finish(mut s: page.State, move job: page.Job, formats: |str| -> str, is_refused: bool, usual: |u64| -> Option<f64>) -> Done {
    let msg: page.editor.clipboard.Msg = match move job {
        .Clipboard(.Load) => .Loaded(.Some(page.editor.clipboard.reader()))
        .Clipboard(.Read { action, place, is_plain }) => {
            let clip = if is_plain { host.Clip { text: formats("text/plain") } } else { host.Clip.of(formats) }
            .Read { action, place, clip: if is_refused { .None } else { .Some(move clip) } }
        }
        _ => .NoDocument
    }
    does(mut s, .Editor(.Clipboard(move msg)), usual)
}
/// Says that there is no document behind the address that was pasted last.
pub fn find_nothing(mut s: page.State, usual: |u64| -> Option<f64>) -> Done { does(mut s, .Editor(.Clipboard(.NoDocument)), usual) }
/// Whether the library can look for a document behind an address.
pub fn can_open(address: str) -> bool { if library.link_text(address, "") is .Some(text) { library.markdown_link(text) is .Some(_) } else { false } }
pub fn set_focus(mut s: page.State, has_focus: bool) { s.editor.has_focus = has_focus }
pub fn set_linked(mut s: page.State, is_linked: bool) { s.editor.tools.is_linked = is_linked }
/// Lets it read Markdown from now on.
pub fn read_markdown(mut s: page.State, usual: |u64| -> Option<f64>) { let _ = does(mut s, .Editor(.Clipboard(.Loaded(.Some(page.editor.clipboard.reader())))), usual) }
/// What is copied of the selection.
pub fn copied(mut s: page.State) -> Option<json.Value> {
    let was = std.mem.take(mut s.editor.open)
    let .Some(o) = move was else { return .None }
    let slice = o.pool.selected(o.now.doc, o.now.selection)
    let out = o.pool.slice_to_json(page.editor.clipboard.copied(o.pool, o.now.selection, slice))
    s.editor.open = .Some(move o)
    .Some(out)
}`,
  ['doc', 'host', 'json', 'library', 'page', 'view'],
  { onlyFast: true }
);
