// GT Page built from Blood, with functions that do what a person does in it.
import { build } from '../../../../tools/bloodjs/test/build.mjs';
import '../../test/app.mjs';

export const { fast: ours } = await build(
  String.raw`
/// GT Page with one document.
pub fn open(move content: json.Value, platform: doc.Platform, usual: |doc.Pool, u64| -> Option<f64>) -> page.State {
    provide { host.Settings.Brief } {
        let s = page.start(1440.0, false)
        s.platform = platform
        let d = library.Document { id: "a", content, created_at: 0.0, updated_at: 0.0 }
        let loaded = page.files.Loaded { entries: [library.Entry.of(d)], folders: [], is_ordered: false, active: "a" }
        let _ = tell(mut s, .Files(.Loaded(loaded)), usual)
        s
    }
}

/// Tells it that something has happened, and then all that comes of that. Says whether the document gets the focus.
fn tell(mut s: page.State, move msg: page.Msg, usual: |doc.Pool, u64| -> Option<f64>) -> bool {
    let next: Vec<page.Msg> = [move msg]
    let has_focus = false
    while !next.is_empty() {
        let c = view.Commands<page.Msg, page.Job>.none()
        page.on(mut s, next.try_remove(0) ?? .Nothing, mut c)
        for work in move c.work {
            if work is .Run(.Document(.Focus)) { has_focus = true }
            if work is .Run(.Document(.Resize(change))) && page.editor.resize(mut s, change, usual) is .Some(done) { next.push(done) }
        }
        next.append_move(move c.late)
    }
    page.editor.measure(mut s, usual)
    has_focus
}

pub fn html(s: page.State) -> str { drawn(s).to_html() }
fn drawn(s: page.State) -> view.Tree { view.draw<page.Msg>({ mut v => page.editor.toolbar(mut v, s) }) }

/// Presses the button with this name.
pub fn press(mut s: page.State, label: str, usual: |doc.Pool, u64| -> Option<f64>) -> bool {
    let tree = drawn(s)
    let found = tree.nodes.find_index { n => tree.given[n.given_from..n.given_to].any({ g => g.name == .AriaLabel && g.value == label }) } ?? return false
    hear(mut s, tree, found, .Click, .Plain, usual)
}
/// Chooses a style from the list.
pub fn choose(mut s: page.State, move style: str, usual: |doc.Pool, u64| -> Option<f64>) -> bool {
    let tree = drawn(s)
    let found = tree.nodes.find_index { n => n.tag == .Select } ?? return false
    hear(mut s, tree, found, .Change, .Choice { value: style, is_open: false }, usual)
}
fn hear(mut s: page.State, tree: view.Tree, at: u64, kind: view.Event.Kind, move event: view.Event, usual: |doc.Pool, u64| -> Option<f64>) -> bool {
    let n = tree.nodes[at]
    let listener = for i in n.hears_from..n.hears_to { if tree.hears[i.to_u64()] == kind { break i } } else { return false }
    let heard = view.hear<page.Msg>(listener, move event) { mut v => page.editor.toolbar(mut v, s) }
    let .Some(msg) = move heard.sent else { return false }
    tell(mut s, move msg, usual)
}
pub fn resize(mut s: page.State, points: f64, usual: |doc.Pool, u64| -> Option<f64>) -> bool {
    tell(mut s, .Editor(.Tool(.Size { points: .Some(points), is_done: true })), usual)
}
/// Says whether the key does something.
pub fn key(mut s: page.State, k: doc.KeyPress, at_edge: |doc.Side| -> bool, usual: |doc.Pool, u64| -> Option<f64>) -> bool {
    let .Some(msg) = page.editor.press(mut s, k, at_edge, usual) else { return false }
    let _ = tell(mut s, move msg, usual)
    true
}
pub fn select(mut s: page.State, kind: str, from: u64, to: u64, usual: |doc.Pool, u64| -> Option<f64>) {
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
pub fn type_text(mut s: page.State, text: str, usual: |doc.Pool, u64| -> Option<f64>) {
    edit(mut s, usual) { now, mut p => now.edit { tr => try tr.insert_text(mut p, text) } }
}
fn edit(mut s: page.State, usual: |doc.Pool, u64| -> Option<f64>, change: |doc.State, mut doc.Pool| -> Option<doc.Transaction>) {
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
}`,
  ['doc', 'host', 'json', 'library', 'page', 'view'],
  { onlyFast: true }
);
