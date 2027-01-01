// The program with a document and its components, without a page: what somebody does there arrives as messages.
import '../../../test/app.mjs';

export const packages = ['page'];

export const source = String.raw`
pub fn answer(q: Vec<str>) -> str { session(json.parse(q[0]) ?? json.null(), json.try_decode<Vec<Act>>(q[1]) ?? []) }

/// Something that somebody does. Places are shares of the document, in millionths, and everything else counts from the
/// first one.
@derive(json.Json)
struct Act { act: str, text: str, key: str, at: u64, to: u64, nth: u64, content: json.Value }

fn session(content: json.Value, acts: Vec<Act>) -> str {
    let s = provide { host.Settings.Brief } { page.start(1440.0, false) }
    s.platform = .Mac
    s.now = 1000
    let d = library.Document { id: "a", markdown_url: .Some("https://example.org/docs/a.md"), content: content.clone(), created_at: 0.0, updated_at: 0.0 }
    let _ = tell(mut s, .Files(.Loaded(page.files.Loaded { entries: [library.Entry.of(d)], folders: [], is_ordered: false, active: "a" })))
    s.editor.has_focus = true
    let out: Vec<json.Value> = []
    let last: u32 = 0
    for a in acts {
        s.now += a.nth
        let asks = take(mut s, a, mut last)
        let wrong = misplaced(s)
        if s.editor.mdx.has_lost() { follow_elements(mut s, a.nth % 2 == 0, 0) }
        wrong.append_move(misplaced(s))
        let is_stale = has_old_controls(mut s)
        out.push(seen(mut s, asks, wrong, is_stale))
    }
    json.list(out).write()
}

// What somebody does.

fn take(mut s: page.State, a: Act, mut last: u32) -> Vec<str> {
    match a.act {
        "near" => {
            let spots = near(s, a, mut last)
            tell(mut s, .Editor(.Mdx(.Near(move spots))))
        }
        "use" => use_control(mut s, a)
        "key" => {
            let found = page.editor.press(mut s, doc.KeyPress { key: a.key.clone() }, { _ => false }, { _, _ => .None })
            if move found is .Some(msg) { tell(mut s, move msg) } else { ["nothing"] }
        }
        "button" => tell(mut s, .Editor(.Tool(.Mdx)))
        // The outline leads to a heading, which can be in something that is closed.
        "jump" => tell(mut s, .Files(.Jump(a.nth % 4)))
        "renew" => {
            renew_elements(mut s, a)
            []
        }
        _ => {
            let c = view.Commands<page.Msg, page.Job>.none()
            let is_done = page.editor.carry_out(mut s, mut c) { now, mut p => edited(now, mut p, a) }
            let asks = follow(mut s, move c)
            if !is_done { asks.push("nothing") }
            asks
        }
    }
}
/// Uses one of the things that listen in what is drawn for components, like somebody who sees it.
fn use_control(mut s: page.State, a: Act) -> Vec<str> {
    let t = drawn(s)
    if t.hears.is_empty() { return [] }
    let listener = a.nth % t.hears.len()
    let event: view.Event = match t.hears[listener] {
        .Click | .MouseDown => .Pointer(view.Pointer { keyboard: a.at % 2 == 0 })
        .KeyDown | .KeyDownFirst => .Key(view.Key { key: a.key.clone() })
        .Input => .Value(a.text.clone())
        _ => .Plain
    }
    let heard = view.hear<page.Msg>(listener.to_u32(), move event) { mut v => page.editor.mdx.draw(mut v, s) }
    let is_prevented = heard.prevented
    let asks = if move heard.sent is .Some(msg) { tell(mut s, move msg) } else { [] }
    if is_prevented { asks.push("prevented") }
    asks
}
fn drawn(s: page.State) -> view.Tree { view.draw<page.Msg>({ mut v => page.editor.mdx.draw(mut v, s) }) }
/// The same as HTML, which usually leaves out what is drawn into elements of the document.
fn drawn_html(s: page.State) -> str {
    let t = drawn(s)
    for n in mut t.nodes {
        if n.tag != .Inside { continue }
        n.tag = .Div
        n.class = n.name.clone()
    }
    t.to_html()
}

/// Some of the components that have no controls yet. They come close to what is in sight.
fn near(s: page.State, a: Act, mut last: u32) -> Vec<page.editor.mdx.Spot> {
    let spots: Vec<page.editor.mdx.Spot> = []
    let places = untold(s, "")
    for i in 0..places.len() {
        if (i + a.nth) % 4 == 0 { continue }
        last += 1
        spots.push(.{ id: last, pos: places[i], has_cursor: (i + a.at) % 5 == 0 })
    }
    spots
}
/// Where components without controls start. With a name, only those with that name.
fn untold(s: page.State, name: str) -> Vec<u64> {
    let places: Vec<u64> = []
    let .Some(o) = s.editor.open else { return places }
    o.pool.descendants(o.now.doc) { n, pos, _, _ =>
        let is_known = s.editor.mdx.components.any { c => c.pos == pos && !c.is_lost }
        if o.pool.type_of(n) is .MdxComponent | .MdxSpan && !is_known && (name.is_empty() || page.editor.mdx.name_of(o.pool, n) == name) { places.push(pos) }
        true
    }
    places
}

fn edited(now: doc.State, mut p: doc.Pool, a: Act) -> Option<doc.Transaction> {
    let (one, other) = (place(p, now, a.at), place(p, now, a.to))
    let (from, to) = (std.num.min(one, other), std.num.max(one, other))
    match a.act {
        "undo" => now.undo(mut p)
        "redo" => now.redo(mut p)
        "delete" => now.edit { tr => try tr.delete(mut p, from, to) }
        "type" => now.edit { tr => try tr.insert_text_at(mut p, a.text, from, to) }
        "select" => {
            for pos in [one, other] { if !p.type_of(p.resolve(now.doc, pos).parent()).has_inline_content() { return .None } }
            let tr = now.tr()
            tr.set_selection(.Text { anchor: one, head: other })
            .Some(move tr)
        }
        _ => change_node(now, mut p, a)
    }
}
fn place(p: doc.Pool, now: doc.State, share: u64) -> u64 { p.from_units(now.doc, p.to_units(now.doc, p.content(now.doc).size()) * share / 1000000) }

/// Selects a node, puts another one in its place or before it, or gives it another tag.
fn change_node(now: doc.State, mut p: doc.Pool, a: Act) -> Option<doc.Transaction> {
    let places: Vec<u64> = []
    p.descendants(now.doc) { n, pos, _, _ =>
        if !(p.type_of(n) is .Text) { places.push(pos) }
        true
    }
    if places.is_empty() { return .None }
    let pos = places[a.nth % places.len()]
    let n = p.node_at(now.doc, pos)?
    match a.act {
        "node" => {
            let tr = now.tr()
            tr.set_selection(p.select_node(now.doc, pos)?)
            .Some(move tr)
        }
        "replace" | "insert" => {
            let nodes = (try p.fragment_from_json(a.content)).ok()?
            now.edit { tr => try tr.replace_with(mut p, pos, if a.act == "insert" { pos } else { pos + p.size(n) }, nodes) }
        }
        _ => {
            let kind: doc.Kind = match p.kind(n) {
                .MdxComponent(element) => .MdxComponent(retold(element, a.text))
                .MdxSpan(element) => .MdxSpan(retold(element, a.text))
                _ => return .None
            }
            let tr = now.tr()
            (try tr.set_node_markup(mut p, pos, move kind)).ok()?
            .Some(move tr)
        }
    }
}
/// The same element with another value in its tag.
fn retold(element: doc.Element, text: str) -> doc.Element {
    let out = element.clone()
    let parts = element.open.split("\"")
    if parts.len() > 2 { parts[1] = text.replace("\"", "") }
    out.open = std.text.join(parts, "\"")
    out
}

// What comes of it.

fn tell(mut s: page.State, move msg: page.Msg) -> Vec<str> {
    let c = view.Commands<page.Msg, page.Job>.none()
    page.on(mut s, move msg, mut c)
    follow(mut s, move c)
}
/// Does what the program asks for, and says what that is.
fn follow(mut s: page.State, move asked: view.Commands<page.Msg, page.Job>) -> Vec<str> {
    let c = move asked
    let out: Vec<str> = []
    let next: Vec<page.Msg> = []
    loop {
        for command in move c.now {
            match move command {
                .Next(msg) => next.push(move msg)
                .Focus(name) => out.push("focus $name")
                .FocusStill(name) => out.push("focus $name still")
                .Select(name) => out.push("select $name")
                .Complain { name, text, .. } => out.push("$name $text")
                _ => ()
            }
        }
        for work in move c.work {
            match move work {
                .Run(.Document(.Focus)) => out.push("focus document")
                .Run(.Document(.Mdx(.Load))) => {
                    s.editor.mdx.add(page.editor.mdx.parts())
                    next.push(.Editor(.Mdx(.Loaded)))
                }
                _ => ()
            }
        }
        next.append_move(move c.late)
        let msg = next.try_remove(0) ?? break
        c = view.Commands<page.Msg, page.Job>.none()
        page.on(mut s, move msg, mut c)
    }
    out
}
/// What the view of the document does by itself: the elements of a component go on with another one of its name, or there
/// are new ones, which have no controls yet.
fn renew_elements(mut s: page.State, a: Act) {
    let count = s.editor.mdx.components.len()
    if count == 0 { return }
    let (id, name) = (s.editor.mdx.components[a.nth % count].id, name_of(s, s.editor.mdx.components[a.nth % count]))
    let free = untold(s, name)
    if a.at % 2 == 0 && !free.is_empty() {
        page.editor.mdx.place(mut s, page.editor.mdx.Spot { id, pos: free[a.to % free.len()], has_cursor: a.to % 3 == 0 })
    } else { follow_elements(mut s, false, id) }
}
fn name_of(s: page.State, c: page.editor.mdx.Component) -> str { if s.editor.open is .Some(o) { page.editor.mdx.name_of(o.pool, c.node).to_owned() } else { "" } }

/// Tells the program about elements like the view of the document does. Those of a component that went away can go on with
/// another one of its name. The window's selection is in all of them then, or in none. The component with the number of the
/// last argument has no elements any more.
fn follow_elements(mut s: page.State, goes_on: bool, gone: u32) {
    let found: Vec<(u32, Option<u64>)> = []
    let taken: Vec<u64> = []
    for c in s.editor.mdx.components {
        if c.id == gone { continue }
        if !c.is_lost {
            found.push((c.id, .Some(c.pos)))
            continue
        }
        let name = name_of(s, c)
        let free: Option<u64> = if goes_on && !name.is_empty() { untold(s, name).find { pos => !taken.contains(pos) } } else { .None }
        if free is .Some(pos) { taken.push(pos) }
        found.push((c.id, free))
    }
    page.editor.mdx.place_all(mut s) { id =>
        let pos: Option<u64> = for (own, pos) in found { if own == id { break pos } } else { .None }
        .Some(page.editor.mdx.Spot { id, pos: pos?, has_cursor: goes_on })
    }
}
/// The components that the program has in another place than the document.
fn misplaced(s: page.State) -> Vec<u32> {
    let .Some(o) = s.editor.open else { return [] }
    [c.id for c in s.editor.mdx.components if !c.is_lost && o.pool.node_at(o.now.doc, c.pos) != .Some(c.node)]
}

/// Whether the controls that the program has kept aren't what it would draw without them. Starts to keep them again.
fn has_old_controls(mut s: page.State) -> bool {
    let kept = drawn_html(s)
    s.editor.mdx.changes += 1
    let fresh = drawn_html(s)
    s.editor.mdx.changes -= 1
    page.editor.mdx.settle(mut s)
    kept != fresh
}

fn seen(mut s: page.State, asks: Vec<str>, wrong: Vec<u32>, is_stale: bool) -> json.Value {
    let out = json.object()
    out.put("asks", json.list([json.text(a) for a in asks]))
    out.put("wrong", numbers(wrong))
    out.put("stale", json.boolean(is_stale))
    out.put("strips", numbers(s.editor.mdx.take_strips()))
    out.put("html", json.text(drawn_html(s)))
    let .Some(o) = s.editor.open else { return out.done() }
    out.put("components", json.list([told(o, c) for c in s.editor.mdx.components]))
    out.put("document", o.pool.to_json(o.now.doc))
    let (anchor, head) = (o.pool.to_units(o.now.doc, o.now.selection.anchor()), o.pool.to_units(o.now.doc, o.now.selection.head()))
    let kind = if o.now.selection is .Node { .. } { "node" } else { "text" }
    out.put("selection", json.text("$kind $anchor $head"))
    out.done()
}
fn numbers(ids: Vec<u32>) -> json.Value { json.list([json.number(id.to_f64()) for id in ids]) }
fn told(o: page.editor.Open, c: page.editor.mdx.Component) -> json.Value {
    let w = c.worn(o.pool)
    let (id, pos) = (c.id, o.pool.to_units(o.now.doc, c.pos))
    let tab = if w.open_tab is .Some(i) { "tab $i" } else { "" }
    let state = if w.is_closed { "closed" } else { "open" }
    json.text(std.text.join(["$id at $pos", w.kind, w.tone, state, tab], " "))
}
`;
