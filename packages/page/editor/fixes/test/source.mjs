// What ChatGPT gets to see of a document, and what its drafts do there. It is asked with texts in JSON, and every position
// in a question or an answer counts units of UTF-16.
export const packages = ['page'];

export const source = String.raw`
pub fn answer(q: Vec<str>) -> str {
    let p = doc.Pool.new()
    let .Ok(d) = try p.from_json(parsed(q[1])) else { return "\"an odd document\"" }
    let out = match q[0] {
        "cut" => cut(p, d, json.try_decode<Vec<Found>>(q[2]) ?? [])
        _ => apply(mut p, d, json.try_decode<Found>(q[2]) ?? Found {}, json.try_decode<Draft>(q[3]) ?? Draft {})
    }
    out.write()
}
fn parsed(text: str) -> json.Value { json.parse(text) catch { json.Bad { .. } => json.null() } }

@derive(json.Json)
struct Found { r#type: str = "", from: u64 = 0, to: u64 = 0, text: str = "" }
fn Found.read(f: Found, p: doc.Pool, d: doc.Node, id: u32) -> grading.Finding {
    grading.Finding { id, check: f.r#type.clone(), from: p.from_units(d, f.from), to: p.from_units(d, f.to), text: f.text.clone() }
}
@derive(json.Json)
struct Draft { replacement: str = "", original: Option<str> = .None, hard: u32 = 10, very_hard: u32 = 14, disabled: Vec<str> = [] }

/// The passage of each finding, or nothing for one that can't get a fix.
fn cut(p: doc.Pool, d: doc.Node, found: Vec<Found>) -> json.Value {
    let marks = page.editor.fixes.marks_of(p, d, [found[i].read(p, d, i.to_u32()) for i in 0..found.len()])
    let out = [json.null() for _ in found]
    for m in marks { out[m.id.to_u64()] = told(m.passage) }
    json.list(out)
}
fn told(p: chatgpt.Passage) -> json.Value {
    let out = json.object()
    out.put("type", json.text(p.check))
    out.put("text", json.text(p.text))
    out.put("before", json.text(p.before))
    out.put("after", json.text(p.after))
    if p.sentence is .Some(n) { out.put("sentenceKey", json.number(n.to_f64())) }
    out.done()
}

/// What the document says with a draft in it, what is selected and has moved, and what the checks say to that.
fn apply(mut p: doc.Pool, d: doc.Node, found: Found, draft: Draft) -> json.Value {
    let f = found.read(p, d, 1)
    let marks = page.editor.fixes.marks_of(p, d, [f.clone()])
    if marks.is_empty() || draft.replacement == (draft.original ?? f.text) { return json.null() }
    let .Some(edit) = marks[0].passage.edit(.{ replacement: draft.replacement.clone(), original: draft.original.clone() }) else { return json.null() }
    if edit.copies_context { return json.null() }
    let now = doc.State.new(p, d)
    let .Some(tr) = page.editor.fixes.fix(now, mut p, f, edit) else { return json.null() }
    let settings = grading.Settings { hard: draft.hard, very_hard: draft.very_hard, disabled: draft.disabled.clone() }
    let checks = grading.try_edits(settings, [page.editor.fixes.rehearse(mut p, d, f, edit)])
    let out = json.object()
    out.put("changes", changes_of(p, tr))
    now.apply(mut p, mut tr, 0)
    out.put("doc", p.to_json(now.doc))
    out.put("selection", json.list([json.number(p.to_units(now.doc, pos).to_f64()) for pos in [now.selection.from(), now.selection.to()]]))
    out.put("problems", if checks[0] is .Some(list) { json.list([json.text(check) for check in list]) } else { json.null() })
    let back = now.undo(mut p)
    out.put("undone", json.boolean(back is .Some(own) && p.eq(own.doc, d)))
    out.done()
}
fn changes_of(p: doc.Pool, tr: doc.Transaction) -> json.Value {
    let out: Vec<json.Value> = []
    for i in 0..tr.docs.len() {
        let after = if i + 1 < tr.docs.len() { tr.docs[i + 1] } else { tr.doc }
        for c in tr.mapping.maps[i].changes {
            let places = [p.to_units(tr.docs[i], c.from), p.to_units(tr.docs[i], c.to), p.to_units(after, c.new_from), p.to_units(after, c.new_to)]
            out.push(json.list([json.number(n.to_f64()) for n in places]))
        }
    }
    json.list(out)
}
`;
