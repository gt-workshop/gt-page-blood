// Files that people bring in, and the text that goes out, against the original on random ones.
import { test } from 'node:test';
import {
  readDocument,
  readFile,
} from '../../../apps/page/src/library/documents.ts';
import { markdown } from '../../../apps/page/src/library/markdown.ts';
import { both } from './both.mjs';
import { library } from './program.mjs';
import { chance, draft, line, pick, seed, some } from './random.mjs';

const [ask, askNatively] = await both(
  `
pub fn answer(q: Vec<str>) -> str {
    provide { std.sys.Clock.Fixed, std.sys.Random.Fixed, library.Pictures.Given("<svg>\${q[0]}</svg>") } {
        if q[0] == "file" { file(q[1], q[2]) } else { source(json.parse(q[1]) ?? json.null(), q[2]) }
    }
}
@derive(json.Json)
struct File { title: str, format: Option<library.Format>, version: u32, content: json.Value }
fn file(name: str, text: str) -> str needs { std.sys.Clock, std.sys.Random } {
    let d = library.read_file(name, text) ?? return "null"
    json.encode(File { title: d.title, format: d.import_format, version: d.format_version, content: d.content })
}
fn source(v: json.Value, form: str) -> str needs { library.Pictures } {
    let d = library.read_document(v) ?? return "0"
    json.encode(library.source_text(d, if form == "md" { .Markdown } else { .Mdx }) ?? return "1")
}
`,
  library
);
const rounds = 400;

const names = ['draft', 'a.b', 'Café # 1', '', 'x.md', '.'];
const endings = {
  markdown: ['.md', '.MD', '.mdx', '.MDX', '.markdown', '.Markdown'],
  text: ['.txt', '', '.', '.csv', '.mdxx', '.md ', '.json5'],
  backup: ['.json', '.json', '.JSON'],
};
const nameOf = (kind) => pick(names) + pick(endings[kind]);

const pieces = [
  ...['# ', '## ', '- ', '1. ', '> ', '**', '*', '`', '```\n', '[a](b.md)'],
  ...['\n', '\n\n', '\r\n', '\r\n\r\n', '\r', '<Card title="A" />', '<b>'],
  ...['</b>', '{', '}', '---\n', 'a: b\n', '<Note>\n', '</Note>\n', '\ufeff'],
  ...['| a | b |\n|---|---|\n| c | d |\n', '<!-- c -->', 'import a from "b"\n'],
];
// The original loses its place in a file with two byte order marks.
const text = () =>
  (
    pick(['', '', '', '\ufeff']) +
    some(0, 14, () => (chance(0.5) ? pick(pieces) : line(4))).join('')
  ).replace(/^\ufeff+/, '\ufeff');

/** Changes something anywhere in a value, which mostly makes it wrong. */
function spoil(value) {
  if (!value || typeof value !== 'object' || chance(0.1))
    return pick([null, 7, '', 'a', [], {}, true]);
  const copy = Array.isArray(value) ? [...value] : { ...value };
  const keys = Object.keys(copy);
  if (!keys.length) return copy;
  const key = pick(keys);
  if (chance(0.15)) delete copy[key];
  else if (chance(0.1)) copy.type = pick(['title', 'text', 'doc', 'table']);
  else copy[key] = spoil(copy[key]);
  return copy;
}
function backup() {
  const { content, title, formatVersion, importFormat } = draft();
  const doc = {
    ...{ id: 'old', createdAt: 1, updatedAt: 2, title, formatVersion },
    ...{ importFormat, content, githubUrl: 'https://github.com/a/b' },
  };
  const spoiled = chance(0.5) ? doc : spoil(doc);
  const written = JSON.stringify(spoiled, null, pick([undefined, 2]));
  return pick(['', '\ufeff']) + written + pick(['', '\n', '', '}']);
}
const read = (name, text) =>
  readFile(new File([text], name)).then(
    ({ title, importFormat, formatVersion, content }) => ({
      ...{ title, format: importFormat, version: formatVersion, content },
    }),
    () => null
  );

for (const [kind, make] of Object.entries({
  markdown: text,
  text,
  backup,
}))
  test(`files with ${kind}`, async () => {
    let bad = 0;
    for (let i = 0; i < rounds; i++) {
      const [name, text] = [nameOf(kind), make()];
      const file = await read(name, text);
      if (!file) bad++;
      const where = `seed ${seed}: ${JSON.stringify([name, text])}`;
      ask(['file', name, text], file, where);
    }
    // Some of them can't be read, but far from all.
    if (kind === 'text' ? bad : !bad || bad > rounds * 0.7)
      throw new Error(`${bad} of ${rounds} files with ${kind} can’t be read`);
  });

test('documents as the text of a file', async () => {
  const picture = {
    type: 'image',
    attrs: { src: '/landscape.svg', alt: 'A lake', title: null },
  };
  for (let i = 0; i < rounds; i++) {
    const saved = draft();
    if (chance(0.3)) saved.content.content.splice(1, 0, picture);
    const form = pick(['md', 'mdx']);
    const uri = 'data:image/svg+xml;base64,' + btoa('<svg>source</svg>');
    const written = JSON.stringify(saved);
    const doc = readDocument(saved);
    const source = await markdown(doc, async () => uri, form);
    ask(['source', written, form], source, `seed ${seed}: ${written}`);
  }
});

test('the native program gives the same answers', () => askNatively());
