// Ours, asked with texts in JSON.
import '../../../test/app.mjs';
import { STEPS } from '../../test/steps.mjs';

export const packages = ['page'];

const OWN = String.raw`
/// What they do. Without a place, 'inside' is below 0.
@derive(json.Json)
struct Step {
    act: str, text: str, code: str, held: Vec<str>, at: u64, inside: f64, side: f64, x: f64, button: u8, note: f64, is_on: bool
    selection: json.Value
}
fn Step.holds(a: Step, name: str) -> bool { a.held.contains(name) }

/// The line of a place, which starts here and is this high.
const LEFT: f64 = 100.0
const HEIGHT: f64 = 20.0

/// A document, what is selected in it, what someone may do, and what they do.
pub fn answer(q: Vec<str>) -> str {
    let s = opened(json.parse(q[0]) ?? json.null(), json.try_decode<May>(q[2]) ?? May {})
    select(mut s, json.parse(q[1]) ?? json.null())
    let out: Vec<json.Value> = []
    let waits: Option<page.Job> = .None
    for step in json.try_decode<Vec<Step>>(q[3]) ?? [] {
        let seen = if step.act == "answer" { finish(mut s, std.mem.take(mut waits), step) } else { take(mut s, step) }
        out.push(with_menu(s, seen_of(s, seen)))
        if move seen.waits is .Some(job) { waits = .Some(move job) }
    }
    json.list(out).write()
}
/// Adds the menu, and the form for a link.
fn with_menu(s: page.State, move seen: json.Object) -> json.Value {
    let out = move seen
    out.put("html", json.text(drawn(s).to_html()))
    out.put("form", if s.editor.open is .Some(o) && s.editor.links.panel is .Some(p) && p.is_editing {
        json.list([units(o.pool, o.now.doc, p.target.from), units(o.pool, o.now.doc, p.target.to), json.text(p.target.href)])
    } else { json.null() })
    out.done()
}
fn drawn(s: page.State) -> view.Tree { view.draw<page.Msg>({ mut v => page.editor.menu.draw(mut v, s) }) }

fn take(mut s: page.State, a: Step) -> Seen {
    if write(mut s, a.act, a.text) is .Some(seen) { return seen }
    match a.act {
        "select" => select(mut s, a.selection)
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

export const source = STEPS + OWN;
