// Ours, asked with texts in JSON.
import '../../../test/app.mjs';

export const packages = ['page'];

export const source = String.raw`
pub fn answer(q: Vec<str>) -> str {
    match q[0] {
        "href" => json.encode(page.editor.links.auto_link_href(q[1]))
        "address" => json.encode(page.editor.links.link_address(q[1], q[2] == "true", q[3]))
        "session" => session(json.parse(q[1]) ?? json.null(), json.parse(q[2]) ?? json.null(), json.try_decode<Vec<Act>>(q[3]) ?? [])
        "visit" => visit(json.parse(q[1]) ?? json.null(), json.parse(q[2]) ?? json.null(), json.try_decode<May>(q[3]) ?? May {}, json.try_decode<Vec<Step>>(q[4]) ?? [])
        _ => "null"
    }
}

@derive(json.Json)
struct Act { act: str, text: str, href: str, selection: json.Value, marks: json.Value, at: u64 }

fn session(root: json.Value, selected: json.Value, acts: Vec<Act>) -> str {
    let p = doc.Pool.new()
    let now = doc.State.new(p, p.from_json(root) ?? p.node(.Doc(.Page), []))
    now.selection = read_selection(p, now.doc, selected)
    let out: Vec<json.Value> = []
    for a in acts {
        if edit_of(now, mut p, a) is .Some(tr) {
            let before = now.selection
            now.apply(mut p, mut tr, a.at)
            if page.editor.links.auto_link(now, mut p, before, tr) is .Some(link) { now.apply(mut p, mut link, a.at) }
        }
        out.push(seen(now, mut p))
    }
    json.list(out).write()
}
fn edit_of(now: doc.State, mut p: doc.Pool, a: Act) -> Option<doc.Transaction> {
    match a.act {
        "type" => now.edit { tr => try tr.insert_text(mut p, a.text) }
        "paste" => {
            let tr = now.tr()
            (try tr.insert_text(mut p, a.text)).ok()?
            tr.ui_event = .Some(.Paste)
            .Some(tr)
        }
        "enter" => {
            let tr = now.split_list_item(mut p) ?? now.enter(mut p) ?? return .None
            now.keep_font_size(mut p, mut tr)
            .Some(tr)
        }
        "undo" => now.undo(mut p)
        "redo" => now.redo(mut p)
        "select" => {
            let tr = now.tr()
            tr.set_selection(read_selection(p, now.doc, a.selection))
            .Some(tr)
        }
        "marks" => {
            let tr = now.tr()
            tr.set_stored_marks(.Some(read_marks(mut p, a.marks)))
            .Some(tr)
        }
        "apply" => page.editor.links.apply_link(now, mut p, page.editor.links.link_target(p, now)?, a.href)
        "label" => page.editor.links.apply_link(now, mut p, page.editor.links.link_target(p, now)?, a.href, .Some(a.text.clone()))
        "remove" => page.editor.links.remove_link(now, mut p, page.editor.links.link_target(p, now)?)
        _ => .None
    }
}

fn number_in(v: json.Value, name: str) -> u64 { ((v.get(name) ?? return 0).as_f64() ?? return 0).to_u64() }
fn read_selection(p: doc.Pool, root: doc.Node, v: json.Value) -> doc.Selection {
    let anchor = p.from_units(root, number_in(v, "anchor"))
    match (v.get("type") ?? return p.select_all(root)).as_str() ?? "" {
        "text" => .Text { anchor, head: p.from_units(root, number_in(v, "head")) }
        "node" => p.select_node(root, anchor) ?? p.select_all(root)
        _ => p.select_all(root)
    }
}
fn read_marks(mut p: doc.Pool, v: json.Value) -> doc.Marks {
    let o = json.object()
    o.put("type", json.text("text"))
    o.put("text", json.text("x"))
    o.put("marks", v.clone())
    let n = p.from_json(o.done()) ?? return p.no_marks()
    p.marks(n)
}

fn seen(now: doc.State, mut p: doc.Pool) -> json.Value {
    let root = now.doc
    let at = now.selection
    let (kind, anchor, head) = match at {
        .Text { anchor, head } => ("text", anchor, head)
        .Node { from, to } => ("node", from, to)
        .All { .. } => ("all", 0u64, 0u64)
    }
    let o = json.object()
    o.put("doc", p.to_json(root))
    o.put("selection", json.list([json.text(kind), units(p, root, anchor), units(p, root, head)]))
    o.put("marks", if now.stored_marks is .Some(marks) { p.to_json(p.text_node("x", marks)).get("marks") ?? json.list([]) } else { json.null() })
    o.put("allows", json.boolean(page.editor.links.link_selection(p, now) is .Some(_)))
    o.put("target", if page.editor.links.link_target(p, now) is .Some(t) {
        let text = if page.editor.links.link_text(p, now, t) is .Some(text) { json.text(text) } else { json.null() }
        json.list([units(p, root, t.from), units(p, root, t.to), json.text(t.href), text])
    } else { json.null() })
    o.put("undo", json.list([json.boolean(now.history.can_undo()), json.boolean(now.history.can_redo())]))
    o.done()
}
fn units(p: doc.Pool, root: doc.Node, pos: u64) -> json.Value { json.number(p.to_units(root, pos).to_f64()) }

// The window beside a link, in a page.

@derive(json.Json)
struct May { can_edit: bool = true, can_copy: bool = true, has_files: bool = true, is_framed: bool = false }
@derive(json.Json)
struct Step { act: str, text: str, at: u64, held: Vec<str>, is_on: bool, selection: json.Value }
fn Step.holds(a: Step, name: str) -> bool { a.held.contains(name) }
/// What came of a step.
struct Seen { is_done: bool = true, asks: Vec<str> = [], copying: Option<u32> = .None }

fn visit(content: json.Value, selected: json.Value, may: May, steps: Vec<Step>) -> str {
    let s = provide { host.Settings.Brief } { page.start(1440.0, false) }
    s.platform = .Mac
    s.now = 1000
    s.is_framed = may.is_framed
    let source: Option<str> = if may.has_files { .Some("https://example.com/docs/start.md") } else { .None }
    let d = library.Document { id: "a", markdown_url: source, content: content.clone(), created_at: 0.0, updated_at: 0.0 }
    let loaded = page.files.Loaded { entries: [library.Entry.of(d)], folders: [], is_ordered: false, active: "a" }
    let _ = tell(mut s, .Files(.Loaded(loaded)))
    s.editor.has_focus = false
    select(mut s, selected, true)
    s.editor.has_focus = true
    s.editor.can_edit = may.can_edit
    s.editor.can_copy = may.can_copy
    let out: Vec<json.Value> = []
    let copying: Option<u32> = .None
    for step in steps {
        let seen = take(mut s, step, copying)
        copying = seen.copying
        out.push(answer_of(s, seen))
    }
    json.list(out).write()
}
fn answer_of(s: page.State, seen: Seen) -> json.Value {
    let out = json.object()
    out.put("is_done", json.boolean(seen.is_done))
    out.put("html", json.text(drawn(s).to_html()))
    out.put("asks", json.list([json.text(a) for a in seen.asks]))
    let .Some(o) = s.editor.open else { return out.done() }
    let (kind, anchor, head) = match o.now.selection {
        .Text { anchor, head } => ("text", anchor, head)
        .Node { from, to } => ("node", from, to)
        .All { .. } => ("all", 0u64, 0u64)
    }
    out.put("doc", o.pool.to_json(o.now.doc))
    out.put("selection", json.list([json.text(kind), units(o.pool, o.now.doc, anchor), units(o.pool, o.now.doc, head)]))
    out.done()
}
fn drawn(s: page.State) -> view.Tree { view.draw<page.Msg>({ mut v => page.editor.links.window(mut v, s) }) }

fn select(mut s: page.State, selected: json.Value, is_pointer: bool) -> Seen {
    edit(mut s) { now, mut p =>
        let tr = now.tr()
        tr.set_selection(read_selection(p, now.doc, selected))
        tr.pointer = is_pointer
        .Some(tr)
    }
}
fn edit(mut s: page.State, command: |doc.State, mut doc.Pool| -> Option<doc.Transaction>) -> Seen {
    let c = view.Commands<page.Msg, page.Job>.none()
    let is_done = page.editor.carry_out(mut s, mut c, command)
    Seen { is_done, asks: follow(mut s, move c).asks }
}
fn tell(mut s: page.State, move msg: page.Msg) -> Seen {
    // What files are behind addresses is for others to find out.
    let file: str = match msg { .Editor(.Link(.Open(href) | .Leave(href))) => href.clone(), _ => "" }
    let is_file = !file.is_empty() && page.editor.links.destination(s, file) == .Some(.File)
    let c = view.Commands<page.Msg, page.Job>.none()
    page.on(mut s, move msg, mut c)
    if is_file { Seen { asks: ["open file $file"] } } else { follow(mut s, move c) }
}
/// Does what was asked for, and all that comes of that.
fn follow(mut s: page.State, move asked: view.Commands<page.Msg, page.Job>) -> Seen {
    let c = move asked
    let out = Seen {}
    let next: Vec<page.Msg> = []
    loop {
        // The browser gives a field the focus once the window is drawn.
        let fields: Vec<str> = []
        for command in move c.now {
            match move command {
                .Next(msg) => next.push(msg)
                .Focus(_) => fields.push("focus field")
                .Select(_) => fields.append_move(["focus field", "select field"])
                _ => ()
            }
        }
        for work in move c.work {
            match move work {
                .Run(.Document(.Focus)) => out.asks.push("focus document")
                .Run(.Document(.Reveal(at))) => if s.editor.open is .Some(o) {
                    let pos = o.pool.to_units(o.now.doc, at)
                    out.asks.push("go to $pos")
                }
                .Run(.LinkAddress(.Copy { id, address })) => {
                    out.asks.push("copy $address")
                    out.copying = .Some(id)
                }
                .Run(.LinkAddress(.Visit(address))) => out.asks.push("open $address")
                _ => ()
            }
        }
        out.asks.append_move(move fields)
        next.append_move(move c.late)
        let msg = next.try_remove(0) ?? break
        c = view.Commands<page.Msg, page.Job>.none()
        page.on(mut s, move msg, mut c)
    }
    out
}

fn take(mut s: page.State, a: Step, copying: Option<u32>) -> Seen {
    match a.act {
        "select" => select(mut s, a.selection, a.is_on)
        "type" => edit(mut s) { now, mut p => now.edit { tr => try tr.insert_text(mut p, a.text) } }
        "undo" => edit(mut s) { now, mut p => now.undo(mut p) }
        "redo" => edit(mut s) { now, mut p => now.redo(mut p) }
        "wait" => {
            s.now += a.at
            Seen {}
        }
        "focus" => {
            s.editor.has_focus = a.is_on
            Seen {}
        }
        "click" => {
            let at = if s.editor.open is .Some(o) { o.pool.from_units(o.now.doc, a.at) } else { 0 }
            tell(mut s, page.editor.links.click(s, at, a.is_on) ?? .Nothing)
        }
        "key" => {
            let k = doc.KeyPress { key: a.text.clone(), shift: a.holds("shift"), ctrl: a.holds("ctrl"), alt: a.holds("alt"), meta: a.holds("meta") }
            let found = page.editor.links.press(s, k, .{ is_repeat: a.holds("repeat"), is_composing: a.holds("composing") })
            let .Some(msg) = move found else { return Seen { is_done: false } }
            tell(mut s, move msg)
        }
        "button" => tell(mut s, .Editor(.Tool(.Link)))
        "dismiss" => hear(mut s, { n, _ => n.class == "linkbar" }, .Dismiss, .Plain)
        "text" => hear(mut s, { n, label => n.tag == .Input && label.is_empty() }, .Input, .Value(a.text.clone()))
        "address" => hear(mut s, { n, label => n.tag == .Input && !label.is_empty() }, .Input, .Value(a.text.clone()))
        "form key" => {
            let key = view.Key { key: a.text.clone(), repeat: a.holds("repeat"), composing: a.holds("composing"), own: false, field: true }
            hear(mut s, { n, _ => n.tag == .Form }, .KeyDownFirst, .Key(key))
        }
        "submit" => hear(mut s, { n, _ => n.tag == .Form }, .Submit, .Plain)
        "press" => hear(mut s, { _, label => label == a.text }, .Click, .Pointer(view.Pointer {}))
        "copied" => tell(mut s, .Editor(.Link(.Copied { id: copying ?? 0, is_done: a.is_on })))
        _ => Seen {}
    }
}
/// Lets the first element like this hear something, and says whether there is one.
fn hear(mut s: page.State, is: |view.Node, str| -> bool, kind: view.Event.Kind, move event: view.Event) -> Seen {
    let t = drawn(s)
    let at = for i in 0..t.nodes.len() { if is(t.nodes[i], name_of(t, i)) { break i } } else { return Seen { is_done: false } }
    let n = t.nodes[at]
    let listener = for i in n.hears_from..n.hears_to { if t.hears[i.to_u64()] == kind { break i } } else { return Seen { is_done: false } }
    let heard = view.hear<page.Msg>(listener, move event) { mut v => page.editor.links.window(mut v, s) }
    let seen = if move heard.sent is .Some(msg) { tell(mut s, move msg) } else { Seen {} }
    // Keys say whether the browser has nothing to do for them any more.
    seen.is_done = kind != .KeyDownFirst || heard.prevented
    seen
}
fn name_of(t: view.Tree, at: u64) -> str {
    if t.attr(at.to_u32(), .AriaLabel) is .Some(label) { return label }
    if t.nodes[at].tag != .Button { return "" }
    let out = ""
    for i in at..t.nodes[at].end.to_u64() { if t.nodes[i].tag == .Text { out.push(t.nodes[i].text) } }
    out
}
`;
