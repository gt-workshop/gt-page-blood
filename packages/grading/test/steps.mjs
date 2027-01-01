// The part of our test programs that reads the steps of an edit as the original writes them.

export const steps = `
/// A step as the original writes it, for a document.
fn step_in(v: json.Value, mut p: doc.Pool, d: doc.Node) -> doc.Step fails { json.Bad } {
    let slice = p.slice_from_json(v.get("slice") ?? json.null()) ?? fail json.Bad { wanted: "a slice" }
    let structure = json.optional<bool>(v, "structure")? ?? false
    let kind = json.field<str>(v, "stepType")?
    if kind == "addNodeMark" || kind == "removeNodeMark" {
        return .NodeMark { pos: place(v, "pos", p, d)?, mark: mark_in(v)?, add: kind == "addNodeMark" }
    }
    let from = place(v, "from", p, d)?
    let to = place(v, "to", p, d)?
    match kind {
        "replace" => .Replace { from, to, slice, structure }
        "replaceAround" => {
            let inside = p.node_with(.Doc(.Page), slice.content)
            let insert = p.from_units(inside, json.field<u64>(v, "insert")? + slice.open_start) - slice.open_start
            .ReplaceAround { from, to, gap_from: place(v, "gapFrom", p, d)?, gap_to: place(v, "gapTo", p, d)?, slice, insert, structure }
        }
        "addMark" | "removeMark" => .Mark(doc.MarkRange { from, to, mark: mark_in(v)?, add: kind == "addMark" })
        _ => fail json.Bad { wanted: "a step, not $kind" }
    }
}
fn mark_in(v: json.Value) -> doc.Mark fails { json.Bad } {
    doc.Mark.from_json(json.field<json.Value>(v, "mark")?) ?? fail json.Bad { wanted: "a mark" }
}
fn place(v: json.Value, key: str, p: doc.Pool, d: doc.Node) -> u64 fails { json.Bad } { p.from_units(d, json.field<u64>(v, key)?) }
`;
