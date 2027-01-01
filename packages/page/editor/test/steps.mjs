// GT Page with one document, for programs that are asked with texts in JSON: what someone does, and what comes of it.
import { state } from '../../../doc/test/original.mjs';
import '../../test/app.mjs';

export const STEPS = String.raw`
/// What someone may do, and the computer that they have.
@derive(json.Json)
struct May { is_mac: bool = true, can_copy: bool = true, has_files: bool = true, is_framed: bool = false, is_linked: bool = false }
/// What came of something. 'waits' is what the browser was asked for and still has to answer.
struct Seen { is_done: bool = true, asks: Vec<str> = [], waits: Option<page.Job> = .None }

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

/// What everybody can see after that. A test adds what it is about.
fn seen_of(s: page.State, seen: Seen) -> json.Object {
    let out = json.object()
    out.put("is_done", json.boolean(seen.is_done))
    out.put("asks", json.list([json.text(a) for a in seen.asks]))
    out.put("problem", json.text(s.editor.problem))
    let .Some(o) = s.editor.open else { return out }
    let (kind, anchor, head) = match o.now.selection {
        .Text { anchor, head } => ("text", anchor, head)
        .Node { from, to } => ("node", from, to)
        .All { .. } => ("all", 0u64, 0u64)
    }
    out.put("doc", o.pool.to_json(o.now.doc))
    out.put("selection", json.list([json.text(kind), units(o.pool, o.now.doc, anchor), units(o.pool, o.now.doc, head)]))
    out
}
fn units(p: doc.Pool, root: doc.Node, pos: u64) -> json.Value { json.number(p.to_units(root, pos).to_f64()) }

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
/// Types a text, or takes the last edit back or makes it again. Nothing when it is something else.
fn write(mut s: page.State, act: str, text: str) -> Option<Seen> {
    match act {
        "type" => .Some(edit(mut s) { now, mut p => now.edit { tr => try tr.insert_text(mut p, text) } })
        "undo" => .Some(edit(mut s) { now, mut p => now.undo(mut p) })
        "redo" => .Some(edit(mut s) { now, mut p => now.redo(mut p) })
        _ => .None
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
        .Document(.Clipboard(.Html(html))) => out.asks.push("paste as HTML $html")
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
`;

const { AllSelection, NodeSelection } = state;
/** The document of the original and its selection, as `seen_of` gives them. */
export function seenOf({ state: now }) {
  const { doc, selection } = now;
  const isAll = selection instanceof AllSelection;
  const kind = selection instanceof NodeSelection ? 'node' : 'text';
  const { anchor, head } = selection;
  return {
    doc: doc.toJSON(),
    selection: isAll ? ['all', 0, 0] : [kind, anchor, head],
  };
}
