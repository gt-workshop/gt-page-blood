// Files that become documents and documents that become files, against the original's.
import { test } from 'node:test';
import {
  readFile,
  sample,
  sourceText,
} from '../../../apps/page/src/library/documents.ts';
import { both } from './both.mjs';
import { library } from './program.mjs';
import { chance, draft, line, pick, seed, some } from './random.mjs';

const [ask, askNatively] = await both(
  `
pub fn answer(q: Vec<str>) -> str {
    provide { std.sys.Clock.Fixed, std.sys.Random.Fixed } {
        let document = library.files.read(q[1], q[2])
        let d = document ?? return "null"
        if q[0] == "read" { return json.encode(Read { title: d.title.clone(), format: d.import_format, content: d.content.clone() }) }
        let source = library.files.Source.of(d) ?? return "null"
        json.encode(source.write(q[0] == "mdx", q[3]))
    }
}
@derive(json.Json)
struct Read { title: str, format: Option<library.Format>, content: json.Value }
`,
  [...library, 'library.files', 'doc.markdown', 'markdown', 'script']
);

const picture = '<svg viewBox="0 0 2 1"></svg>';
globalThis.fetch = async () => new Response(picture);

const blocks = [
  ...['# Lakes', 'Deep *and* **cold**.', '- one\n- two', '> Snow', '---'],
  ...['![A lake](https://a.b/c.png)', '<Card wide>\n\nHi\n\n</Card>', '<Card'],
  ...['{1 + 1}', '```js\nlet a\n```', '<kbd>K</kbd>', '', 'a\nb'],
];
const markdown = () =>
  some(0, 6, () => (chance(0.7) ? pick(blocks) : line())).join(
    pick(['\n\n', '\n\n', '\r\n\r\n', '\n'])
  );
const copy = () => {
  const doc = draft();
  if (chance(0.1)) doc.content = sample;
  if (chance(0.1)) doc.importFormat = 'pdf';
  if (chance(0.1)) doc.formatVersion = 7;
  return JSON.stringify(doc).slice(0, chance(0.05) ? 20 : undefined);
};
const plain = () => some(0, 6, () => line()).join(pick(['\n', '\r\n', '\r']));
const file = () =>
  pick([
    () => [pick(['a.md', 'A b.MD', 'guide.markdown', '.md']), markdown()],
    () => [pick(['a.mdx', 'guide.v2.MDX']), markdown()],
    () => [pick(['a.json', 'old.copy.JSON']), copy()],
    () => [pick(['a.txt', 'LICENSE', 'a.', '.env', 'a.b/c']), plain()],
  ])();

const original = ([name, text]) =>
  readFile(new File([text], name)).catch(() => undefined);

test('files become the same documents', async () => {
  for (let i = 0; i < 2000; i++) {
    const [name, text] = file();
    const doc = await original([name, text]);
    const answer = doc && {
      title: doc.title,
      format: doc.importFormat,
      content: doc.content,
    };
    ask(['read', name, text], answer, `seed ${seed}, ${name}: ${text}`);
  }
});
test('documents become the same files', async () => {
  for (let i = 0; i < 1000; i++) {
    const [name, text] = file();
    const format = pick(['md', 'mdx']);
    const doc = await original([name, text]);
    const answer = doc && (await sourceText(doc, format));
    ask([format, name, text, picture], answer, `seed ${seed}, ${name}: ${text}`);
  }
});
test('the native program gives the same answers', askNatively);
