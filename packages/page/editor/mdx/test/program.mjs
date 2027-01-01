// GT Page built from Blood, as a browser runs it, with one document and functions that say what it has.
import { execFileSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after } from 'node:test';
import { build } from '../../../../../tools/bloodjs/kept.mjs';
import {
  copyPackages,
  workspaceOf,
} from '../../../../../tools/bloodjs/test/packages.mjs';
import { root } from './folders.mjs';

/** It is a part of `page.web`, because a browser's services can only be given in a program's own package. */
const SOURCE = String.raw`namespace page.web.trial
/// What a test does with GT Page.
pub struct Tests {
    pub start: js.Fn<fn(js.Node) -> view.dom.Running<page.State, page.Msg, page.Job>>
    /// Whether everything is there that a browser loads later.
    pub ready: js.Fn<fn(view.dom.Running<page.State, page.Msg, page.Job>) -> bool>
    pub open: js.Fn<fn(view.dom.Running<page.State, page.Msg, page.Job>, Given) -> ()>
    pub now: js.Fn<fn(view.dom.Running<page.State, page.Msg, page.Job>) -> Option<Now>>
    pub edit: js.Fn<fn(view.dom.Running<page.State, page.Msg, page.Job>, Edit) -> bool>
}
pub fn main() {
    provide { page.web.Browser, highlight.Painter.Blank, host.Settings.Brief } {
        give(Tests {
            start: js.answer { root => start(root) }
            ready: js.answer { p => p.look { s => s.rest.parts is .Some(_) } }
            open: js.on2 { p, g => open(p, g) }
            now: js.answer { p => now(p) }
            edit: js.answer2 { p, e => edit(p, e) }
        })
    }
}
fn give(tests: Tests) { js.expr("(globalThis.ours = #0)") }

fn start(root: js.Node) -> view.dom.Running<page.State, page.Msg, page.Job> needs { page.web.Browser, highlight.Painter, host.Settings } {
    let s = page.start_early(js.window_width(), false)
    s.platform = .Mac
    s.frame.writing.is_open = false
    let program = page.web.show(root, move s)
    program.send(.Rest(.Load))
    program
}

/// A document to show, which may come from an address.
pub struct Given { pub document: str, pub address: Option<str> }
fn open(program: view.dom.Running<page.State, page.Msg, page.Job>, g: Given) {
    let d = library.Document { id: "a", content: read(g.document), markdown_url: g.address.clone(), created_at: 0.0, updated_at: 0.0 }
    program.send(.Files(.Loaded(page.files.Loaded { entries: [library.Entry.of(d)], folders: [], is_ordered: false, active: "a" })))
}
fn read(text: str) -> json.Value { (try json.parse(text)).ok() ?? json.null() }

/// The document, what is selected, a text with the marks that the next text gets when it was told which, and what can be
/// undone.
pub struct Now { pub document: str, pub selection: doc.Selection, pub marked: Option<str>, pub history: doc.History }
fn now(program: view.dom.Running<page.State, page.Msg, page.Job>) -> Option<Now> {
    with_open(program) { now, mut p =>
        let marked: Option<str> = if now.stored_marks is .Some(marks) { .Some(p.to_json(p.text_node("x", marks)).write()) } else { .None }
        Now { document: p.to_json(now.doc).write(), selection: in_units(p, now.doc, now.selection), marked, history: now.history.clone() }
    }
}
fn in_units(p: doc.Pool, d: doc.Node, s: doc.Selection) -> doc.Selection {
    match s {
        .Text { anchor, head } => .Text { anchor: p.to_units(d, anchor), head: p.to_units(d, head) }
        .Node { from, to } => .Node { from: p.to_units(d, from), to: p.to_units(d, to) }
        .All { to } => .All { to: p.to_units(d, to) }
    }
}
fn with_open<R>(program: view.dom.Running<page.State, page.Msg, page.Job>, f: |doc.State, mut doc.Pool| -> R) -> Option<R> {
    program.reach { mut s =>
        let was = std.mem.take(mut s.editor.open)
        let .Some(o) = move was else { return .None }
        let found = f(o.now, mut o.pool)
        s.editor.open = .Some(move o)
        .Some(move found)
    }
}

/// An edit that nobody makes with the mouse or the keys, such as one that puts other nodes between two positions.
pub struct Edit { pub kind: str, pub from: u64, pub to: u64, pub content: str }
/// Makes one, and says whether that is possible.
fn edit(program: view.dom.Running<page.State, page.Msg, page.Job>, e: Edit) -> bool {
    let made = with_open(program) { now, mut p => edited(now, mut p, e) }
    let .Some(.Some(tr)) = move made else { return false }
    program.send(.Editor(.Edit(move tr)))
    true
}
fn edited(now: doc.State, mut p: doc.Pool, e: Edit) -> Option<doc.Transaction> {
    let (from, to) = (p.from_units(now.doc, e.from), p.from_units(now.doc, e.to))
    match e.kind {
        "delete" => now.edit { tr => try tr.delete(mut p, from, to) }
        "replace" => {
            let nodes = (try p.fragment_from_json(read(e.content))).ok()?
            now.edit { tr => try tr.replace_with(mut p, from, to, nodes) }
        }
        "tag" => {
            let given = read(e.content)
            let kind = (try doc.Kind.from_json(given.get("type")?.as_str()?, given.get("attrs") ?? json.null())).ok()?
            let tr = now.tr()
            (try tr.set_node_markup(mut p, from, move kind)).ok()?
            tr.scroll_into_view = true
            .Some(move tr)
        }
        "type" => now.edit { tr => try tr.insert_text_at(mut p, e.content, from, to) }
        _ => {
            let tr = now.tr()
            tr.set_selection(if e.kind == "node" { p.select_node(now.doc, from)? } else { .Text { anchor: from, head: to } })
            .Some(move tr)
        }
    }
}
`;

/** The module with the built program. Its function `main` puts `ours` into the page. */
export function program() {
  const cwd = mkdtempSync(join(tmpdir(), 'page-'));
  after(() => rmSync(cwd, { recursive: true }));
  const { members } = copyPackages(['page.web'], cwd);
  writeFileSync(join(cwd, 'workspace.blood'), workspaceOf(members));
  const manifest = join(cwd, 'page/web/package.blood');
  const given = readFileSync(manifest, 'utf8');
  writeFileSync(manifest, given.replace('deps: [', '$&Dep { name: "json" }, '));
  mkdirSync(join(cwd, 'page/web/trial'));
  writeFileSync(join(cwd, 'page/web/trial/trial.blood'), SOURCE);
  const bloodjs = join(root, 'tools/bloodjs/bloodjs');
  const compiler = execFileSync(bloodjs, ['--path'], { encoding: 'utf8' });
  const args = ['build', 'page.web.trial.main', '--emit', 'js', '--fast'];
  build(compiler.trim(), [...args, '-o', 'out'], { cwd });
  return join(cwd, 'out/page/web/trial.js');
}
