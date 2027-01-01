// The browser's clipboard, with one that we can look into.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { build } from '../../../../tools/bloodjs/test/build.mjs';

const { fast } = await build(
  `
pub fn read() -> str needs { std.tasks.Tasks } {
    provide { host.web.Clipboard } {
        match try host.Clipboard.read() {
            .Ok(c) => "mdx=\${c.mdx} markdown=\${c.markdown} html=\${c.html} text=\${c.text} addresses=\${c.addresses}"
            .Err(e) => "refused: \${e.detail}"
        }
    }
}
pub fn read_text() -> str needs { std.tasks.Tasks } {
    provide { host.web.Clipboard } { match try host.Clipboard.read_text() { .Ok(text) => text, .Err(e) => "refused: \${e.detail}" } }
}
fn told(answer: Result<(), host.NotCopied>) -> str { match answer { .Ok(()) => "copied", .Err(e) => "refused: \${e.detail}" } }
pub fn write(move text: str, move html: str) -> str needs { std.tasks.Tasks } {
    provide { host.web.Clipboard } { told(try host.Clipboard.write(.{ text, html })) }
}
pub fn begin(has_html: bool) -> u32 needs { std.tasks.Tasks } { provide { host.web.Clipboard } { host.Clipboard.begin(has_html) } }
pub fn finish(id: u32, move text: str, move html: str) -> str needs { std.tasks.Tasks } {
    provide { host.web.Clipboard } { told(try host.Clipboard.finish(id, .{ text, html })) }
}
pub fn give_up(id: u32) needs { std.tasks.Tasks } { provide { host.web.Clipboard } { host.Clipboard.give_up(id) } }`,
  ['host', 'host.web']
);

// What is on the clipboard, by format, and what was asked of it.
let formats;
let asked;
const refuse = () => {
  throw new DOMException('no permission', 'NotAllowedError');
};
const modern = () => ({
  async read() {
    asked.push('read');
    return [
      {
        types: Object.keys(formats),
        async getType(type) {
          asked.push(type);
          return new Blob([formats[type]], { type });
        },
      },
    ];
  },
  async readText() {
    asked.push('read text');
    return formats['text/plain'] ?? '';
  },
  async write([{ data }]) {
    asked.push(`write ${Object.keys(data)}`);
    const written = {};
    for (const type of Object.keys(data)) {
      const blob = await data[type];
      assert.equal(blob.type, type);
      written[type] = await blob.text();
    }
    formats = written;
  },
  async writeText(text) {
    asked.push('write text');
    formats = { 'text/plain': text };
  },
});
function use(clipboard) {
  Object.defineProperty(globalThis, 'navigator', {
    value: { clipboard },
    configurable: true,
  });
}
beforeEach(() => {
  formats = { 'text/html': '<b>Snow</b>', 'text/plain': 'Snow' };
  asked = [];
  globalThis.ClipboardItem = class {
    constructor(data) {
      this.data = data;
    }
  };
  use(modern());
});

test('a page reads every format that there is, and asks for no other', async () => {
  assert.equal(
    await fast.read(),
    'mdx= markdown= html=<b>Snow</b> text=Snow addresses='
  );
  assert.deepEqual(asked, ['read', 'text/html', 'text/plain']);
  formats = {
    'text/uri-list': 'https://example.org',
    'text/markdown': '# Snow',
    'text/mdx': '<Note />',
  };
  assert.equal(
    await fast.read(),
    'mdx=<Note /> markdown=# Snow html= text= addresses=https://example.org'
  );
  assert.equal(await fast.readText(), '');
});

test('an older browser only gives and takes the text', async () => {
  const { readText, writeText } = modern();
  use({ readText, writeText });
  assert.equal(await fast.read(), 'mdx= markdown= html= text=Snow addresses=');
  assert.equal(await fast.write('Ice', '<i>Ice</i>'), 'copied');
  const late = await fast.begin(true);
  assert.deepEqual(asked, ['read text', 'write text']);
  assert.equal(await fast.finish(late, 'Hail', '<i>Hail</i>'), 'copied');
  assert.deepEqual(formats, { 'text/plain': 'Hail' });
  // Firefox once had all of it but the items.
  use(modern());
  delete globalThis.ClipboardItem;
  assert.equal(await fast.write('Rain', '<i>Rain</i>'), 'copied');
  assert.deepEqual(formats, { 'text/plain': 'Rain' });
});

test('an empty clipboard has nothing of all that', async () => {
  use({ read: async () => [] });
  assert.equal(await fast.read(), 'mdx= markdown= html= text= addresses=');
});

test('a page copies a text, with its looks if it has any', async () => {
  assert.equal(await fast.write('Ridge', ''), 'copied');
  assert.deepEqual(formats, { 'text/plain': 'Ridge' });
  assert.equal(await fast.write('Ridge', '<b>Ridge</b>'), 'copied');
  assert.deepEqual(formats, {
    'text/plain': 'Ridge',
    'text/html': '<b>Ridge</b>',
  });
});

test('a copy starts with the click, and what it copies comes later', async () => {
  const first = await fast.begin(false);
  const second = await fast.begin(true);
  assert.deepEqual(asked, ['write text/plain', 'write text/plain,text/html']);
  assert.equal(await fast.finish(second, 'é', '<b>é</b>'), 'copied');
  assert.deepEqual(formats, { 'text/plain': 'é', 'text/html': '<b>é</b>' });
  assert.equal(await fast.finish(first, 'Valley', ''), 'copied');
  assert.deepEqual(formats, { 'text/plain': 'Valley' });
  // Each of them is copied once.
  assert.match(await fast.finish(first, 'Again', ''), /^refused: /);
  // Nothing complains about a copy without anything.
  await fast.giveUp(await fast.begin(true));
  await new Promise((resolve) => setTimeout(resolve));
  assert.deepEqual(formats, { 'text/plain': 'Valley' });
});

test('a page hears that it may not read or copy', async () => {
  use({ read: refuse, readText: refuse, write: refuse, writeText: refuse });
  const copy = await fast.begin(true);
  for (const answer of [
    fast.read(),
    fast.readText(),
    fast.write('x', ''),
    fast.write('x', '<b>x</b>'),
    fast.finish(copy, 'x', '<b>x</b>'),
  ])
    assert.equal(await answer, 'refused: no permission');
  await fast.giveUp(await fast.begin(false));
  // A page without a secure address has no clipboard at all.
  use(undefined);
  for (const answer of [fast.read(), fast.readText(), fast.write('x', '')])
    assert.match(await answer, /^refused: ./);
  await fast.giveUp(await fast.begin(true));
});
