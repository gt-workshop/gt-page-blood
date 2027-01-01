// The list of documents, its folders and the versions, against the original's functions on random documents.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  documentFormat,
  isBlankDraft,
  plaintext,
  readDocument,
} from '../../../apps/page/src/library/documents.ts';
import { documentName } from '../../../apps/page/src/library/documentName.ts';
import * as folders from '../../../apps/page/src/library/folders.ts';
import * as order from '../../../apps/page/src/library/order.ts';
import {
  sameDraft,
  versionPreview,
} from '../../../apps/page/src/library/versions.ts';
import { both } from './both.mjs';
import { library } from './program.mjs';
import { chance, draft, edited, pick, random, seed, some } from './random.mjs';

const [ask, askNatively] = await both(
  `
pub fn answer(q: Vec<str>) -> str {
    match q[0] {
        "look" => look(json.parse(q[1]) ?? json.null())
        "versions" => versions(json.parse(q[1]) ?? json.null(), json.parse(q[2]) ?? json.null())
        "name" => json.encode(if library.name_issue(q[1]) is .Some(issue) { spelled(issue) } else { "" })
        "parts" => json.encode<Vec<str>>([library.parent_folder(q[1]), library.folder_name(q[1])])
        "folders" => folders(q)
        "index" => index(listed(q[1]), q[2], listed(q[3]), q[4])
        "order" => order(q)
        _ => "null"
    }
}
@derive(json.Json)
struct Look { name: str, format: Option<library.Format>, is_blank: bool, text: str, saved: library.Document }
fn look(v: json.Value) -> str {
    let d = library.read_document(v) ?? return "null"
    let e = library.Entry.of(d.clone())
    // An app's list doesn't have the content, and has to say the same.
    let line = library.read_listed(d.listed(e.facts)) ?? return "0"
    if (line.name, line.format, line.is_blank, line.is_whole) != (e.name.clone(), e.format, e.is_blank, false) { return "1" }
    json.encode(Look { name: e.name, format: e.format, is_blank: e.is_blank, text: library.plain_text(d.content), saved: d })
}
@derive(json.Json)
struct Compared { preview: str, is_same: bool }
fn versions(a: json.Value, b: json.Value) -> str {
    let version = library.read_document(a) ?? return "null"
    let current = library.read_document(b) ?? return "null"
    json.encode(Compared { preview: library.version_preview(version, current), is_same: library.is_same_draft(version, current) })
}
fn spelled(issue: library.NameIssue) -> str { match issue { .Empty => "empty", .Reserved => "reserved", .Slash => "slash", .Invalid => "invalid" } }
fn listed(ids: str) -> Vec<str> { if ids.is_empty() { [] } else { ids.split(",") } }
fn folders(q: Vec<str>) -> str {
    let all = library.read_folders(json.parse(q[1]) ?? json.null(), listed(q[2]))
    let out: Vec<Vec<library.Folder>> = [all.clone()]
    library.move_to_folder(mut all, q[3], q[4])
    out.push(all.clone())
    library.rename_folder(mut all, q[4], q[5])
    out.push(move all)
    json.encode(out)
}
fn index(all: Vec<str>, id: str, siblings: Vec<str>, gap: str) -> str { json.encode(library.insertion_index(all, id, siblings, try { .Some(gap.parse_u64()?) } catch { _ => .None })) }
fn order(q: Vec<str>) -> str {
    let all = [library.Entry.of(library.Document { id: id.clone(), content: library.blank_page(), created_at: 0.0, updated_at: 0.0 }) for id in listed(q[1])]
    let same = all.clone()
    library.move_entry(mut all, q[2], q[3].parse_u64() ?? 99)
    if library.read_order(json.parse(q[4]) ?? json.null()) is .Some(order) { library.restore_order(mut same, order) }
    json.encode<Vec<Vec<str>>>([[e.document.id.clone() for e in all], [e.document.id.clone() for e in same]])
}
`,
  library
);
const rounds = 400;

test('names, formats, texts and what is blank', () => {
  for (let i = 0; i < rounds; i++) {
    const text = JSON.stringify(draft());
    const doc = readDocument(JSON.parse(text));
    const look = {
      name: documentName(doc),
      format: documentFormat(doc, doc.githubUrl),
      isBlank: isBlankDraft(doc),
      text: plaintext(doc),
      saved: doc,
    };
    ask(['look', text], look, `seed ${seed}: ${text}`);
  }
});

test('what a version says that its document does not', () => {
  for (let i = 0; i < rounds; i++) {
    const version = draft();
    const current = chance(0.8) ? edited(version) : draft();
    const texts = [version, current].map((doc) => JSON.stringify(doc));
    const [a, b] = texts.map((text) => readDocument(JSON.parse(text)));
    ask(
      ['versions', ...texts],
      { preview: versionPreview(a, b), isSame: sameDraft(a, b) },
      `seed ${seed}: ${texts}`
    );
  }
});

const names = ['a', 'b', 'a b', 'B', '..', ' a', '', 'é', 'a\tb', 'a\u0085'];
const path = () => some(1, 3, () => pick(names.slice(0, 3))).join('/');

test('folders', () => {
  for (const name of [...names, 'a/b', ' ', '\n', 'a.'])
    ask(['name', name], folders.folderNameIssue(name) ?? '', name);
  const ids = ['1', '2', '3', '4'];
  for (let i = 0; i < rounds; i++) {
    const saved = some(0, 6, () => ({
      path: chance(0.9) ? path() : pick([pick(names), 7, `${path()}/`]),
      files: chance(0.95) ? some(0, 3, () => pick([...ids, '5', 6])) : 'x',
    }));
    const [id, from, to] = [
      pick([...ids, '5', '']),
      pick(['', path()]),
      path(),
    ];
    const all = folders.readFolders(
      saved,
      ids.map((id) => ({ id }))
    );
    const moved = folders.moveToFolder(all, id, from);
    const renamed = folders.renameFolder(moved, from, to);
    const question = [JSON.stringify(saved), ids.join(), id, from, to];
    const where = `seed ${seed}: ${JSON.stringify(question)}`;
    ask(['folders', ...question], [all, moved, renamed], where);
    ask(['parts', to], [folders.parentFolder(to), folders.folderName(to)], to);
  }
});

test('the order of the list', () => {
  const idsOf = (docs) => docs.map((doc) => doc.id);
  for (let i = 0; i < rounds; i++) {
    const docs = [...'abcdefg']
      .filter(() => chance(0.7))
      .toSorted(() => random(3) - 1)
      .map((id) => ({ id }));
    const id = pick([...idsOf(docs), 'x']);
    const siblings = docs.filter((doc) => doc.id !== id && chance(0.5));
    const gap = pick([undefined, random(siblings.length + 2)]);
    const to = random(8);
    const saved = pick([null, some(0, 6, () => pick([...'abcxy', 1, null]))]);
    const where = `seed ${seed}: ${JSON.stringify([docs, id, siblings, gap, to, saved])}`;
    ask(
      ['index', idsOf(docs).join(), id, idsOf(siblings).join(), `${gap}`],
      order.insertionIndex(docs, id, siblings, gap),
      where
    );
    ask(
      ['order', idsOf(docs).join(), id, `${to}`, JSON.stringify(saved)],
      [
        idsOf(order.moveDocument(docs, id, to)),
        idsOf(order.restoreOrder(docs, saved)),
      ],
      where
    );
  }
});

test('the native program gives the same answers', askNatively);
