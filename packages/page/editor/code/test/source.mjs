// GT Page with documents that have code, whose time and colors a test makes up. It is asked with texts in JSON.
import '../../../test/app.mjs';

export const packages = ['page'];

export const source = String.raw`
/// Opens the first of some documents and does what a list says. Tells what can be seen at first and after each of these
/// things, and then what the document says.
pub fn answer(q: Vec<str>) -> str {
    let d = Desk.new(json.try_decode<Vec<json.Value>>(q[0]) ?? [])
    let out: Vec<json.Value> = [d.seen()]
    let acts = json.try_decode<Vec<Act>>(q[1]) ?? { assert false }
    for act in acts {
        d.does(act)
        out.push(d.seen())
    }
    if d.s.editor.open is .Some(o) { out.push(o.pool.to_json(o.now.doc)) }
    json.list(out).write()
}

@derive(json.Json)
struct Act {
    act: str
    steps: Vec<Change> = []
    is_paste: bool = false
    /// The time that passes.
    ms: u64 = 0
    /// The document that opens.
    id: str = ""
    /// The work that is done, and its colors, or nothing when it has failed.
    job: u64 = 0
    colors: Vec<Vec<Token>> = []
}
@derive(json.Json)
struct Token { from: u64, to: u64, color: u32 }
/// A step as the original writes it. One for several marks has a step for each.
@derive(json.Json)
struct Change {
    step_type: str, from: u64 = 0, to: u64 = 0, gap_from: u64 = 0, gap_to: u64 = 0, insert: u64 = 0, structure: bool = false
    slice: Option<json.Value> = .None, mark: Option<json.Value> = .None, steps: Vec<Change> = []
}

/// Somebody's screen, with the one timer and the one piece of work that are about code.
struct Desk {
    s: page.State
    timer: Option<(u64, page.Msg)> = .None
    /// The number of the work that goes on, and its texts.
    job: Option<u64> = .None
    texts: Vec<str> = []
    jobs: u64 = 0
    /// What was asked for since the last look.
    asked: Vec<json.Value> = []
}
fn Desk.new(documents: Vec<json.Value>) -> Desk {
    provide { host.Settings.Brief } {
        let d = Desk { s: page.start(1440.0, false) }
        d.s.now = 1000
        let entries: Vec<library.Entry> = []
        for i in 0..documents.len() {
            entries.push(library.Entry.of(library.Document { id: "$i", content: documents[i].clone(), created_at: 0.0, updated_at: 0.0 }))
        }
        d.tell(.Files(.Loaded(page.files.Loaded { entries, folders: [], is_ordered: false, active: "0" })))
        d
    }
}

fn Desk.does(mut d: Desk, a: Act) {
    match a.act {
        "edit" => d.edit { now, mut p => edit_of(now, mut p, a) }
        "undo" => d.edit { now, mut p => now.undo(mut p) }
        "redo" => d.edit { now, mut p => now.redo(mut p) }
        "pass" => d.pass(a.ms)
        "open" => d.tell(.Files(.Open(a.id.clone())))
        "answer" => if d.job == .Some(a.job) {
            d.job = .None
            let colors = [ranges_of(d.texts[i], a.colors[i]) for i in 0..a.colors.len()]
            d.tell(.Editor(.Code(.Found(colors))))
        }
        _ => ()
    }
}
/// The tokens of a text, which come in order.
fn ranges_of(text: str, tokens: Vec<Token>) -> Vec<highlight.Range> {
    let (at, units) = (0u64, 0u64)
    let out: Vec<highlight.Range> = []
    for t in tokens {
        let from = chars.units_after(text, at, t.from - units)
        let to = chars.units_after(text, from, t.to - t.from)
        out.push(.{ from, to, color: t.color })
        at = to
        units = t.to
    }
    out
}
fn Desk.edit(mut d: Desk, change: |doc.State, mut doc.Pool| -> Option<doc.Transaction>) {
    let c = view.Commands<page.Msg, page.Job>.none()
    let _ = page.editor.carry_out(mut d.s, mut c, change)
    let next: Vec<page.Msg> = []
    d.take(move c, mut next)
    for msg in move next { d.tell(move msg) }
}
fn edit_of(now: doc.State, mut p: doc.Pool, a: Act) -> Option<doc.Transaction> {
    let tr = now.tr()
    for change in a.steps {
        let step = step_of(mut p, tr.doc, change)
        assert (try tr.step(mut p, move step)) is .Ok(_)
    }
    if a.is_paste { tr.ui_event = .Some(.Paste) }
    .Some(tr)
}
fn step_of(mut p: doc.Pool, root: doc.Node, c: Change) -> doc.Step {
    if c.step_type == "markSet" { return .MarkSet([range_of(p, root, one) for one in c.steps]) }
    if c.mark is .Some(_) { return .Mark(range_of(p, root, c)) }
    let at = [p.from_units(root, n) for n in [c.from, c.to, c.gap_from, c.gap_to]]
    let slice = p.no_slice()
    if c.slice is .Some(v) {
        let content = p.fragment_from_json(v.get("content") ?? json.null()) ?? { assert false }
        slice = doc.Slice { content, open_start: depth_in(v, "openStart"), open_end: depth_in(v, "openEnd") }
    }
    if c.step_type == "replace" { return .Replace { from: at[0], to: at[1], slice, structure: c.structure } }
    let inside = p.node_with(.Doc(.Page), slice.content)
    let insert = p.from_units(inside, c.insert + slice.open_start) - slice.open_start
    .ReplaceAround { from: at[0], to: at[1], gap_from: at[2], gap_to: at[3], slice, insert, structure: c.structure }
}
fn range_of(p: doc.Pool, root: doc.Node, c: Change) -> doc.MarkRange {
    let mark = doc.Mark.from_json(c.mark ?? json.null()) ?? { assert false }
    .{ from: p.from_units(root, c.from), to: p.from_units(root, c.to), mark, add: c.step_type == "addMark" }
}
fn depth_in(v: json.Value, key: str) -> u64 { if v.get(key) is .Some(n) { (n.as_f64() ?? 0.0).to_u64() } else { 0 } }

/// Lets time pass, with what happens in it.
fn Desk.pass(mut d: Desk, ms: u64) {
    let end = d.s.now + ms
    while d.timer is .Some(t) && t.0 <= end {
        let (due, msg) = std.mem.take(mut d.timer) ?? break
        d.s.now = std.num.max(d.s.now, due)
        d.tell(move msg)
    }
    d.s.now = end
}
fn Desk.tell(mut d: Desk, move msg: page.Msg) {
    let next: Vec<page.Msg> = [move msg]
    while !next.is_empty() {
        let c = view.Commands<page.Msg, page.Job>.none()
        page.on(mut d.s, next.try_remove(0) ?? .Nothing, mut c)
        d.take(move c, mut next)
    }
}
/// Starts the timer and the work that somebody asks for, and hears the rest at once.
fn Desk.take(mut d: Desk, move c: view.Commands<page.Msg, page.Job>, mut next: Vec<page.Msg>) {
    for command in move c.now { if move command is .After { name: "code", ms, msg } { d.timer = .Some((d.s.now + ms.to_u64(), msg)) } }
    for work in move c.work {
        if move work is .RunAs { name: "code", job: .Color(blocks) } {
            d.asked.push(json.list([json.list([json.text(b.lang), json.text(b.text)]) for b in blocks]))
            d.texts = [b.text.clone() for b in blocks]
            d.job = .Some(d.jobs)
            d.jobs += 1
        }
    }
    next.append_move(move c.late)
}

fn Desk.seen(mut d: Desk) -> json.Value {
    let out = json.object()
    out.put("asked", json.list(std.mem.take(mut d.asked)))
    out.put("rings", if d.timer is .Some(t) { json.number((t.0 - d.s.now).to_f64()) } else { json.null() })
    if d.s.editor.open is .Some(o) { out.put("marks", marks_of(o)) }
    out.done()
}
/// The marks of code with their positions in UTF-16. One that reaches over the end of a block comes before the others.
fn marks_of(o: page.editor.Open) -> json.Value {
    let (at, units) = (0u64, 0u64)
    let out: Vec<json.Value> = []
    for m in o.code.marks.all() {
        if m.from < at {
            at = 0
            units = 0
        }
        let from = units + units_between(o, at, m.from)
        at = m.to
        units = from + units_between(o, m.from, at)
        out.push(json.list([json.number(n.to_f64()) for n in [from, units, number_of(m.look)]]))
    }
    json.list(move out)
}
fn units_between(o: page.editor.Open, from: u64, to: u64) -> u64 {
    let units = to - from
    o.pool.nodes_between(o.now.doc, from, to) { n, start, _, _ =>
        if o.pool.type_of(n).is_text() {
            let part = o.pool.text(n)[std.num.max(from, start) - start..std.num.min(o.pool.size(n), to - start)]
            units -= part.len() - chars.units(part)
        }
        true
    }
    units
}
/// The number of a color, or 0 for another look.
fn number_of(look: doc.decorations.Look) -> u64 {
    let .Token { color } = look else { return 0 }
    for n in 1..19u32 { if highlight.css(n) == color { break n.to_u64() } } else { 0 }
}
`;
