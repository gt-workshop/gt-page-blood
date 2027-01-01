// A program of ours that answers questions about grading, as JavaScript that ships and natively. Questions and answers are
// JSON, with positions and offsets in units of UTF-16.
import { build } from '../../../tools/bloodjs/test/build.mjs';
import { native } from '../../../tools/bloodjs/test/native.mjs';
import { world } from './world.mjs';

const source = `
pub fn answer(question: str) -> str {
    try { ask(json.parse(question)?)? } catch { json.Bad { at, wanted } => "failed: wanted $wanted at $at" }
}
fn ask(q: json.Value) -> str fails { json.Bad } {
    match json.field<str>(q, "about")? {
        "prose" => prose(q)?
        "text" => follow(q)?
        "state" => state(q)?
        about => "no questions about $about"
    }
}

@derive(json.Json)
struct Range { start: u64, end: u64 }
@derive(json.Json)
struct Run { start: u64, pos: u64 }
@derive(json.Json)
struct Change { from: u64, to: u64, insert: str }
@derive(json.Json)
struct Shown { text: str, opaque: Vec<Range>, runs: Vec<Run>, edit: Option<Change> = .None }

fn units(text: str, i: u64) -> u64 { chars.units(text[0..i]) }
fn range_in(text: str, r: grader.core.TextRange) -> Range { Range { start: units(text, r.start), end: units(text, r.end) } }

/// Where the prose is in a block of data.
fn prose(q: json.Value) -> str fails { json.Bad } {
    let source = json.field<str>(q, "source")?
    let format: grading.Format = if json.field<str>(q, "format")? == "json" { .Json } else { .Yaml }
    json.encode([range_in(source, r) for r in grading.prose_in(grading.Block { format, source: source.clone() })])
}

/// The text of a document, and of the same document after each of some edits.
fn follow(q: json.Value) -> str fails { json.Bad } {
    let p = doc.Pool.new()
    let known = grading.Known.new()
    let reading = read(p, node_in(q, mut p)?, mut known)
    let out: Vec<Shown> = [show(p, reading, .None)]
    for steps in json.field<Vec<Vec<json.Value>>>(q, "edits")? {
        let before = reading.snapshot.text.clone()
        let d = reading.document
        for s in steps { d = step_in(s, mut p, d)?.apply(mut p, d) ?? fail json.Bad { wanted: "a step that fits" } }
        let edit = reading.follow(p, d)
        if edit is .None { reading = read(p, d, mut known) }
        let change: Option<Change> = if edit is .Some(e) {
            .Some(Change { from: units(before, e.from), to: units(before, e.to), insert: e.insert.clone() })
        } else {
            .None
        }
        out.push(show(p, reading, move change))
    }
    json.encode(out)
}
fn node_in(q: json.Value, mut p: doc.Pool) -> doc.Node fails { json.Bad } {
    p.from_json(json.field<json.Value>(q, "doc")?) ?? fail json.Bad { wanted: "a document" }
}
/// Reads a document with the blocks of data in it.
fn read(p: doc.Pool, d: doc.Node, mut known: grading.Known) -> grading.Reading {
    loop {
        let found = try grading.read(p, d, mut known)
        let unread = match move found { .Ok(snapshot) => return grading.Reading { document: d, snapshot }, .Err(unread) => unread }
        known.learn(unread, [grading.prose_in(block) for block in unread.blocks])
    }
}
fn show(p: doc.Pool, r: grading.Reading, move edit: Option<Change>) -> Shown {
    let text = r.snapshot.text.clone()
    Shown {
        text: text.clone()
        opaque: [range_in(text, range) for range in r.snapshot.opaque]
        runs: [Run { start: units(text, run.start), pos: p.to_units(r.document, run.pos) } for run in r.snapshot.runs]
        edit
    }
}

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
${world}`;
const uses = [
  'chars',
  'doc',
  'doc.decorations',
  'grader.core',
  'grading',
  'json',
];
const theirs = [
  'grader',
  'grader.en',
  'grader.en_us',
  'segments',
  'urls',
  'yaml',
];
// `urls.decode`, which reads the tags of YAML, has no checked build.
const { fast } = await build(source, uses, { onlyFast: true });

/** Each takes a list of questions and gives the answers. */
export const builds = Object.entries({
  fast: (questions) => questions.map(fast.answer),
  native: native(source, [...uses, ...theirs]),
}).map(([name, answer]) => ({
  name,
  ask: (questions) =>
    answer(questions.map((question) => JSON.stringify(question))).map(
      (text, i) => {
        if (/^[[{]/.test(text)) return JSON.parse(text);
        throw new Error(
          `${name} says ${text} to ${JSON.stringify(questions[i])}`
        );
      }
    ),
}));
