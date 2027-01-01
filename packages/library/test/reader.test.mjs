// The document that is being edited, against what the original does for every change.
import { test } from 'node:test';
import { createPageFields } from '../../../apps/page/src/editor/pageDocument.ts';
import { schema } from '../../../apps/page/src/editor/schema.ts';
import { documentName } from '../../../apps/page/src/library/documentName.ts';
import {
  documentFormat,
  isBlankDraft,
} from '../../../apps/page/src/library/documents.ts';
import { both } from './both.mjs';
import { chance, draft, edited, pick, seed, some } from './random.mjs';

const [ask, askNatively] = await both(
  `
@derive(json.Json)
struct Seen { content: json.Value, name: str, format: Option<library.Format>, is_blank: bool, is_dirty: bool }

/// Opens a document, and gives its page these contents one after another.
pub fn answer(q: Vec<str>) -> str {
    let d = library.read_document(json.parse(q[0]) ?? return "1") ?? return "2"
    let contents = json.parse(q[1]) ?? return "3"
    let p = doc.Pool.new()
    let known = Map.new<str, doc.Node>()
    let reader = library.Reader {}
    let e = library.Entry.of(move d)
    let out: Vec<Seen> = []
    for content in contents.items() {
        let blocks: Vec<doc.Node> = []
        for block in content.items_at("content") { blocks.push(node_of(mut p, mut known, block) ?? return "4") }
        let kind = doc.Kind.from_json("doc", content.get("attrs") ?? json.null()) ?? return "5"
        let page = p.node(move kind, move blocks)
        reader.follow(p, page, mut e)
        let d = e.whole() ?? return "6"
        out.push(Seen { content: d.content, name: e.name.clone(), format: e.format, is_blank: e.is_blank, is_dirty: d.github_dirty ?? false })
    }
    json.encode(out)
}
/// Blocks that stay the same are the same nodes, also those that are inside of others.
fn node_of(mut p: doc.Pool, mut known: Map<str, doc.Node>, block: json.Value) -> doc.Node fails { doc.Invalid } {
    let text = block.write()
    if known.get_cloned(text) is .Some(node) { return node }
    let made = p.from_json(block)?
    let t = p.type_of(made)
    if !t.is_textblock() && !t.is_leaf() {
        let inside: Vec<doc.Node> = []
        for child in block.items_at("content") { inside.push(node_of(mut p, mut known, child)?) }
        made = p.node(p.kind(made).to_owned(), move inside)
    }
    known.insert(move text, made)
    made
}
`,
  ['library']
);

test('what follows from every change', () => {
  for (let i = 0; i < 300; i++) {
    const doc = { ...draft(), formatVersion: 4, title: pick(['', 'Notes']) };
    if (chance(0.2))
      doc.githubTarget = {
        ...{
          login: 'a',
          source: { name: 'a/b', branch: 'main', private: false },
        },
        ...{ repo: 'a/b', branch: 'c', path: 'a.md' },
      };
    let next = doc;
    const contents = some(1, 8, () => {
      next = chance(0.1) ? draft() : chance(0.9) ? edited(next) : next;
      if (chance(0.1)) next = { ...next, content: { ...next.content } };
      if (chance(0.1)) next.content.attrs = { format: pick(['mdx', 'page']) };
      return next.content;
    });
    const fields = createPageFields();
    const known = new Map();
    const seen = contents.map(({ attrs, content }) => {
      const blocks = content.map((block) => {
        const text = JSON.stringify(block);
        if (!known.has(text)) known.set(text, schema.nodeFromJSON(block));
        return known.get(text);
      });
      const now = { ...doc, ...fields(schema.node('doc', attrs, blocks)) };
      return {
        content: now.content,
        name: documentName(now),
        format: documentFormat(now, now.githubUrl),
        isBlank: isBlankDraft(now),
        isDirty: !!doc.githubTarget,
      };
    });
    const question = [JSON.stringify(doc), JSON.stringify(contents)];
    ask(question, seen, `seed ${seed}: ${question.join('\n')}`);
  }
});

test('the native program gives the same answers', askNatively);
