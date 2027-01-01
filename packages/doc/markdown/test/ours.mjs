// The package built from Blood, both ways, with documents going in and out as JSON.
import { build } from '../../../../tools/bloodjs/test/build.mjs';
import { remembered } from '../../../../tools/bloodjs/test/native.mjs';

const program = String.raw`
/// A document as JSON, or the line and the column of a mistake, or nothing.
pub fn read(text: str, way: str) -> str {
    let p = doc.Pool.new()
    let node = match way {
        "md" => doc.markdown.read(mut p, text)
        "paste" => doc.markdown.read_pasted(mut p, text) ?? { return "null" }
        "mdx" => doc.markdown.read_mdx(mut p, text) catch { markdown.Mistake { line, column, .. } => return place(line, column) }
        _ => doc.markdown.read_source(mut p, text) catch { markdown.Mistake { line, column, .. } => return place(line, column) }
    }
    p.to_json(node).write()
}
fn place(line: u64, column: u64) -> str {
    let o = json.object()
    o.put("line", json.number(line.to_f64()))
    o.put("column", json.number(column.to_f64()))
    o.done().write()
}

/// Where the blocks of a file are, or nothing when it has a mistake.
pub fn places(text: str, way: str) -> str {
    let p = doc.Pool.new()
    let found = doc.markdown.read_placed(mut p, text, if way == "md" { .Markdown } else { .Mdx }) catch {
        markdown.Mistake { .. } => return "null"
    }
    json.list([json.list([units(text, one.from), units(text, one.to)]) for one in found.places]).write()
}
fn units(text: str, at: u64) -> json.Value { json.number(chars.units(text[0..at]).to_f64()) }

/// A node that is given as JSON, written as Markdown.
pub fn write(node: str, form: str, landscape: str) -> str fails { json.Bad, doc.Invalid } {
    let p = doc.Pool.new()
    let root = node_in(mut p, node)?
    let as_form: doc.markdown.Form = match form { "md" => .Markdown, "mdx" => .Mdx, _ => .Source }
    if landscape.is_empty() { doc.markdown.write(p, root, as_form) } else { doc.markdown.write_with(p, root, as_form, landscape) }
}
fn node_in(mut p: doc.Pool, text: str) -> doc.Node fails { json.Bad, doc.Invalid } { p.from_json(json.parse(text)?)? }
fn node_out(p: doc.Pool, n: Option<doc.Node>) -> str { if n is .Some(node) { p.to_json(node).write() } else { "null" } }

/// A document with its old source made into elements, or nothing when it stays the same one.
pub fn upgrade(node: str) -> str fails { json.Bad, doc.Invalid } {
    let p = doc.Pool.new()
    let root = node_in(mut p, node)?
    let next = doc.markdown.upgrade(mut p, root)
    if next != root { assert(doc.markdown.has_old_source(p, root)) }
    node_out(p, if next == root { Option<doc.Node>.None } else { .Some(next) })
}

fn element_of(p: doc.Pool, n: doc.Node) -> doc.Element {
    match p.kind(n) { .MdxComponent(element) | .MdxSpan(element) => element.clone(), _ => doc.Element { name: "", open: "", close: "" } }
}
fn value_out(value: Option<script.Literal>) -> json.Value {
    match value {
        .None => json.null()
        .Some(.Bool(on)) => json.boolean(on)
        .Some(.Number(x)) => json.number(x)
        .Some(.Text(text)) => json.text(text)
        .Some(.Texts(texts)) => json.list([json.text(text) for text in texts])
    }
}
/// The attributes of an element, and the values of some of them.
pub fn props(node: str, names: str) -> str fails { json.Bad, doc.Invalid } {
    let p = doc.Pool.new()
    let element = element_of(p, node_in(mut p, node)?)
    let all: Vec<json.Value> = []
    let .Some(given) = doc.markdown.props_in(element) else { return "null" }
    for one in given {
        let .Some(prop) = one else { all.push(json.null()); continue }
        let o = json.object()
        o.put("name", json.text(prop.name))
        o.put("from", units(element.open, prop.from))
        o.put("to", units(element.open, prop.to))
        o.put("value", value_out(prop.value))
        all.push(o.done())
    }
    let own = doc.markdown.Props.of(element)
    let values = [value_out(own.get(name)) for name in names.split(" ")]
    json.list([json.list(all), json.list(values)]).write()
}

/// What a component is on a documentation site, with the names that the original has for that.
pub fn docs_block(node: str, source: Option<str>) -> str fails { json.Bad, doc.Invalid } {
    let p = doc.Pool.new()
    let .Some(block) = doc.markdown.docs_block(p, node_in(mut p, node)?, source) else { return "null" }
    let o = json.object()
    match block {
        .Files => o.put("kind", json.text("Files"))
        .Accordions => o.put("kind", json.text("Accordions"))
        .Cards => o.put("kind", json.text("Cards"))
        .Card { title, description, link } => {
            o.put("kind", json.text("Card"))
            o.put("label", json.text(title))
            json.put_some(mut o, "description", description)
            json.put_some(mut o, "href", link)
        }
        .Accordion { title, is_open } => {
            o.put("kind", json.text("Accordion"))
            o.put("label", json.text(title))
            o.put("defaultOpen", json.boolean(is_open))
        }
        .Folder { name, is_open } => {
            o.put("kind", json.text("Folder"))
            o.put("label", json.text(name))
            o.put("defaultOpen", json.boolean(is_open))
        }
        .File { name } => {
            o.put("kind", json.text("File"))
            o.put("label", json.text(name))
        }
        .Callout { tone, title } => {
            o.put("kind", json.text("Callout"))
            o.put("tone", json.text(match tone { .Info => "info", .Tip => "tip", .Success => "success", .Warning => "warning", .Error => "error" }))
            json.put_some(mut o, "label", title)
        }
        .Video { src } => {
            o.put("kind", json.text("Video"))
            o.put("src", json.text(src))
        }
    }
    o.done().write()
}
/// The opening tag with another label or description.
pub fn edit_item(node: str, part: str, text: str) -> Option<str> fails { json.Bad, doc.Invalid } {
    let p = doc.Pool.new()
    let n = node_in(mut p, node)?
    .Some((doc.markdown.edit_item(p, n, if part == "label" { .Label } else { .Description }, text)?).open.clone())
}

pub fn tabs(node: str) -> str fails { json.Bad, doc.Invalid } {
    let p = doc.Pool.new()
    let .Some(own) = doc.markdown.tabs(p, node_in(mut p, node)?) else { return "null" }
    let o = json.object()
    o.put("labels", json.list([json.text(label) for label in own.labels]))
    o.put("editable", json.boolean(own.can_edit))
    o.done().write()
}
pub fn rename_tab(node: str, index: u64, label: str) -> str fails { json.Bad, doc.Invalid } {
    let p = doc.Pool.new()
    let n = node_in(mut p, node)?
    let next = doc.markdown.rename_tab(mut p, n, index, label)
    node_out(p, next)
}
pub fn add_tab(node: str, label: str) -> str fails { json.Bad, doc.Invalid } {
    let p = doc.Pool.new()
    let n = node_in(mut p, node)?
    let next = doc.markdown.add_tab(mut p, n, label)
    node_out(p, next)
}
pub fn remove_tab(node: str, index: u64) -> str fails { json.Bad, doc.Invalid } {
    let p = doc.Pool.new()
    let n = node_in(mut p, node)?
    let next = doc.markdown.remove_tab(mut p, n, index)
    node_out(p, next)
}

/// Selections are texts such as 'text 3 5', 'node 4' and 'all'.
fn selection_in(p: doc.Pool, root: doc.Node, text: str) -> doc.Selection {
    let parts: Vec<u64> = [std.num.parse_u64(part) ?? 0 for part in text.split(" ")]
    if text == "all" { return p.select_all(root) }
    let from = p.from_units(root, parts[1])
    if text.starts_with("node") { return p.select_node(root, from) ?? p.select_all(root) }
    .Text { anchor: from, head: p.from_units(root, parts[2]) }
}
fn selection_out(p: doc.Pool, root: doc.Node, s: doc.Selection) -> str {
    match s {
        .Text { anchor, head } => {
            let (from, to) = (p.to_units(root, anchor), p.to_units(root, head))
            "text $from $to"
        }
        .Node { from, .. } => {
            let at = p.to_units(root, from)
            "node $at"
        }
        .All { .. } => "all"
    }
}
fn state_in(mut p: doc.Pool, root: str, selection: str) -> doc.State fails { json.Bad, doc.Invalid } {
    let node = node_in(mut p, root)?
    let state = doc.State.new(p, node)
    state.selection = selection_in(p, node, selection)
    state
}
/// An edit as a list: the document after it, what is selected then, and whether it scrolls and is undone by itself.
fn edit_out(mut p: doc.Pool, mut tr: doc.Transaction) -> json.Value {
    let selection = tr.selection(p)
    json.list([p.to_json(tr.doc), json.text(selection_out(p, tr.doc, selection)), json.boolean(tr.scroll_into_view), json.boolean(tr.close_history)])
}

pub fn close_tab(root: str, selection: str, pos: u64, index: u64, active: u64) -> str fails { json.Bad, doc.Invalid } {
    let p = doc.Pool.new()
    let state = state_in(mut p, root, selection)?
    let at = p.from_units(state.doc, pos)
    let .Some(closed) = doc.markdown.close_tab(state, mut p, at, index, active) else { return "null" }
    json.list([edit_out(mut p, mut closed.tr), json.number(closed.active.to_f64())]).write()
}

fn target_at(p: doc.Pool, root: doc.Node, pos: Option<u64>) -> Option<doc.markdown.Target> {
    let at = p.from_units(root, pos?)
    .Some(doc.markdown.Target { node: p.node_at(root, at)?, pos: at })
}
pub fn target_source(root: str, pos: Option<u64>) -> str fails { json.Bad, doc.Invalid } {
    let p = doc.Pool.new()
    let node = node_in(mut p, root)?
    doc.markdown.target_source(p, target_at(p, node, pos))
}
pub fn tabs_template() -> str { doc.markdown.tabs_template() }
/// An edit, or the text of an error.
pub fn edit_source(root: str, selection: str, pos: Option<u64>, source: str, is_document: bool) -> str fails { json.Bad, doc.Invalid } {
    let p = doc.Pool.new()
    let state = state_in(mut p, root, selection)?
    let request = doc.markdown.SourceRequest { doc: state.doc, selection: state.selection, target: target_at(p, state.doc, pos) }
    let edited = if is_document {
        try doc.markdown.edit_document(state, mut p, request, source)
    } else {
        try doc.markdown.edit_source(state, mut p, request, source)
    }
    match edited {
        .Ok(tr) => edit_out(mut p, mut tr).write()
        .Err(e) => json.text(e.text()).write()
    }
}
pub fn render_line(root: str, selection: str, pos: u64) -> str fails { json.Bad, doc.Invalid } {
    let p = doc.Pool.new()
    let state = state_in(mut p, root, selection)?
    let .Some(target) = target_at(p, state.doc, .Some(pos)) else { return "null" }
    let .Some(tr) = doc.markdown.render_line(state, mut p, target) else { return "null" }
    edit_out(mut p, mut tr).write()
}

pub fn selected_images(root: str, selection: str) -> str fails { json.Bad, doc.Invalid } {
    let p = doc.Pool.new()
    let state = state_in(mut p, root, selection)?
    json.list([json.number(p.to_units(state.doc, at).to_f64()) for at in doc.markdown.selected_images(p, state.doc, state.selection)]).write()
}
pub fn is_blank_page(root: str) -> bool fails { json.Bad, doc.Invalid } {
    let p = doc.Pool.new()
    doc.markdown.is_blank_page(p, node_in(mut p, root)?)
}
`;
const uses = ['chars', 'json', 'script', 'markdown', 'doc', 'doc.markdown'];
const builds = await build(program, uses);
export const { fast } = builds;
/** `natively` ends the tests: native code has to say all that the checked build said. */
export const { checked, natively } = remembered(program, uses, builds.checked);
