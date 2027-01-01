// Ours, asked with texts in JSON.
export const packages = [
  ...['chars', 'diff', 'doc', 'doc.markdown', 'host', 'icons', 'json', 'library', 'markdown', 'page', 'script', 'segments'],
  ...['site', 'texts', 'urls', 'view'],
];

export const source = String.raw`
pub fn answer(q: Vec<str>) -> str {
    match q[0] {
        "href" => json.encode(page.editor.links.auto_link_href(q[1]))
        "address" => json.encode(page.editor.links.link_address(q[1], q[2] == "true", q[3]))
        "session" => session(json.parse(q[1]) ?? json.null(), json.parse(q[2]) ?? json.null(), json.try_decode<Vec<Act>>(q[3]) ?? [])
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
`;
