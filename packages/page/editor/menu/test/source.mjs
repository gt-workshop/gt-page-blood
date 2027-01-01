// Ours, asked with texts in JSON.
import '../../../test/app.mjs';

export const packages = ['page'];

export const source = String.raw`
/// What someone may do, and the computer that they have.
@derive(json.Json)
struct May { is_mac: bool = true, can_copy: bool = true, has_files: bool = true, is_framed: bool = false }
/// What they do. Without a place, 'inside' is below 0.
@derive(json.Json)
struct Step {
    act: str, text: str, code: str, held: Vec<str>, at: u64, inside: f64, side: f64, x: f64, button: u8, note: f64, is_on: bool
    selection: json.Value
}
fn Step.holds(a: Step, name: str) -> bool { a.held.contains(name) }
/// What came of it. 'waits' is what the browser was asked for and still has to answer.
struct Seen { is_done: bool = true, asks: Vec<str> = [], waits: Option<page.Job> = .None }

/// The line of a place, which starts here and is this high.
const LEFT: f64 = 100.0
const HEIGHT: f64 = 20.0

/// A document, what is selected in it, what someone may do, and what they do.
pub fn answer(q: Vec<str>) -> str {
    let may = json.try_decode<May>(q[2]) ?? May {}
    let s = opened(json.parse(q[0]) ?? json.null(), may)
    select(mut s, json.parse(q[1]) ?? json.null())
    let out: Vec<json.Value> = []
    let waits: Option<page.Job> = .None
    for step in json.try_decode<Vec<Step>>(q[3]) ?? [] {
        let seen = if step.act == "answer" { finish(mut s, std.mem.take(mut waits), step) } else { take(mut s, step) }
        out.push(answer_of(s, seen.is_done, seen.asks))
        if move seen.waits is .Some(job) { waits = .Some(move job) }
    }
    json.list(out).write()
}
fn opened(move content: json.Value, may: May) -> page.State {
    let s = provide { host.Settings.Brief } { page.start(1440.0, false) }
    s.platform = if may.is_mac { .Mac } else { .Windows }
    s.now = 1000
    s.is_framed = may.is_framed
    let source: Option<str> = if may.has_files { .Some("https://example.com/docs/start.md") } else { .None }
    let d = library.Document { id: "a", markdown_url: source, content, created_at: 0.0, updated_at: 0.0 }
    let loaded = page.files.Loaded { entries: [library.Entry.of(d)], folders: [], is_ordered: false, active: "a" }
    let _ = tell(mut s, .Files(.Loaded(loaded)))
    s.editor.has_focus = true
    s.editor.can_copy = may.can_copy
    s
}

fn answer_of(s: page.State, is_done: bool, asks: Vec<str>) -> json.Value {
    let out = json.object()
    out.put("is_done", json.boolean(is_done))
    out.put("html", json.text(drawn(s).to_html()))
    out.put("problem", json.text(s.editor.problem))
    out.put("asks", json.list([json.text(a) for a in asks]))
    let .Some(o) = s.editor.open else { return out.done() }
    let (kind, anchor, head) = match o.now.selection {
        .Text { anchor, head } => ("text", anchor, head)
        .Node { from, to } => ("node", from, to)
        .All { .. } => ("all", 0u64, 0u64)
    }
    out.put("doc", o.pool.to_json(o.now.doc))
    out.put("selection", json.list([json.text(kind), units(o.pool, o.now.doc, anchor), units(o.pool, o.now.doc, head)]))
    out.put("form", if s.editor.links.panel is .Some(p) && p.is_editing {
        json.list([units(o.pool, o.now.doc, p.target.from), units(o.pool, o.now.doc, p.target.to), json.text(p.target.href)])
    } else { json.null() })
    out.done()
}
fn units(p: doc.Pool, root: doc.Node, pos: u64) -> json.Value { json.number(p.to_units(root, pos).to_f64()) }
fn drawn(s: page.State) -> view.Tree { view.draw<page.Msg>({ mut v => page.editor.menu.draw(mut v, s) }) }

fn number_in(v: json.Value, name: str) -> u64 { ((v.get(name) ?? return 0).as_f64() ?? return 0).to_u64() }
fn select(mut s: page.State, v: json.Value) -> Seen {
    edit(mut s) { now, mut p =>
        let tr = now.tr()
        let anchor = p.from_units(now.doc, number_in(v, "anchor"))
        tr.set_selection(match (v.get("type") ?? return .None).as_str() ?? "" {
            "text" => .Text { anchor, head: p.from_units(now.doc, number_in(v, "head")) }
            "node" => p.select_node(now.doc, anchor) ?? p.select_all(now.doc)
            _ => p.select_all(now.doc)
        })
        .Some(tr)
    }
}
fn edit(mut s: page.State, command: |doc.State, mut doc.Pool| -> Option<doc.Transaction>) -> Seen {
    let c = view.Commands<page.Msg, page.Job>.none()
    let is_done = page.editor.carry_out(mut s, mut c, command)
    let seen = follow(mut s, move c)
    seen.is_done = is_done
    seen
}
fn tell(mut s: page.State, move msg: page.Msg) -> Seen {
    let c = view.Commands<page.Msg, page.Job>.none()
    page.on(mut s, move msg, mut c)
    follow(mut s, move c)
}
/// Does what was asked for, and all that comes of that.
fn follow(mut s: page.State, move asked: view.Commands<page.Msg, page.Job>) -> Seen {
    let c = move asked
    let out = Seen {}
    let next: Vec<page.Msg> = []
    loop {
        for command in move c.now { if move command is .Next(msg) { next.push(msg) } }
        for work in move c.work {
            match move work {
                .Run(job) | .RunAs { job, .. } => note(s, mut out, move job)
                .Stop(_) => ()
            }
        }
        next.append_move(move c.late)
        let msg = next.try_remove(0) ?? break
        c = view.Commands<page.Msg, page.Job>.none()
        page.on(mut s, move msg, mut c)
    }
    out
}
fn note(s: page.State, mut out: Seen, move job: page.Job) {
    match move job {
        .Document(.Focus) => out.asks.push("focus document")
        .Document(.Reveal(at)) => if s.editor.open is .Some(o) {
            let pos = o.pool.to_units(o.now.doc, at)
            out.asks.push("go to $pos")
        }
        .Document(.Clipboard(.Cut)) => out.asks.push("cut")
        .Document(.Clipboard(.Copy)) => out.asks.push("copy")
        .Document(.Clipboard(.Text(text))) => out.asks.push("paste $text")
        .Clipboard(.Read { action, place, is_plain }) => {
            out.asks.push(if is_plain { "read text" } else { "read" })
            out.waits = .Some(.Clipboard(.Read { action, place, is_plain }))
        }
        .Clipboard(.Address { address, place }) => {
            out.asks.push("copy $address")
            out.waits = .Some(.Clipboard(.Address { address, place }))
        }
        .LinkAddress(.Visit(address)) => out.asks.push("open $address")
        .Link(.Read { .. }) => out.asks.push("open file")
        _ => ()
    }
}

fn take(mut s: page.State, a: Step) -> Seen {
    match a.act {
        "select" => select(mut s, a.selection)
        "type" => edit(mut s) { now, mut p => now.edit { tr => try tr.insert_text(mut p, a.text) } }
        "undo" => edit(mut s) { now, mut p => now.undo(mut p) }
        "redo" => edit(mut s) { now, mut p => now.redo(mut p) }
        "wait" => {
            s.now += a.at
            Seen {}
        }
        "point" => point(mut s, a)
        "key" => {
            let k = doc.KeyPress { key: a.text.clone(), shift: a.holds("shift"), ctrl: a.holds("ctrl"), meta: a.holds("meta") }
            if !page.editor.menu.opens(k, a.code, s.platform) { return Seen { is_done: false } }
            ask(mut s, .{ x: LEFT, y: HEIGHT, keyboard: true }, .None, a.note)
        }
        "press" => press(mut s, a)
        "close" => hear(mut s, { t, at => t.nodes[at].class == "menu context-menu" }, .Dismiss, .On(a.is_on))
        "key in menu" => {
            let key = view.Key { key: a.text.clone(), own: true }
            hear(mut s, { t, at => t.nodes[at].class == "menu context-menu" }, .KeyDown, .Key(key))
        }
        _ => Seen {}
    }
}
/// Presses a button of the mouse, which asks for the menu, unless the browser shows its own.
fn point(mut s: page.State, a: Step) -> Seen {
    let held = view.Held { shift: a.holds("shift"), ctrl: a.holds("ctrl") }
    let is_done = page.editor.menu.asks(a.button, held, s.platform)
    if held.shift { return Seen { is_done } }
    let .Some(o) = s.editor.open else { return Seen {} }
    let inside: Option<u64> = if a.inside < 0.0 { .None } else { .Some(o.pool.from_units(o.now.doc, a.inside.to_u64())) }
    let hit = page.editor.menu.Hit { pos: o.pool.from_units(o.now.doc, a.at), inside, side: a.side.to_i32() }
    let line = view.Bounds { left: LEFT, top: 0.0, right: LEFT, bottom: HEIGHT }
    let seen = ask(mut s, .{ x: a.x, y: 10.0 }, .Some(hit.within(line, a.x)), a.note)
    seen.is_done = is_done
    seen
}
fn ask(mut s: page.State, at: view.Floating, hit: Option<page.editor.menu.Hit>, note: f64) -> Seen {
    let seen = tell(mut s, .Editor(.Menu(.Ask { at, hit, note: if note < 0.0 { .None } else { .Some(note.to_u32()) } })))
    // The program in the page does that.
    seen.asks.push("focus document")
    seen
}
/// Presses an item. The browser cuts and copies at once, or refuses to.
fn press(mut s: page.State, a: Step) -> Seen {
    let seen = hear(mut s, { t, at => t.nodes[at].tag == .Button && name_of(t, at) == a.text }, .Click, .Plain)
    if a.is_on { return seen }
    for (name, action) in [("cut", page.editor.clipboard.Action.Cut), ("copy", page.editor.clipboard.Action.Copy)] {
        if seen.asks.contains(name) { let _ = tell(mut s, .Editor(.Clipboard(.Refused(action)))) }
    }
    seen
}
/// The browser has done what it was asked for, or refuses it. Meanwhile the document can lose the focus.
fn finish(mut s: page.State, move job: Option<page.Job>, a: Step) -> Seen {
    s.editor.has_focus = !a.holds("elsewhere")
    let seen = match move job {
        .Some(.Clipboard(.Read { action, place, .. })) => {
            let clip: Option<host.Clip> = if a.is_on { .Some(.{ text: a.text.clone() }) } else { .None }
            tell(mut s, .Editor(.Clipboard(.Read { action, place, clip })))
        }
        .Some(.Clipboard(.Address { place, .. })) => if a.is_on { Seen {} } else { tell(mut s, .Editor(.Clipboard(.AddressRefused(place)))) }
        _ => Seen {}
    }
    s.editor.has_focus = true
    seen
}

/// Lets the first element like this hear something, and says whether there is one that does something about it.
fn hear(mut s: page.State, is: |view.Tree, u64| -> bool, kind: view.Event.Kind, move event: view.Event) -> Seen {
    let t = drawn(s)
    let at = for i in 0..t.nodes.len() { if is(t, i) { break i } } else { return Seen { is_done: false } }
    if t.attr(at.to_u32(), .Disabled) is .Some(_) { return Seen { is_done: false } }
    let n = t.nodes[at]
    let listener = for i in n.hears_from..n.hears_to { if t.hears[i.to_u64()] == kind { break i } } else { return Seen { is_done: false } }
    let heard = view.hear<page.Msg>(listener, move event) { mut v => page.editor.menu.draw(mut v, s) }
    let is_done = kind != .KeyDown || heard.prevented
    let seen = if move heard.sent is .Some(msg) { tell(mut s, move msg) } else { Seen {} }
    seen.is_done = is_done
    seen
}
fn name_of(t: view.Tree, at: u64) -> str {
    let out = ""
    for i in at..t.nodes[at].end.to_u64() { if t.nodes[i].tag == .Text { out.push(t.nodes[i].text) } }
    out
}
`;
