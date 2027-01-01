// A small program around the package that answers questions. Chrome runs it as JavaScript, built both ways, and it runs
// natively, so that all three can be asked the same.
export const uses = ['doc', 'doc.html', 'json', 'chars'];

export const program = String.raw`
/// The answer to a question, which is JSON that says in 'ask' what it is about.
pub fn answer(question: str) -> str {
    let q = try { json.parse(question)? } catch { json.Bad { .. } => return "no JSON" }
    try {
        match text(q, "ask") {
            "style" => style(q)
            "read" => read(q)?
            "write" => write(q)?
            "copy" => copy(q)?
            "source" => source(q)
            "paste" => paste(q)?
            "parse" => nodes(doc.html.parse_in(text(q, "html"), text(q, "around")))
            _ => "no question"
        }
    } catch { e => "invalid $e" }
}
fn text(q: json.Value, name: str) -> str { q.text_at(name) ?? "" }
fn number(v: json.Value) -> u64 { (v.as_f64() ?? 0.0).to_u64() }
fn yes(q: json.Value, name: str) -> bool { q.flag_at(name) ?? false }

/// What a style says, as a list.
fn style(q: json.Value) -> str {
    let s = doc.html.Style.new()
    for css in q.items_at("css") { s.add(css.as_str() ?? "") }
    let looks = s.looks()
    json.list([
        json.text(looks.slant), json.text(looks.weight), json.text(looks.size)
        json.boolean(looks.is_underlined), json.boolean(looks.keeps_spaces)
    ]).write()
}

/// A tree from a list of its nodes. Each has the number of its parent and then its name with its attributes, or its text.
fn tree(nodes: json.Value) -> doc.html.Tree {
    let list = nodes.items()
    let t = doc.html.Tree.new(list[0].items()[2].as_str() ?? "")
    for i in 1..list.len() {
        let node = list[i].items()
        let parent = number(node[0])
        let said = node[2].as_str() ?? ""
        match node[1].as_str() ?? "" {
            "element" => {
                let n = t.add_element(parent, said)
                for a in node[3].items() { t.add_attribute(n, a.items()[0].as_str() ?? "", a.items()[1].as_str() ?? "") }
            }
            "text" => { let _ = t.add_text(parent, said) }
            _ => { let _ = t.add_comment(parent, said) }
        }
    }
    t
}
/// The nodes of a tree in the order of the source, as the function tree reads them.
fn nodes(t: doc.html.Tree) -> str {
    let numbers: Vec<u64> = [0 for _ in 0..t.count()]
    let out: Vec<json.Value> = []
    let at: Option<u64> = .Some(doc.html.ROOT)
    while at is .Some(n) {
        numbers[n] = out.len()
        let parent = json.number(numbers[t.parent(n) ?? 0].to_f64())
        out.push(match t.sort(n) {
            .Element => {
                let attributes = [json.list([json.text(a.name), json.text(a.value)]) for a in t.attributes(n)]
                json.list([parent, json.text("element"), json.text(t.name(n).to_owned()), json.list(move attributes)])
            }
            .Text => json.list([parent, json.text("text"), json.text(t.text(n).to_owned())])
            .Comment => json.list([parent, json.text("comment"), json.text(t.text(n).to_owned())])
        })
        at = t.following(n, doc.html.ROOT)
    }
    json.list(move out).write()
}
/// What the original reads in an element of a page.
fn read(q: json.Value) -> str fails { doc.Invalid } {
    let p = doc.Pool.new()
    let rules = rules(mut p, q.value_at("rules"))?
    let how = doc.html.Reading {
        space: match text(q, "space") { "full" => .KeepLines, "true" => .Keep, _ => .Collapse }
        from: number(q.value_at("from"))
        to: if q.value_at("to").is_null() { .None } else { .Some(number(q.value_at("to"))) }
        top_open: yes(q, "topOpen")
        find: [doc.html.Spot { node: number(s.items()[0]), offset: number(s.items()[1]) } for s in q.items_at("find")]
    }
    let t = tree(q.value_at("nodes"))
    if yes(q, "slice") {
        let slice = doc.html.read_slice(mut p, move t, 0, move how) { t, n => .{ rule: rules[n].clone(), looks: t.looks(n) } }
        return p.slice_to_json(slice).write()
    }
    if !q.value_at("top").is_null() {
        let top = p.from_json(q.value_at("top"))?
        how.top = .Some(p.kind(top).to_owned())
        if !q.value_at("topAt").is_null() { how.top_match = p.match_at(top, number(q.value_at("topAt"))) }
    }
    let found = doc.html.read(mut p, move t, 0, move how) { t, n => .{ rule: rules[n].clone(), looks: t.looks(n) } }
    let places = [if at is .Some(pos) { json.number(pos.to_f64()) } else { json.null() } for at in found.positions]
    json.list([p.to_json(found.node), json.list(move places)]).write()
}
/// A document as HTML.
fn write(q: json.Value) -> str fails { doc.Invalid } {
    let p = doc.Pool.new()
    let n = p.from_json(q.value_at("doc"))?
    doc.html.write(p, p.content(n))
}
/// What is on the clipboard after copying a slice.
fn copy(q: json.Value) -> str fails { doc.Invalid } {
    let p = doc.Pool.new()
    let s = p.slice_from_json(q.value_at("slice"))?
    let c = doc.html.copy(mut p, s)
    json.list([json.text(c.html), json.text(c.text)]).write()
}
/// The HTML that a browser has to read for something that is pasted.
fn source(q: json.Value) -> str {
    let asked = ""
    let p = doc.Pool.new()
    let empty = p.create(.Doc) ?? p.words("-")
    let what = doc.html.Pasted { html: text(q, "html"), text: "" }
    let _ = doc.html.paste(mut p, what, p.resolve(empty, 1)) { html =>
        asked = html.clone()
        doc.html.Tree.new("body")
    }
    asked
}
/// The slice that something on the clipboard becomes at a place in a document.
fn paste(q: json.Value) -> str fails { doc.Invalid } {
    let p = doc.Pool.new()
    let n = p.from_json(q.value_at("doc"))?
    let at = p.resolve(n, p.from_units(n, number(q.value_at("at"))))
    let what = doc.html.Pasted { html: text(q, "html"), text: text(q, "text"), is_plain: yes(q, "plain") }
    let nodes = q.value_at("nodes")
    let s = doc.html.paste(mut p, what, at) { html => if nodes.is_null() { doc.html.parse(html) } else { tree(nodes) } } ?? {
        return "nothing"
    }
    p.slice_to_json(s).write()
}
/// The rules for the elements with the same numbers.
fn rules(mut p: doc.Pool, list: json.Value) -> Vec<Option<doc.html.Rule>> fails { doc.Invalid } {
    let out: Vec<Option<doc.html.Rule>> = []
    for v in list.items() {
        let given = v.items()
        if given.is_empty() { out.push(.None); continue }
        out.push(.Some(match given[0].as_str() ?? "" {
            "ignore" => .Ignore
            "skip" => .Skip
            "skipTo" => .SkipTo(number(given[1]))
            "close" => .CloseParent
            "mark" => {
                let marked = p.from_json(given[1])?
                .Mark(p.mark_at(p.marks(marked), 0).to_owned(), number(given[2]))
            }
            "node" => {
                let n = p.from_json(given[1])?
                .Node(p.kind(n).to_owned(), number(given[2]))
            }
            _ => {
                let n = p.from_json(given[1])?
                .Made(p.kind(n).to_owned(), p.content(n))
            }
        }))
    }
    out
}
`;
