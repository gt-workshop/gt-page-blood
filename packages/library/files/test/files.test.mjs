// Files that become documents and documents that become files, next to the original's.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  readDocument,
  readFile,
  sample,
  sourceText,
} from '../../../../apps/page/src/library/documents.ts';
import { both } from '../../test/both.mjs';
import { chrome } from '../../test/chrome.mjs';
import { buildFast, workspace } from '../../test/program.mjs';
import { chance, draft, line, pick, seed, some } from '../../test/random.mjs';

const svg = '<svg viewBox="0 0 2 1"></svg>';
globalThis.fetch = async () => new Response(svg);

const [ask, askNatively] = await both(
  `
pub fn answer(q: Vec<str>) -> str {
    provide { std.sys.Clock.Fixed, std.sys.Random.Fixed, library.files.Pictures.Given(q[3]) } {
        if q[0] == "read" { return read(q[1], q[2]) }
        let d = library.read_document(json.parse(q[1]) ?? json.null()) ?? return "0"
        if q[2] == "json" { return json.encode((library.files.file_of(library.Entry.of(d), .Json) ?? return "1").text) }
        json.encode(library.files.source_text(d, q[2] == "mdx") ?? return "1")
    }
}
fn read(name: str, text: str) -> str needs { std.sys.Clock, std.sys.Random } {
    let document = library.files.read(name, text)
    let d = document ?? return "null"
    json.encode(Read { title: d.title.clone(), format: d.import_format, version: d.format_version, content: d.content.clone() })
}
@derive(json.Json)
struct Read { title: str, format: Option<library.Format>, version: u32, content: json.Value }
`,
  ['library.files']
);
// Only a browser can write the original's web pages and its files.

const demo = workspace(
  `
/// The page's own site, as far as it has anything.
layer Site: host.Net needs { std.tasks.Tasks } {
    fn send(move request: host.Request) -> host.Response fails { host.NoAnswer } {
        let (status, body) = get(request.url)
        host.Response { status, body }
    }
}
fn get(url: str) -> (u32, str) needs { std.tasks.Tasks } { js.expr("fetch(#0).then(async (r) => [r.status, await r.text()])", wait: true) }

/// What someone gets, or reads instead.
pub struct Given { problem: str, files: Vec<host.TextFile> = [], texts: Vec<str> = [] }
pub fn download(v: json.Value, kind: library.files.FileType) -> Given needs { std.tasks.Tasks } {
    provide { Site, library.files.Pictures.Fetched, host.Window.Brief } {
        let d = library.read_document(v) ?? return Given { problem: "0" }
        match try library.files.download(library.Entry.of(d), kind) {
            .Ok(_) => Given { problem: "", files: host.Saved.files() }
            .Err(why) => Given { problem: why.problem(library.DOWNLOAD_FAILED).text() }
        }
    }
}
pub fn copy(v: json.Value) -> Given needs { std.tasks.Tasks } {
    provide { Site, library.files.Pictures.Fetched, host.Clipboard.Brief } {
        let d = library.read_document(v) ?? return Given { problem: "0" }
        match try library.files.copy_mdx(d, host.Clipboard.begin(false)) {
            .Ok(_) => Given { problem: "", texts: [host.Clipboard.read_text() ?? ""] }
            .Err(why) => Given { problem: why.problem(library.COPY_FAILED).text() }
        }
    }
}
`,
  ['library.files', 'js']
);
const { open } = await chrome(
  `import { formatErrors, userMessage } from './editor/locale.ts';
   import { copyMdx, download, readDocument } from './library/documents.ts';
   import { workspaceErrors } from './workspace/messages.en-US.ts';
   const problems = formatErrors(workspaceErrors);
   // What a browser would do with it. Nothing touches the clipboard of the person who runs this.
   let given;
   // Blob.text() leaves out a byte order mark at the start, but the file has it.
   const whole = async (blob) =>
     new TextDecoder('utf-8', { ignoreBOM: true }).decode(await blob.arrayBuffer());
   URL.createObjectURL = (blob) => {
     given.files.push({ kind: blob.type, text: whole(blob) });
     return 'blob:none';
   };
   HTMLAnchorElement.prototype.click = function () {
     given.files[0].name = this.download;
   };
   const write = async ([item]) => {
     given.texts.push(await whole(await item.getType('text/plain')));
   };
   Object.defineProperty(navigator, 'clipboard', { value: { write } });
   async function told(work, failed) {
     given = { problem: '', files: [], texts: [] };
     await work().catch((error) => { given.problem = userMessage(error, failed); });
     for (const file of given.files) file.text = await file.text;
     return given;
   }
   const save = (doc, kind) =>
     told(() => download(readDocument(doc), kind), problems.download);
   const copy = (doc) => told(() => copyMdx(readDocument(doc)), problems.copyMdx);
   export { copy, save as download };`,
  buildFast(demo),
  { '/landscape.svg': svg }
);

const rounds = 1000;

const names = ['draft', 'a.b', 'Café # 1', '', 'x.md', '.', 'a.b/c'];
const endings = {
  markdown: ['.md', '.MD', '.mdx', '.MDX', '.markdown', '.Markdown'],
  text: ['.txt', '', '.', '.csv', '.mdxx', '.md ', '.json5', '.env'],
  copy: ['.json', '.json', '.JSON'],
};
const nameOf = (kind) => pick(names) + pick(endings[kind]);

const blocks = [
  ...['# Lakes', 'Deep *and* **cold**.', '- one\n- two', '> Snow', '---'],
  ...['![A lake](https://a.b/c.png)', '![A lake](/landscape.svg)', '<Card'],
  ...['<Card wide>\n\nHi\n\n</Card>', '{1 + 1}', '```js\nlet a\n```', ''],
  ...['<kbd>K</kbd>', 'a\nb', '| a | b |\n|---|---|\n| c | d |'],
];
const pieces = [
  ...['# ', '## ', '- ', '1. ', '> ', '**', '*', '`', '```\n', '[a](b.md)'],
  ...['\n', '\n\n', '\r\n', '\r\n\r\n', '\r', '<Card title="A" />', '<b>'],
  ...['</b>', '{', '}', '---\n', 'a: b\n', '<Note>\n', '</Note>\n', '\ufeff'],
  ...['<!-- c -->', 'import a from "b"\n', '\nexport const a = 1\n'],
];
const whole = () =>
  some(0, 6, () => (chance(0.7) ? pick(blocks) : line())).join(
    pick(['\n\n', '\n\n', '\r\n\r\n', '\n'])
  );
const broken = () =>
  some(0, 14, () => (chance(0.5) ? pick(pieces) : line(4))).join('');
const mark = () => pick(['', '', '', '\ufeff']);
// The original loses its place in a file with two byte order marks.
const text = () =>
  (mark() + pick([whole, broken])()).replace(/^\ufeff+/, '\ufeff');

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
function copy() {
  const { content, title, formatVersion, importFormat } = draft();
  const doc = {
    ...{ id: 'old', createdAt: 1, updatedAt: 2, title, formatVersion },
    ...{ importFormat, githubUrl: 'https://github.com/a/b' },
    content: chance(0.1) ? sample : content,
  };
  const spoiled = chance(0.5) ? doc : spoil(doc);
  const written = JSON.stringify(spoiled, null, pick([undefined, 2]));
  return mark() + written + pick(['', '\n', '', '}']);
}
const original = (name, text) =>
  readFile(new File([text], name)).catch(() => undefined);

for (const [kind, make] of Object.entries({ markdown: text, text, copy }))
  test(`files with ${kind} become the same documents`, async () => {
    let bad = 0;
    for (let i = 0; i < rounds; i++) {
      const [name, text] = [nameOf(kind), make()];
      const doc = await original(name, text);
      if (!doc) bad++;
      const answer = doc && {
        ...{ title: doc.title, format: doc.importFormat },
        ...{ version: doc.formatVersion, content: doc.content },
      };
      const where = `seed ${seed}: ${JSON.stringify([name, text])}`;
      ask(['read', name, text, ''], answer, where);
    }
    // Some of them can't be read, but far from all.
    assert.equal(bad > 0, kind !== 'text', `seed ${seed}`);
    assert.ok(bad < rounds * 0.7, `seed ${seed}: ${bad} can’t be read`);
  });

const picture = {
  type: 'image',
  attrs: { src: '/landscape.svg', alt: 'A lake', title: null },
};
const naming = {
  type: 'paragraph',
  content: [{ type: 'text', text: 'src="/landscape.svg"' }],
};
/** A document from somebody's library, which can have the picture of the sample in it. */
async function saved() {
  const doc = (chance(0.5) && (await original('a.md', text()))) || draft();
  if (chance(0.3))
    doc.content.content.splice(1, 0, pick([picture, picture, naming]));
  return doc;
}

test('documents become the same Markdown and MDX', async () => {
  for (let i = 0; i < rounds; i++) {
    const [doc, form] = [await saved(), pick(['md', 'mdx'])];
    const written = JSON.stringify(doc);
    const source = await sourceText(readDocument(doc), form);
    ask(['write', written, form, svg], source, `seed ${seed}: ${written}`);
  }
});

test('a copy has each part of its document in a line of its own', async () => {
  const isNeat = (text) => text === JSON.stringify(JSON.parse(text), null, 2);
  for (let i = 0; i < rounds; i++) {
    const written = JSON.stringify(await saved());
    const question = ['write', written, 'json', svg];
    ask(question, true, `seed ${seed}: ${written}`, true, isNeat);
  }
});

test('the native program gives the same answers', () => askNatively());

/** What people get from the original and from ours, as files of each kind and on the clipboard. */
const given = (page, docs) =>
  page.evaluate(async (docs) => {
    const { original, ours } = window;
    const seen = [];
    for (const doc of docs)
      for (const kind of ['copy', 'html', 'md', 'mdx', 'json', 'txt']) {
        const ask = kind === 'copy' ? 'copy' : 'download';
        const [theirs, own] = [
          await original[ask](structuredClone(doc), kind),
          await ours[ask](structuredClone(doc), kind),
        ];
        // The parts come in another order, but each has a line of its own in both.
        if (kind === 'json' && theirs.files.length)
          for (const [file] of [theirs.files, own.files])
            file.text = file.text.split('\n').sort().join().replace(/,+/g, ',');
        seen.push({ doc, kind, theirs, own });
      }
    return seen;
  }, docs);

test('people get the same files of each kind, and the same copies', async () => {
  const docs = [];
  for (let i = 0; i < 120; i++) docs.push(await saved());
  for (const { doc, kind, theirs, own } of await given(await open(), docs)) {
    const where = `seed ${seed}, ${kind}: ${JSON.stringify(doc)}`;
    assert.deepEqual(own, theirs, where);
    assert.equal(own.files.length + own.texts.length, 1, where);
  }
});

test('a picture that is missing, and a document that can’t be read', async () => {
  const page = await open();
  await page.route('**/landscape.svg', (route) =>
    route.fulfill({ status: 404 })
  );
  const doc = { ...draft(), formatVersion: 4 };
  const [missing, unreadable] = [picture, { type: 'no' }].map((node) => ({
    ...doc,
    content: { type: 'doc', content: [node] },
  }));
  const seen = await given(page, [missing, unreadable]);
  for (const { kind, theirs, own } of seen) assert.deepEqual(own, theirs, kind);
  const problems = (doc) =>
    Object.fromEntries(
      seen
        .filter((other) => other.doc.content.content[0].type === doc)
        .map(({ kind, own }) => [kind, own.problem])
    );
  assert.match(problems('image').copy, /illustration didn’t load/);
  assert.match(problems('image').html, /illustration didn’t load/);
  assert.equal(problems('image').txt, '');
  assert.match(problems('no').copy, /wasn’t copied/);
  assert.match(problems('no').md, /didn’t download/);
});
