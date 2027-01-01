// The browser's services, with a server that answers in every way one can.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, test } from 'node:test';
import { build } from '../../../../tools/bloodjs/test/build.mjs';

const { fast } = await build(
  `
fn tell(answer: Result<host.Response, host.NoAnswer>) -> str {
    match answer {
        .Ok(a) => "\${a.status} \${a.header("x-name") ?? "-"} \${a.body}"
        .Err(.Late) => "late"
        .Err(.TooLong) => "too long"
        .Err(.Unreachable { .. }) => "unreachable"
    }
}
fn ask(move r: host.Request) -> str needs { host.Net, std.tasks.Tasks } { tell(try host.Net.send(move r)) }
pub fn get(url: str, wait_ms: u32, most: u32) -> str needs { std.tasks.Tasks } { provide { host.web.Fetch } { ask(host.Request { url: url.clone(), wait_ms, most }) } }
pub fn raw(url: str) -> str needs { std.tasks.Tasks } {
    provide { host.web.Fetch } {
        let answer = host.Net.send_until(host.Request.get(url), { data => data == "stop" }) ?? host.Response { status: 0 }
        "\${answer.is_utf8} \${answer.has_mark} \${answer.body}"
    }
}
pub fn strict(url: str) -> str needs { std.tasks.Tasks } { provide { host.web.Fetch } { ask(host.Request { url: url.clone(), redirects: .Refuse }) } }
pub fn reach(url: str) -> str needs { std.tasks.Tasks } { provide { host.web.Fetch } { ask(host.Request { url: url.clone(), public_only: true }) } }
pub fn post(url: str, body: str) -> str needs { std.tasks.Tasks } { provide { host.web.Fetch } { ask(host.Request.post(url, body.clone()).header("X-Name", "Ada")) } }
/// Why the text can't be kept, what there is after setting it, and what there is after removing it.
pub fn keep(name: str, text: str) -> Vec<str> {
    provide { host.web.Local("gt-page-") } {
        let problem = match try host.Settings.set(name, text) { .Ok(()) => "", .Err(e) => e.detail }
        let now = host.Settings.get(name) ?? "nothing"
        host.Settings.remove(name)
        [problem, now, host.Settings.get(name) ?? "nothing"]
    }
}
/// The address after this one was shown, or why it wasn't.
pub fn show(address: str) -> str {
    provide { host.web.Tab } { match try host.Window.show_address(address) { .Ok(()) => host.Window.address(), .Err(e) => e.detail } }
}
pub fn open_beside(url: str) { provide { host.web.Tab } { host.Window.open_beside(url) } }
pub fn reload() { provide { host.web.Tab } { host.Window.reload() } }
pub fn save(name: str, kind: str, text: str) -> str {
    provide { host.web.Tab } { match try host.Window.save(name, kind, text) { .Ok(()) => "", .Err(e) => e.detail } }
}
pub fn begin() -> u32 needs { std.tasks.Tasks } { provide { host.web.Clipboard } { host.Clipboard.begin() } }
pub fn finish(id: u32, text: str) -> str needs { std.tasks.Tasks } {
    provide { host.web.Clipboard } { match try host.Clipboard.finish(id, text) { .Ok(()) => "", .Err(e) => e.detail } }
}
pub fn give_up(id: u32) needs { std.tasks.Tasks } { provide { host.web.Clipboard } { host.Clipboard.give_up(id) } }`,
  ['host', 'host.web']
);

const server = createServer(async (request, response) => {
  const path = request.url;
  if (path === '/slow') return;
  if (path === '/moved')
    return response.writeHead(302, { Location: '/plain' }).end();
  if (path === '/long') return response.end('é'.repeat(5000));
  if (path === '/who')
    return response.end(
      `${request.headers.referer} ${request.headers['cache-control']}`
    );
  if (path === '/mark') return response.end('\uFEFFé');
  if (path === '/latin') return response.end(Buffer.from([0x63, 0xe9]));
  if (path === '/echo') {
    let text = '';
    for await (const part of request) text += part;
    response.setHeader('X-Name', request.headers['x-name']);
    return response.end(`${request.method} ${text}`);
  }
  response.writeHead(path === '/plain' ? 200 : 404).end(`at ${path}`);
});
await new Promise((ready) => server.listen(0, 'localhost', ready));
const at = `http://localhost:${server.address().port}`;
after(() => server.closeAllConnections() ?? server.close());

test('a page gets the answer, whatever it is', async () => {
  assert.equal(await fast.get(`${at}/plain`, 5000, 100), '200 - at /plain');
  assert.equal(await fast.get(`${at}/none`, 5000, 100), '404 - at /none');
  assert.equal(await fast.get(`${at}/moved`, 5000, 100), '200 - at /plain');
  assert.equal(await fast.post(`${at}/echo`, 'hé'), '200 Ada POST hé');
});

test('a page hears how a text was written', async () => {
  assert.equal(await fast.raw(`${at}/long`), 'true false ' + 'é'.repeat(5000));
  assert.equal(await fast.raw(`${at}/mark`), 'true true é');
  assert.equal(await fast.raw(`${at}/latin`), 'false false c\uFFFD');
});

test('a server always hears the question, and not who asks', async () => {
  assert.equal(await fast.raw(`${at}/who`), 'true false undefined no-cache');
});

test('a page hears why there is no answer', async () => {
  assert.equal(await fast.get(`${at}/slow`, 50, 100), 'late');
  assert.equal(await fast.get(`${at}/long`, 5000, 100), 'too long');
  assert.equal(await fast.get('http://localhost:1/', 5000, 100), 'unreachable');
  assert.equal(await fast.strict(`${at}/moved`), 'unreachable');
});

test('a page can’t promise that a server is public', async () => {
  assert.equal(await fast.reach(`${at}/plain`), 'unreachable');
});

test('settings are in localStorage, or stay a while when it refuses', () => {
  const [problem, ...rest] = fast.keep('theme', 'dark');
  assert.notEqual(problem, '');
  assert.deepEqual(rest, ['dark', 'nothing']);
  const kept = new Map();
  globalThis.localStorage = {
    getItem: (key) => kept.get(key) ?? null,
    setItem: (key, text) => {
      if (text.length > 9) throw new DOMException('full', 'QuotaExceededError');
      kept.set(key, text);
    },
    removeItem: (key) => kept.delete(key),
  };
  assert.deepEqual(fast.keep('theme', 'dark'), ['', 'dark', 'nothing']);
  kept.set('gt-page-order', 'by name');
  assert.deepEqual(fast.keep('order', 'by the date'), [
    'QuotaExceededError: full',
    'by the date',
    'nothing',
  ]);
});

/** Puts something in place of what Node has, or doesn't have. */
const stand = (name, value) =>
  Object.defineProperty(globalThis, name, { value, configurable: true });

test('a tab shows other addresses and opens pages beside it', () => {
  const said = [];
  stand('location', {
    href: 'https://gt.page/old?a=1',
    reload: () => said.push('reload'),
  });
  stand('history', {
    state: 7,
    replaceState(state, _, url) {
      if (url === '/often')
        throw new DOMException('slow down', 'SecurityError');
      said.push(state);
      location.href = new URL(url, location.href).href;
    },
  });
  stand('window', { open: (...given) => void said.push(given.join(' ')) });
  assert.equal(fast.show('/new'), 'https://gt.page/new');
  assert.match(fast.show('/often'), /slow down/);
  fast.openBeside('https://example.com/');
  fast.reload();
  // What the browser keeps for this step stays.
  const beside = 'https://example.com/ _blank noopener,noreferrer';
  assert.deepEqual(said, [7, beside, 'reload']);
});

test('a tab gives a file to the person', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const given = [];
  const files = new Map();
  const link = { click: () => given.push([link.download, link.href]) };
  stand('document', { createElement: () => link });
  t.mock.method(URL, 'createObjectURL', (blob) => {
    files.set(`blob:${files.size}`, blob);
    return `blob:${files.size - 1}`;
  });
  t.mock.method(URL, 'revokeObjectURL', (url) => files.delete(url));
  assert.equal(fast.save('Café.md', 'text/markdown;charset=utf-8', 'é'), '');
  assert.deepEqual(given, [['Café.md', 'blob:0']]);
  const blob = files.get('blob:0');
  assert.equal(blob.type, 'text/markdown;charset=utf-8');
  assert.equal(await blob.text(), 'é');
  // The browser needs a moment to read it.
  t.mock.timers.tick(1000);
  assert.equal(files.size, 0);
  link.click = () => {
    throw new Error('no room');
  };
  assert.match(fast.save('a.md', 'text/markdown', 'a'), /no room/);
});

test('a copy starts with the click, and its text comes later', async () => {
  const copied = [];
  let refuses = false;
  class ClipboardItem {
    constructor(data) {
      this.data = data;
    }
  }
  const clipboard = {
    async write([item]) {
      copied.push('started');
      const blob = await item.data['text/plain'];
      if (refuses) throw new DOMException('not now', 'NotAllowedError');
      copied.push(`${blob.type} ${await blob.text()}`);
    },
    writeText: async (text) => void copied.push(`only ${text}`),
  };
  stand('navigator', { clipboard });
  stand('ClipboardItem', ClipboardItem);
  const first = await fast.begin();
  assert.deepEqual(copied, ['started']);
  assert.equal(await fast.finish(first, '# é'), '');
  assert.deepEqual(copied.splice(0), ['started', 'text/plain # é']);
  // Nothing complains about a copy without a text.
  await fast.giveUp(await fast.begin());
  await new Promise((resolve) => setTimeout(resolve));
  assert.deepEqual(copied.splice(0), ['started']);
  refuses = true;
  assert.match(await fast.finish(await fast.begin(), 'a'), /not now/);
  // An older browser gets the text once it is there.
  stand('ClipboardItem', undefined);
  const old = await fast.begin();
  assert.equal(await fast.finish(old, 'b'), '');
  assert.deepEqual(copied.splice(0), ['started', 'only b']);
});
