// What the tests of documents share: our functions, built both ways. The fast build counts text as JavaScript does, and
// the checked one in bytes, as native code.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { build } from '../../../tools/bloodjs/test/build.mjs';
import { native } from '../../../tools/bloodjs/test/native.mjs';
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
/// What is selected in a tab, and where a comment on it goes. A quote that isn't empty stands for the text that is there.
pub fn select(text: str, tab: u64, from: u64, to: u64, quote: str) -> str {
    let p = doc.Pool.new()
    let t = match try google.read_document(mut p, parsed(text)) { .Ok(d) => d.tabs[tab].clone(), .Err(_) => return "" }
    let (start, end) = (p.from_units(t.content, from), p.from_units(t.content, to))
    let now = google.selected(p, t.content, start, end)
    if !quote.is_empty() { now = .Some(google.Selected { quote: quote.clone(), from: start, to: end }) }
    let .Some(s) = now else { return "" }
    let o = json.object()
    o.put("quote", json.text(s.quote))
    if google.range_of(p, t, s) is .Some(range) { o.put("range", google.Range.to_json(range)) }
    o.done().write()
}

/// The tab of each comment, and where all quotes are in each tab.
pub fn find_quotes(text: str, comments: str) -> str {
    let p = doc.Pool.new()
    let tabs = match try google.read_document(mut p, parsed(text)) { .Ok(d) => d.tabs, .Err(_) => return "" }
    let threads = [thread_of(v) for v in parsed(comments).items()]
    let quotes = [google.Quote { id: t.post.id.clone(), quote: t.quote.clone() } for t in threads]
    let found = google.comment_tabs(p, [(t.id.clone(), t.content) for t in tabs], threads)
    let o = json.object()
    o.put("tabs", json.list([json.text("$id $tab") for (id, tab) in found.entries()]))
    o.put("places", json.list([json.list([json.text(told(p, t, at)) for at in google.quote_places(p, t.content, quotes)]) for t in tabs]))
    o.done().write()
}
fn told(p: doc.Pool, t: google.Tab, at: google.QuotePlace) -> str {
    let (id, from, to) = (at.id.clone(), p.to_units(t.content, at.from), p.to_units(t.content, at.to))
    "$id $from $to"
}
fn thread_of(v: json.Value) -> google.Thread {
    let post = google.Post { id: text_in(v, "id"), author: "", is_mine: false, text: "", created: "" }
    google.Thread { post, quote: text_in(v, "quote"), is_resolved: v.get("resolved") is .Some(r) && r.as_bool() == .Some(true), replies: [] }
}
fn text_in(v: json.Value, key: str) -> str { if v.get(key) is .Some(found) { found.as_str() ?? "" } else { "" } }
fn node_of(mut p: doc.Pool, text: str) -> doc.Node { match try p.from_json(parsed(text)) { .Ok(n) => n, .Err(_) => p.node(.Title, []) } }
`;
/** Stands between the parts of a question for the native program, and is in none of them. */
const BETWEEN = '\u{10fffe}';
const answering = `${source}
fn answer(question: str) -> str {
    let q = question.split("\\u{10fffe}")
    match q[0] {
        "read" => read(q[1])
        "write" => write(q[1], q[2])
        "merge" => merge(q[1], q[2], q[3], q[4], q[5] == "true")
        "select" => select(q[1], number(q[2]), number(q[3]), number(q[4]), q[5])
        _ => find_quotes(q[1], q[2])
    }
}
fn number(text: str) -> u64 { std.text.parse_u64(text) ?? 0 }
`;

const uses = ['json', 'google'];
const { fast, checked: real } = await build(source, uses);
/** What the checked build was asked, and what it said. */
const asked = [];
const checked = Object.fromEntries(
  ['read', 'write', 'merge', 'select', 'findQuotes'].map((name) => [
    name,
    (...args) => {
      const answer = real[name](...args);
      asked.push({ question: [name, ...args].join(BETWEEN), answer });
      return answer;
    },
  ])
);
/** Our functions in both builds. */
export const ours = { fast, checked };

/** Ends a file of tests: native code has to say all that the checked build said. */
export function natively() {
  const ask = native(answering, uses);
  test('native code says the same', () => {
    assert.ok(asked.length > 50, `only ${asked.length} questions`);
    const answers = ask(asked.map(({ question }) => question));
    for (const [i, { question, answer }] of asked.entries())
      assert.equal(answers[i], answer, question.slice(0, 2000));
  });
}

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
        throw new Error(`Run it again with SEED=${own}\n${error.message}`, {
          cause: error,
        });
      }
    }
  });
}
