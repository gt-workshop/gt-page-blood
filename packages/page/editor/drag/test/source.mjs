// Ours, asked with texts in JSON.
export const packages = ['page'];

export const source = String.raw`
pub fn answer(q: Vec<str>) -> str {
    let p = doc.Pool.new()
    let now = doc.State.new(p, p.from_json(json.parse(q[1]) ?? json.null()) ?? p.node(.Doc(.Page), []))
    let from = p.from_units(now.doc, q[2].parse_u64() ?? 0)
    match q[0] {
        "drag" => drag(now, mut p, from, json.try_decode<Seen>(q[3]) ?? Seen {})
        "move" => after(now, mut p, from, p.from_units(now.doc, q[3].parse_u64() ?? 0)).write()
        _ => "null"
    }
}

/// What the window shows while somebody drags an image, and where they go with it.
@derive(json.Json)
struct Seen { paper: Box = .{}, window: Box = .{}, blocks: Vec<Block> = [], points: Vec<Point> = [] }
@derive(json.Json)
struct Box { left: f64 = 0.0, top: f64 = 0.0, right: f64 = 0.0, bottom: f64 = 0.0 }
@derive(json.Json)
struct Block { at: u64, area: Box }
/// The view finds a position there, unless the point is somewhere else. A point can be in no node but the document.
@derive(json.Json)
struct Point { x: f64, y: f64, pos: Option<u64> = .None, inside: Option<u64> = .None }

fn bounds(b: Box) -> view.Bounds { view.Bounds { left: b.left, top: b.top, right: b.right, bottom: b.bottom } }
fn box_of(blocks: Vec<Block>, at: u64) -> Option<view.Bounds> {
    for b in blocks { if b.at == at { return .Some(bounds(b.area)) } }
    .None
}

fn drag(now: doc.State, mut p: doc.Pool, from: u64, seen: Seen) -> str {
    let root = now.doc
    let blocks = [Block { at: p.from_units(root, b.at), area: b.area } for b in seen.blocks]
    let out: Vec<json.Value> = []
    let gap: Option<u64> = .None
    for point in seen.points {
        let (x, y) = page.editor.drag.nearest_point(bounds(seen.paper), point.x, point.y)
        gap = gap_below(p, root, from, point, blocks)
        let line: Option<page.editor.drag.Line> = if gap is .Some(at) { page.editor.drag.line_at(p, root, at, bounds(seen.window)) { pos => box_of(blocks, pos) } } else { .None }
        let shown = if line is .Some(l) { json.list([json.number(l.left), json.number(l.top), json.number(l.width)]) } else { json.null() }
        out.push(json.list([json.number(x), json.number(y), shown]))
    }
    json.list([json.list(out), if gap is .Some(to) { after(now, mut p, from, to) } else { json.null() }]).write()
}
fn gap_below(p: doc.Pool, root: doc.Node, from: u64, point: Point, blocks: Vec<Block>) -> Option<u64> {
    let pos = p.from_units(root, point.pos?)
    let inside: Option<u64> = if point.inside is .Some(at) { .Some(p.from_units(root, at)) } else { .None }
    let gap = page.editor.drag.gap_at(p, root, pos, inside, point.y) { at => box_of(blocks, at) }
    if gap is .Some(to) && page.editor.drag.can_move(p, root, from, to) { gap } else { .None }
}

/// The document after an image has moved, and what is selected then.
fn after(now: doc.State, mut p: doc.Pool, from: u64, to: u64) -> json.Value {
    let .Some(tr) = page.editor.drag.move_image(now, mut p, from, to) else { return json.null() }
    let next = now.clone()
    let scrolls = tr.scroll_into_view
    next.apply(mut p, mut tr, 0)
    let .Node { from: at, .. } = next.selection else { return json.null() }
    json.list([p.to_json(next.doc), json.number(p.to_units(next.doc, at).to_f64()), json.boolean(scrolls)])
}
`;
