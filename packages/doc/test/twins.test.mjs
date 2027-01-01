// Documents change in the same way in the app and on the website, whatever is in them and whatever somebody does.
// Natively their nodes are numbers in a pool, and in JavaScript objects. `doc.test.mjs` compares both with ProseMirror.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { twins } from '../../../tools/bloodjs/test/twins.mjs';
import { Chance, randomDocument, seed } from './random.mjs';

const play = twins(
  `namespace demo

/// A document that is edited, and those that it can take something from.
@derive(doc.Holder)
struct Desk { now: doc.State, others: Vec<doc.Node>, time: u64 = 1000 }

/// Makes one edit in each step, and begins with the next of the given documents every now and then. So it does when
/// something was left that no document can have, such as a table without rows, which ProseMirror lets somebody make too.
pub fn play(mut r: std.rand.Rng, steps: u64, given: str) needs { twins.Out } {
    let p = doc.Pool.new()
    let others: Vec<doc.Node> = []
    for text in given.split("\\n") {
        let made = json.parse(text) catch { _ => return twins.Out.say("problem", "This isn't JSON: $text") }
        others.push(p.from_json(made) catch { e => return twins.Out.say("problem", "No document, for $e: $text") })
    }
    let d = Desk { now: doc.State.new(p, others[0]), others }
    let (i, left) = (0u64, 0u64)
    for _ in 0..steps {
        if left == 0 {
            d.now = doc.State.new(p, d.others[i % d.others.len()])
            i += 1
            left = 16
        }
        left -= 1
        let was = d.now.doc
        let what = if r.below(2) == 0 { EDITS[r.below(EDITS.len())] } else { CHANGES[r.below(CHANGES.len())] }
        twins.Out.step(what)
        d.time += [20u64, 300, 2000][r.below(3)]
        let made = edit(mut r, mut p, d, what)
        if made is .Some(tr) {
            d.now.apply(mut p, mut tr, d.time)
            tell_moved(mut r, p, tr, was)
        }
        tell(mut r, mut p, d.now, was)
        if (try p.check(d.now.doc)) is .Err(e) {
            twins.Out.say("broken", "$e")
            left = 0
        }
        // Natively nothing else stays. Whoever reads a node that is gone stops there.
        p.keep_only(doc.Held.of(d))
    }
}

const EDITS: Vec<str> = [
    "undo", "undo", "redo", "enter", "exit code", "delete backward", "delete forward", "select all", "to the start"
    "to the end", "toggle a mark", "toggle a mark", "wrap", "lift", "change the block", "make a list", "sink"
    "lift an item", "split an item", "resize", "several", "several", "several"
]
const CHANGES: Vec<str> = [
    "select", "select", "select", "type", "type", "type somewhere", "replace", "replace a range", "replace with a node"
    "delete", "delete a range", "insert", "mark", "mark", "unmark", "unmark a type", "clear", "other blocks"
    "other markup", "other attributes", "split", "join", "paste", "paste a node", "other format"
]
const TEXTS: Vec<str> = ["a", "b ", "é", "漢", "😀", "e\\u{301}x", "one two", ""]

/// An edit, or nothing when it can't be made here.
fn edit(mut r: std.rand.Rng, mut p: doc.Pool, d: Desk, what: str) -> Option<doc.Transaction> {
    let s = d.now
    let command: doc.BaseCommand = match what {
        "undo" => return s.undo(mut p)
        "redo" => return s.redo(mut p)
        "toggle a mark" => { let mark = any_mark(mut r); return s.toggle_mark(mut p, mark) }
        "wrap" => { let kind = any_kind(mut r); return s.wrap_in(mut p, kind) }
        "lift" => return s.lift(mut p)
        "change the block" => { let kind = any_kind(mut r); return s.set_block_type(mut p, kind) }
        "make a list" => return s.wrap_in_list(mut p, if r.below(2) == 0 { .BulletList } else { .OrderedList(2.0) })
        "sink" => return s.sink_list_item(mut p)
        "lift an item" => return s.lift_list_item(mut p)
        "split an item" => return s.split_list_item(mut p)
        "resize" => {
            let change = [doc.SizeChange.Increase, .Decrease, .Points(9.5)][r.below(3)]
            return s.change_font_size(mut p, change) { _, _ => .Some(11.0) }
        }
        "enter" => .Enter
        "exit code" => .ExitCode
        "delete backward" => .Backspace
        "delete forward" => .Delete
        "select all" => .SelectAll
        "to the start" => .TextblockStart
        "to the end" => .TextblockEnd
        _ => return s.edit { tr => try change(mut r, mut p, mut tr, d.others, what) }
    }
    s.run(mut p, command, r.below(2) == 0)
}
/// Changes something in the document of \`tr\`, as it is after what was changed before.
fn change(
    mut r: std.rand.Rng, mut p: doc.Pool, mut tr: doc.Transaction, others: [doc.Node], what: str
) -> () fails { doc.ReplaceError } {
    if what == "several" {
        for _ in 0..2 + r.below(3) {
            let next = CHANGES[r.below(CHANGES.len())]
            change(mut r, mut p, mut tr, others, next)?
        }
        return
    }
    let (a, b) = (place(mut r, p, tr.doc), place(mut r, p, tr.doc))
    let (from, to) = (std.num.min(a, b), std.num.max(a, b))
    let other = others[r.below(others.len())]
    let (c, d) = (place(mut r, p, other), place(mut r, p, other))
    let with_parents = r.below(5) == 0
    let piece = p.slice(other, std.num.min(c, d), std.num.max(c, d), with_parents)
    let node = any_node(mut r, p, other)
    let whole = p.fragment([node])
    let (kind, mark, text) = (any_kind(mut r), any_mark(mut r), TEXTS[r.below(TEXTS.len())].clone())
    let depth = 1 + r.below(2)
    match what {
        "select" => {
            let (start, end) = (p.resolve(tr.doc, a), p.resolve(tr.doc, b))
            tr.set_selection(match r.below(8) {
                0 => p.select_all(tr.doc)
                1 | 2 => p.select_node(tr.doc, a) ?? p.selection_near(start, .Before)
                3 | 4 => p.selection_near(start)
                _ => p.selection_between(start, end)
            })
        }
        "type" => tr.insert_text(mut p, text)?
        "type somewhere" => tr.insert_text_at(mut p, text, from, to)?
        "replace" => tr.replace(mut p, from, to, piece)?
        "replace a range" => tr.replace_range(mut p, from, to, piece)?
        "replace with a node" => tr.replace_range_with(mut p, from, to, node)?
        "delete" => tr.delete(mut p, from, to)?
        "delete a range" => tr.delete_range(mut p, from, to)?
        "insert" => tr.insert(mut p, from, whole)?
        "mark" => tr.add_mark(mut p, from, to, mark)?
        "unmark" => tr.remove_mark(mut p, from, to, mark)?
        "unmark a type" => tr.remove_mark_type(mut p, from, to, mark.r#type())?
        "clear" => tr.remove_marks(mut p, from, to)?
        "other blocks" => tr.set_block_type(mut p, from, to, kind)?
        "other markup" => tr.set_node_markup(mut p, place_before(mut r, p, tr.doc, { t => !t.is_text() }), kind)?
        "other attributes" => tr.set_attributes(mut p, place_before(mut r, p, tr.doc, { t => !t.is_text() }), kind)?
        "split" => tr.split(mut p, from, depth)?
        "join" => tr.join(mut p, place_before(mut r, p, tr.doc, { t => t.is_block() }))?
        "paste" => tr.replace_selection(mut p, piece)?
        "paste a node" => tr.replace_selection_with(mut p, node, with_parents)?
        "other format" => tr.set_format(mut p, if depth == 1 { .Page } else { .Mdx })?
        _ => ()
    }
}

/// A place in a document, which is the same one whatever its texts are measured in.
fn place(mut r: std.rand.Rng, p: doc.Pool, root: doc.Node) -> u64 {
    let at = p.from_units(root, r.below(p.to_units(root, p.content(root).size()) + 1))
    // Half of a character has a place of its own in JavaScript.
    if p.is_edge(root, at) { at } else { at - 1 }
}
/// The place before one of the nodes that have such a type.
fn place_before(mut r: std.rand.Rng, p: doc.Pool, root: doc.Node, is_it: |doc.Type| -> bool) -> u64 {
    let all: Vec<u64> = []
    p.descendants(root) { n, at, _, _ =>
        if is_it(p.type_of(n)) { all.push(at) }
        true
    }
    if all.is_empty() { 0 } else { all[r.below(all.len())] }
}
fn any_node(mut r: std.rand.Rng, p: doc.Pool, root: doc.Node) -> doc.Node {
    let all: Vec<doc.Node> = []
    p.descendants(root) { n, _, _, _ =>
        all.push(n)
        true
    }
    all[r.below(all.len())]
}
fn any_mark(mut r: std.rand.Rng) -> doc.Mark {
    let id = if r.below(2) == 0 { "1" } else { "2" }
    match r.below(11) {
        0 => .Link { href: "https://a.b", title: if id == "1" { .Some("t") } else { .None } }
        1 => .Em
        2 => .Strong
        3 => .Underline
        4 => .Strike
        5 => .Code
        6 => .MdxInline(id == "1")
        7 => .FontSize(10.5)
        8 => .GoogleInsert(id)
        9 => .GoogleDelete(id)
        _ => .GoogleComment(id)
    }
}
fn any_kind(mut r: std.rand.Rng) -> doc.Kind {
    let element = doc.Element { name: "Box", open: "<Box>", close: "</Box>", compact: r.below(3) == 0 }
    match r.below(20) {
        0 => .Doc(.Mdx)
        1 | 2 => .Paragraph
        3 => .Blockquote
        4 => .HorizontalRule
        5 => .Heading(1 + r.below(6).to_u8())
        6 => .CodeBlock("js")
        7 => .Image { src: "a.png", alt: .Some("é"), title: .None }
        8 => .HardBreak
        9 => .OrderedList(3.0)
        10 => .BulletList
        11 => .ListItem
        12 => .MdxComponent(element)
        13 => .MdxSpan(element)
        14 => .MdxBlock(r.below(2) == 0)
        15 => .Title
        16 => .GoogleTable
        17 => .GoogleRow
        18 => .GoogleCell { colspan: 2.0, rowspan: 1.0 }
        _ => .GoogleObject { id: "1", label: "chip" }
    }
}

/// Says what the document is now, and what somebody finds at some places in it.
fn tell(mut r: std.rand.Rng, mut p: doc.Pool, s: doc.State, was: doc.Node) needs { twins.Out } {
    let root = s.doc
    if root != was {
        twins.Out.say("document", p.to_json(root).write())
        twins.Out.say("html", doc.html.write(p, p.content(root)))
    }
    let marks = if s.stored_marks is .Some(marks) { p.marks_to_json(marks).write() } else { "none" }
    let kind = match s.selection { .Text { .. } => "text", .Node { .. } => "node", .All { .. } => "all" }
    let (anchor, head) = (p.to_units(root, s.selection.anchor()), p.to_units(root, s.selection.head()))
    twins.Out.say("selected", "$kind $anchor $head, next marks: $marks")
    twins.Out.say("history", "\${s.history.can_undo()} \${s.history.can_redo()}")
    let (a, b) = (place(mut r, p, root), place(mut r, p, root))
    let (from, to) = (std.num.min(a, b), std.num.max(a, b))
    let piece = p.slice(root, from, to, r.below(4) == 0)
    twins.Out.say("piece", p.slice_to_json(piece).write())
    twins.Out.say("text", p.text_between(root, from, to, .{ blocks: "|", leaves: "*" }))
    let mark = any_mark(mut r)
    let has = p.range_has_mark(root, from, to, mark)
    twins.Out.say("marked", "$mark $has \${p.range_has_mark_type(root, from, to, mark.r#type())}")
    if p.drop_point(root, from, piece) is .Some(at) { twins.Out.say("drop", "\${p.to_units(root, at)}") }
    let (before, now) = (p.content(was), p.content(root))
    if p.find_diff_start(before, now) is .Some(at) { twins.Out.say("parts", "\${p.to_units(was, at)}") }
    if p.find_diff_end(before, now) is .Some(end) {
        twins.Out.say("meets", "\${p.to_units(was, end.a)} \${p.to_units(root, end.b)}")
    }
}
/// Says where some places went.
fn tell_moved(mut r: std.rand.Rng, p: doc.Pool, tr: doc.Transaction, was: doc.Node) needs { twins.Out } {
    for _ in 0..3u64 {
        let at = place(mut r, p, was)
        for side in [doc.Side.Before, .After] {
            let to = tr.mapping.map_result(at, side)
            twins.Out.say("moved", "\${p.to_units(was, at)} to \${p.to_units(tr.doc, to.pos)}")
            twins.Out.say("gone", "\${to.deleted()} \${to.deleted_after()}")
        }
    }
}`,
  ['json', 'doc', 'doc.html']
);

test('documents change in the same way in the app and on the website', async () => {
  const c = new Chance(seed);
  const given = Array.from({ length: 50 }, () =>
    JSON.stringify(randomDocument(c).toJSON())
  );
  const said = await play({
    seed: seed % 1e6,
    steps: 800,
    given: given.join('\n'),
  });
  // Most of what is tried has to be possible.
  assert.ok(said.match(/^document /gm).length > 200);
});
