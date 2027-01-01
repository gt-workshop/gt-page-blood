// Ours, asked with texts in JSON.
import { STEPS } from '../../test/steps.mjs';

export const packages = ['page'];

const OWN = String.raw`
/// What they do. 'formats' is what is on the clipboard, and 'slice' what the view makes of that, if anything.
@derive(json.Json)
struct Step { act: str, text: str, at: u64, is_on: bool, has_focus: bool, selection: json.Value, formats: json.Value, slice: Option<json.Value> }

/// A document, what is selected in it, what someone may do, and what they do.
pub fn answer(q: Vec<str>) -> str {
    let may = json.try_decode<May>(q[2]) ?? May {}
    let s = opened(json.parse(q[0]) ?? json.null(), may)
    select(mut s, json.parse(q[1]) ?? json.null())
    let out: Vec<json.Value> = []
    let waits: Option<page.Job> = .None
    for step in json.try_decode<Vec<Step>>(q[3]) ?? [] {
        // The toolbar doesn't know about Google Docs yet, and is another one after each step.
        s.editor.tools.is_linked = may.is_linked
        let seen = if step.act == "answer" { finish(mut s, std.mem.take(mut waits), step) } else { take(mut s, step) }
        out.push(with_rest(mut s, seen_of(s, seen), step.act == "copy"))
        if move seen.waits is .Some(job) { waits = .Some(move job) }
    }
    json.list(out).write()
}
/// Adds the marks that the next text gets, whether there is something to undo, and what someone copies.
fn with_rest(mut s: page.State, move seen: json.Object, copies: bool) -> json.Value {
    let out = move seen
    let was = std.mem.take(mut s.editor.open)
    let .Some(o) = move was else { return out.done() }
    out.put("marks", if o.now.stored_marks is .Some(marks) { o.pool.to_json(o.pool.text_node("x", marks)) } else { json.null() })
    out.put("can", json.list([json.boolean(o.now.history.can_undo()), json.boolean(o.now.history.can_redo())]))
    let slice = o.pool.selected(o.now.doc, o.now.selection)
    out.put("copied", if copies { o.pool.slice_to_json(page.editor.clipboard.copied(o.pool, o.now.selection, slice)) } else { json.null() })
    s.editor.open = .Some(move o)
    out.done()
}

fn take(mut s: page.State, a: Step) -> Seen {
    if write(mut s, a.act, a.text) is .Some(seen) { return seen }
    match a.act {
        "select" => select(mut s, a.selection)
        "wait" => {
            s.now += a.at
            Seen {}
        }
        "paste" => paste(mut s, a)
        "command" => {
            s.editor.problem = ""
            tell(mut s, .Editor(.Clipboard(.Do(action_of(a.text)))))
        }
        // The code that reads Markdown is here.
        "load" => tell(mut s, .Editor(.Clipboard(.Loaded(.Some(page.editor.clipboard.reader())))))
        // The library finds no document behind the address that was pasted last.
        "find nothing" => tell(mut s, .Editor(.Clipboard(.NoDocument)))
        _ => Seen {}
    }
}
fn action_of(name: str) -> page.editor.clipboard.Action { match name { "cut" => .Cut, "copy" => .Copy, "paste" => .Paste, _ => .PastePlain } }
fn clip_of(formats: json.Value) -> host.Clip {
    host.Clip.of({ name => (formats.get(name) ?? return "").as_str() ?? "" })
}

/// Pastes what is on the clipboard, and says whether there is anything for a document in it.
fn paste(mut s: page.State, a: Step) -> Seen {
    let pasted = page.editor.clipboard.Pasted { clip: clip_of(a.formats), slice: slice_of(mut s, a.slice), is_plain: a.is_on }
    let .Some(msg) = page.editor.clipboard.paste(mut s, move pasted) else { return Seen { is_done: false } }
    tell(mut s, move msg)
}
fn slice_of(mut s: page.State, slice: Option<json.Value>) -> Option<doc.Slice> {
    let .Some(given) = slice else { return .None }
    let was = std.mem.take(mut s.editor.open)
    let .Some(o) = move was else { return .None }
    let read = o.pool.slice_from_json(given) ?? o.pool.no_slice()
    s.editor.open = .Some(move o)
    .Some(read)
}
/// The browser has read the clipboard, or may not. Meanwhile the document can lose the focus.
fn finish(mut s: page.State, move job: Option<page.Job>, a: Step) -> Seen {
    let .Some(.Clipboard(.Read { action, place, is_plain })) = job else { return Seen {} }
    let clip = clip_of(a.formats)
    if is_plain { clip = .{ text: clip.text } }
    s.editor.has_focus = a.has_focus
    let seen = tell(mut s, .Editor(.Clipboard(.Read { action, place, clip: if a.is_on { .Some(move clip) } else { .None } })))
    s.editor.has_focus = true
    seen
}
`;

export const source = STEPS + OWN;
