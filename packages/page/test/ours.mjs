// Somebody who looks at what ours shows and presses what they read, as `Screen` in react.mjs does with the original.

import './app.mjs';

/** Their part of a program for `build`, which has to say what is on the screen: `fn shown(mut v: view.View<page.Msg>, s: page.State)`. */
export const PERSON = String.raw`
pub fn html(s: page.State) -> str { tree_of(s).to_html() }
fn tree_of(s: page.State) -> view.Tree { view.draw<page.Msg>({ mut v => shown(mut v, s) }) }

/// What can be pressed, by the names that a screen reader says.
pub fn controls(s: page.State) -> Vec<str> {
    let t = tree_of(s)
    [name_of(t, at) for at in in_front(t) if press_of(t, at) is .Some(_)]
}
/// What GT Page hears when someone presses this. Without an answer it can't be pressed.
pub fn press(s: page.State, name: str) -> Option<page.Msg> {
    let t = tree_of(s)
    let answer: Option<page.Msg> = .None
    for at in in_front(t) {
        if press_of(t, at) is .Some((listener, event)) && name_of(t, at) == name { answer = .Some(told(s, listener, event)) }
    }
    answer
}
/// The fields that someone can write in, by their names.
pub fn fields(s: page.State) -> Vec<str> {
    let t = tree_of(s)
    [name_of(t, at) for at in in_front(t) if can_write(t, at)]
}
/// What GT Page hears when someone writes this in a field, in place of what it says.
pub fn write(s: page.State, name: str, text: str) -> Option<page.Msg> {
    let t = tree_of(s)
    let answer: Option<page.Msg> = .None
    for at in in_front(t) {
        if can_write(t, at) && name_of(t, at) == name && listener_of(t, at, .Input) is .Some(i) { answer = .Some(told(s, i, .Value(text.clone()))) }
    }
    answer
}
/// The same when they press Escape in the dialog that is open.
pub fn dismiss(s: page.State) -> Option<page.Msg> {
    let t = tree_of(s)
    let listener = listener_of(t, dialog_of(t) ?? return .None, .Dismiss) ?? return .None
    .Some(told(s, listener, .Plain))
}
/// What it hears before that when a menu is open, even behind a dialog, unless someone presses the button of the menu itself.
pub fn leave(s: page.State, name: str) -> Option<page.Msg> {
    let t = tree_of(s)
    for at in 0..t.nodes.len() {
        if t.nodes[at].tag != .Div || t.attr(at.to_u32(), .Popover) is .Some(_) { continue }
        if listener_of(t, at, .Dismiss) is .Some(i) && name_of(t, at + 1) != name { return .Some(told(s, i, .Plain)) }
    }
    .None
}
/// The same when they press a key, such as Escape, while this has the focus.
pub fn press_key(s: page.State, name: str, key: str) -> Option<page.Msg> {
    let t = tree_of(s)
    let answer: Option<page.Msg> = .None
    for at in in_front(t) {
        if listener_of(t, at, .KeyDown) is .Some(i) && name_of(t, at) == name { answer = .Some(told(s, i, .Key(view.Key { key: key.clone() }))) }
    }
    answer
}
/// The elements that someone can reach. Nothing behind a dialog is, and nothing that is inert.
fn in_front(t: view.Tree) -> Vec<u64> {
    let (at, end) = if dialog_of(t) is .Some(d) { (d, t.nodes[d].end.to_u64()) } else { (0u64, t.nodes.len()) }
    let out: Vec<u64> = []
    while at < end {
        if t.attr(at.to_u32(), .Inert) is .Some(_) { at = t.nodes[at].end.to_u64() } else {
            out.push(at)
            at += 1
        }
    }
    out
}
/// The dialog in front of everything else.
fn dialog_of(t: view.Tree) -> Option<u64> {
    let found: Option<u64> = .None
    for at in 0..t.nodes.len() { if t.nodes[at].tag == .Dialog { found = .Some(at) } }
    found
}
fn told(s: page.State, listener: u32, event: view.Event) -> page.Msg {
    let heard = view.hear<page.Msg>(listener, event.clone()) { mut v => shown(mut v, s) }
    heard.sent ?? .Nothing
}

/// Who hears of a press on an element, and what.
fn press_of(t: view.Tree, at: u64) -> Option<(u32, view.Event)> {
    let n = t.nodes[at]
    if t.attr(at.to_u32(), .Disabled) is .Some(_) { return .None }
    if t.attr(at.to_u32(), .Role) == .Some("switch") || t.attr(at.to_u32(), .Type) == .Some("checkbox") {
        let is_on = t.attr(at.to_u32(), .Checked) == .Some("true")
        return .Some((listener_of(t, at, .Change) ?? return .None, .On(!is_on)))
    }
    if t.attr(at.to_u32(), .Type) == .Some("radio") {
        if t.attr(at.to_u32(), .Checked) == .Some("true") { return .None }
        return .Some((listener_of(t, at, .Change) ?? return .None, .Plain))
    }
    if n.tag != .Button { return .None }
    if t.attr(at.to_u32(), .Type) == .Some("submit") {
        let form = at
        while t.nodes[form].tag != .Form { form = t.nodes[form].parent.to_u64() }
        return .Some((listener_of(t, form, .Submit) ?? return .None, .Plain))
    }
    .Some((listener_of(t, at, .Click) ?? return .None, .Plain))
}
fn can_write(t: view.Tree, at: u64) -> bool {
    if t.attr(at.to_u32(), .Disabled) is .Some(_) { return false }
    t.nodes[at].tag == .Textarea || t.nodes[at].tag == .Input && (t.attr(at.to_u32(), .Type) ?? "text") is "text" | "search" | "url"
}
fn listener_of(t: view.Tree, at: u64, kind: view.Event.Kind) -> Option<u32> {
    let n = t.nodes[at]
    for i in n.hears_from..n.hears_to { if t.hears[i.to_u64()] == kind { return .Some(i) } }
    .None
}
fn name_of(t: view.Tree, at: u64) -> str {
    if t.attr(at.to_u32(), .AriaLabel) is .Some(label) { return label }
    if t.attr(at.to_u32(), .Id) is .Some(id) {
        for i in 0..t.nodes.len() { if t.attr(i.to_u32(), .For) == .Some(id.clone()) { return text_in(t, i) } }
    }
    text_in(t, if t.nodes[at].tag is .Input | .Textarea { t.nodes[at].parent.to_u64() } else { at })
}
fn text_in(t: view.Tree, at: u64) -> str {
    let out = ""
    for i in at..t.nodes[at].end.to_u64() { if t.nodes[i].tag == .Text { out.push(t.nodes[i].text) } }
    out
}
`;
