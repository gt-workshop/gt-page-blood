// The package built from Blood, both ways, with documents going in and out as JSON.
import { build } from '../../../../tools/bloodjs/test/build.mjs';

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

/// A node that is given as JSON, written as Markdown.
pub fn write(node: str, form: str, landscape: str) -> str fails { json.Bad, doc.Invalid } {
    let p = doc.Pool.new()
    let root = p.from_json(json.parse(node)?)?
    let as_form: doc.markdown.Form = match form { "md" => .Markdown, "mdx" => .Mdx, _ => .Source }
    if landscape.is_empty() { doc.markdown.write(p, root, as_form) } else { doc.markdown.write_with(p, root, as_form, landscape) }
}
`;
export const { fast, checked } = await build(program, [
  'json',
  'markdown',
  'doc',
  'doc.markdown',
]);
