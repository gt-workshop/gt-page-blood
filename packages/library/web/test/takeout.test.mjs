// Downloads and copies in Chrome, next to the original's. Nothing touches the clipboard of the person who runs this.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { buildFast, library, root, workspace } from '../../test/program.mjs';
import { chance, draft, seed } from '../../test/random.mjs';
import { chrome } from './chrome.mjs';

const demo = workspace(
  `
/// Only what this page's own site has.
layer Site: host.Net needs { std.tasks.Tasks } {
    fn send(move request: host.Request) -> host.Response fails { host.NoAnswer } {
        let (status, body) = get(request.url)
        host.Response { status, body }
    }
}
fn get(url: str) -> (u32, str) needs { std.tasks.Tasks } { js.expr("fetch(#0).then(async (r) => [r.status, await r.text()])", wait: true) }

pub fn download(v: json.Value, kind: library.FileType) -> str needs { std.tasks.Tasks } {
    provide { Site, library.Pictures.Fetched, library.web.Handed } {
        let d = library.read_document(v) ?? return "0"
        match try library.download(library.Entry.of(d), kind) {
            .Ok(_) => ""
            .Err(why) => why.problem(library.DOWNLOAD_FAILED).text()
        }
    }
}
pub fn copy(v: json.Value) -> str needs { std.tasks.Tasks } {
    provide { Site, library.Pictures.Fetched, library.web.Handed } {
        let d = library.read_document(v) ?? return "0"
        match try library.copy_mdx(d) {
            .Ok(_) => ""
            .Err(why) => why.problem(library.COPY_FAILED).text()
        }
    }
}
`,
  [...library, 'js', 'library.web']
);
const { open } = await chrome(
  `import { formatErrors, userMessage } from './editor/locale.ts';
   import { copyMdx, download, readDocument } from './library/documents.ts';
   import * as messages from './workspace/messages.en-US.ts';
   export { readFile } from './library/documents.ts';
   const problems = formatErrors(messages.workspaceErrors);
   const told = (work, failed) =>
     work.then(() => '', (error) => userMessage(error, failed));
   export const save = (doc, kind) =>
     told(download(readDocument(doc), kind), problems.download);
   export const copy = (doc) => told(copyMdx(readDocument(doc)), problems.copyMdx);`,
  buildFast(demo),
  {
    '/landscape.svg': readFileSync(
      join(root, 'apps/page/public/landscape.svg'),
      'utf8'
    ),
  }
);

const picture = {
  type: 'image',
  attrs: { src: '/landscape.svg', alt: 'A lake', title: null },
};
function drafts(count) {
  return Array.from({ length: count }, () => {
    const doc = draft();
    if (chance(0.2)) doc.content.content.splice(1, 0, picture);
    return doc;
  });
}
const sample = {
  ...{ id: 'a', title: 'Lakes.md', formatVersion: 4 },
  content: {
    type: 'doc',
    content: [
      { type: 'paragraph', content: [{ type: 'text', text: 'Über “it”' }] },
      picture,
    ],
  },
  ...{ createdAt: 1, updatedAt: 2 },
};

test('each kind of file is the one that the original gives', async () => {
  const page = await open();
  const wrong = await page.evaluate(async (docs) => {
    const { original, ours } = window;
    let seen;
    URL.createObjectURL = (blob) => {
      seen.blob = blob;
      return 'blob:none';
    };
    HTMLAnchorElement.prototype.click = function () {
      seen.name = this.download;
    };
    const given = async (save, doc, kind) => {
      seen = {};
      const problem = await save(structuredClone(doc), kind);
      const text = await seen.blob?.text();
      return { problem, name: seen.name, type: seen.blob?.type, text };
    };
    for (const doc of docs)
      for (const kind of ['html', 'md', 'mdx', 'json', 'txt']) {
        const theirs = await given(original.save, doc, kind);
        const own = await given(ours.download, doc, kind);
        if (kind === 'json') {
          // The order of the parts is another one, but each has a line of its own in both.
          const lines = (text) =>
            text.split('\n').sort().join().replace(/,+/g, ',');
          for (const side of [theirs, own]) side.text = lines(side.text);
        }
        if (JSON.stringify(theirs) !== JSON.stringify(own))
          return { doc, kind, theirs, own };
      }
  }, drafts(120));
  assert.equal(wrong, undefined, `seed ${seed}: ${JSON.stringify(wrong)}`);
});

test('a browser saves the file, and the original opens it again', async () => {
  const page = await open();
  for (const kind of ['mdx', 'json']) {
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.evaluate((a) => window.ours.download(...a), [sample, kind]),
    ]);
    const name = download.suggestedFilename();
    assert.equal(name, kind === 'mdx' ? 'Lakes.mdx' : 'Lakes.md.json');
    const text = await readFile(await download.path(), 'utf8');
    const read = await page.evaluate(
      ([name, text]) => window.original.readFile(new File([text], name)),
      [name, text]
    );
    assert.equal(read.title, kind === 'mdx' ? 'Lakes' : 'Lakes.md');
    assert.equal(read.content.content[0].content[0].text, 'Über “it”');
    if (kind === 'json')
      assert.deepEqual(read.content.content, sample.content.content);
  }
});

/** Copies with the original and with ours, in a page where the clipboard is another one. */
async function copies(page, docs, kind) {
  return page.evaluate(
    async ([docs, kind]) => {
      const { original, ours } = window;
      let calls;
      const refuse = () => {
        throw new DOMException('Write permission denied.', 'NotAllowedError');
      };
      const clipboard = {
        async write(items) {
          calls.push('write');
          if (kind === 'refused') refuse();
          const blob = await items[0].getType('text/plain');
          calls.push(items.length, blob.type, await blob.text());
        },
        async writeText(text) {
          calls.push('writeText');
          if (kind === 'refused') refuse();
          calls.push(text);
        },
      };
      Object.defineProperty(navigator, 'clipboard', { value: clipboard });
      if (kind === 'old') delete window.ClipboardItem;
      const copied = async (copy, doc) => {
        calls = [];
        const work = copy(structuredClone(doc));
        // A browser only allows what begins during the click.
        const atOnce = calls.length;
        const problem = await work;
        return { problem, atOnce, calls };
      };
      const seen = [];
      for (const doc of docs)
        seen.push([
          await copied(original.copy, doc),
          await copied(ours.copy, doc),
        ]);
      return seen;
    },
    [docs, kind]
  );
}

for (const kind of ['new', 'old', 'refused'])
  test(`a document as MDX on the clipboard: ${kind}`, async () => {
    const docs = [sample, ...drafts(kind === 'new' ? 120 : 20)];
    const seen = await copies(await open(), docs, kind);
    for (const [i, [theirs, own]] of seen.entries())
      assert.deepEqual(own, theirs, `seed ${seed}: ${JSON.stringify(docs[i])}`);
    const [{ problem, atOnce, calls }] = seen[0];
    assert.equal(atOnce, kind === 'old' ? 0 : 1);
    assert.equal(!!problem, kind === 'refused');
    if (!problem)
      assert.match(calls.at(-1), /^Über “it”\n\n!\[A lake\]\[image-1\]\n/);
  });

test('a picture that is missing, and a document that can’t be read', async () => {
  const page = await open();
  const broken = {
    ...sample,
    content: { type: 'doc', content: [{ type: 'no' }] },
  };
  await page.route('**/landscape.svg', (route) =>
    route.fulfill({ status: 404 })
  );
  const [[missing, ours], [unread, ours2]] = await copies(
    page,
    [sample, broken],
    'new'
  );
  assert.match(missing.problem, /illustration didn’t load/);
  assert.match(unread.problem, /wasn’t copied/);
  assert.deepEqual(
    [ours.problem, ours2.problem],
    [missing.problem, unread.problem]
  );
  const saved = await page.evaluate(
    async (docs) => {
      const seen = [];
      for (const doc of docs)
        for (const save of [window.original.save, window.ours.download])
          seen.push(await save(doc, 'html'));
      return seen;
    },
    [sample, broken]
  );
  assert.equal(saved[0], missing.problem);
  assert.match(saved[2], /didn’t download/);
  assert.deepEqual([saved[1], saved[3]], [saved[0], saved[2]]);
});
