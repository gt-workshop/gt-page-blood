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
pub fn write(text: str) -> str needs { std.tasks.Tasks } {
    provide { host.web.Clipboard } { match try host.Clipboard.write(text) { .Ok(()) => "copied", .Err(e) => "refused: \${e.detail}" } }
}
/// Starts two copies, gives the first one up and ends the second one with this text.
pub fn copy_late(text: str) -> str needs { std.tasks.Tasks } {
    provide { host.web.Clipboard } {
        let (first, second) = (host.Clipboard.begin(), host.Clipboard.begin())
        host.Clipboard.give_up(first)
        match try host.Clipboard.finish(second, text) { .Ok(()) => "copied", .Err(e) => "refused: \${e.detail}" }
    }
}`,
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
  async write([item]) {
    const blob = await item.data['text/plain'];
    formats = { 'text/plain': await blob.text() };
  },
  async writeText(text) {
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

test('an older browser only gives the text', async () => {
  const { readText } = modern();
  use({ readText });
  assert.equal(await fast.read(), 'mdx= markdown= html= text=Snow addresses=');
  assert.deepEqual(asked, ['read text']);
});

test('an empty clipboard has nothing of all that', async () => {
  use({ read: async () => [] });
  assert.equal(await fast.read(), 'mdx= markdown= html= text= addresses=');
});

test('a page hears that it may not read or copy', async () => {
  use({ read: refuse, readText: refuse, write: refuse, writeText: refuse });
  for (const answer of [
    fast.read(),
    fast.readText(),
    fast.write('x'),
    fast.copyLate('x'),
  ])
    assert.equal(await answer, 'refused: no permission');
  // A page without a secure address has no clipboard at all.
  use(undefined);
  for (const answer of [fast.read(), fast.readText(), fast.write('x')])
    assert.match(await answer, /^refused: ./);
});

test('a page copies a text at once, or one that takes a while', async () => {
  assert.equal(await fast.write('Ridge'), 'copied');
  assert.deepEqual(formats, { 'text/plain': 'Ridge' });
  assert.equal(await fast.copyLate('Valley'), 'copied');
  assert.deepEqual(formats, { 'text/plain': 'Valley' });
  delete globalThis.ClipboardItem;
  assert.equal(await fast.copyLate('River'), 'copied');
  assert.deepEqual(formats, { 'text/plain': 'River' });
});
