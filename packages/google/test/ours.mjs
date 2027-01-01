// What the tests of documents share: our functions, built both ways. The fast build counts text as JavaScript does, and
// the checked one in bytes, as native code.
import { test } from 'node:test';
import { build } from '../../../tools/bloodjs/test/build.mjs';
import { Chance, seed } from '../../doc/test/random.mjs';

const source = String.raw`
fn parsed(text: str) -> json.Value { match try json.parse(text) { .Ok(v) => v, .Err(_) => json.null() } }

/// A document that we read, as the original has it. The list and the level of a paragraph are missing.
fn shown(p: doc.Pool, d: google.Document) -> json.Value {
    let o = json.object()
    o.put("id", json.text(d.id))
    o.put("title", json.text(d.title))
    if d.revision is .Some(revision) { o.put("revisionId", json.text(revision)) }
    o.put("tabs", json.list([shown_tab(p, t) for t in d.tabs]))
    o.done()
}
fn shown_tab(p: doc.Pool, t: google.Tab) -> json.Value {
    let o = json.object()
    o.put("id", json.text(t.id))
    o.put("title", json.text(t.title))
    o.put("depth", json.number(t.depth.to_f64()))
    o.put("content", p.to_json(t.content))
    o.put("paragraphs", json.list([shown_place(at) for at in t.paragraphs]))
    o.put("details", json.list([shown_detail(d) for d in t.details]))
    o.done()
}
fn shown_place(at: google.Paragraph) -> json.Value {
    let o = json.object()
    o.put("start", json.number(at.start.to_f64()))
    o.put("end", json.number(at.end.to_f64()))
    o.put("inTable", json.boolean(at.in_table))
    if at.is_protected { o.put("protected", json.boolean(true)) }
    if at.is_uncertain { o.put("invalidOffsets", json.boolean(true)) }
    o.done()
}
fn shown_detail(d: google.Detail) -> json.Value {
    let o = json.object()
    o.put("label", json.text(d.label))
    o.put("text", json.text(d.text))
    o.put("header", json.boolean(d.is_header))
    o.done()
}
/// Reads a document, and gives it or why it can't be read. Everything in it has to be as the rules of documents say.
pub fn read(text: str) -> str {
    let p = doc.Pool.new()
    match try google.read_document(mut p, parsed(text)) {
        .Ok(d) => {
            for t in d.tabs { assert (try p.check(t.content)) is .Ok(()) }
            shown(p, d).write()
        }
        .Err(why) => "$why"
    }
}

/// What we send to Google so that the first tab of a document becomes the next one, or nothing when Google can't do that.
pub fn write(text: str, next: str) -> str {
    let p = doc.Pool.new()
    let tabs = match try google.read_document(mut p, parsed(text)) { .Ok(d) => d.tabs, .Err(_) => return "" }
    let wanted = match try p.from_json(parsed(next)) { .Ok(n) => n, .Err(_) => return "" }
    let .Ok(patch) = try google.write_changes(p, tabs[0], wanted) else { return "" }
    let o = json.object()
    o.put("requests", json.list([google.Change.to_json(c) for c in patch.changes]))
    o.put("inline", json.boolean(patch.is_inline))
    o.done().write()
}

/// Two versions of a document as one, or what else comes of them. The one before can be missing.
pub fn merge(base: str, ours: str, theirs: str, before: str, is_uncertain: bool) -> str {
    let p = doc.Pool.new()
    let last: Option<doc.Node> = if before.is_empty() { .None } else { .Some(node_of(mut p, before)) }
    let all = google.Versions { base: node_of(mut p, base), ours: node_of(mut p, ours), theirs: node_of(mut p, theirs), is_uncertain, before: last }
    match google.merge(mut p, all) {
        .Both(n) => p.to_json(n).write()
        .ByGoogle => "target"
        .Neither => ""
    }
}
fn node_of(mut p: doc.Pool, text: str) -> doc.Node { match try p.from_json(parsed(text)) { .Ok(n) => n, .Err(_) => p.node(.Title, []) } }
`;

const { fast, checked } = await build(source, ['json', 'google']);
/** Our functions in both builds. */
export const ours = { fast, checked };

const times = Number(process.env.RUNS ?? 1);

/**
 * Runs something many times, each with a seed of its own, which a failure tells. The checked build is much slower, so it
 * gets fewer runs. `RUNS=20` makes it 20 times as many.
 */
export function runs(name, count, compare) {
  test(name, () => {
    for (let i = 0; i < count * times; i++) {
      const own = (seed + i * 7919) >>> 0;
      try {
        compare(fast, new Chance(own));
        if (i < (count * times) / 8) compare(checked, new Chance(own));
      } catch (error) {
        throw new Error(`Run it again with SEED=${own}\n${error.message}`, { cause: error });
      }
    }
  });
}
