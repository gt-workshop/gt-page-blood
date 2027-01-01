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
        let answer = host.Net.send(host.Request.get(url)) ?? host.Response { status: 0 }
        "\${answer.is_utf8} \${answer.has_mark} \${answer.body}"
    }
}
pub fn strict(url: str) -> str needs { std.tasks.Tasks } { provide { host.web.Fetch } { ask(host.Request { url: url.clone(), redirects: .Refuse }) } }
pub fn post(url: str, body: str) -> str needs { std.tasks.Tasks } { provide { host.web.Fetch } { ask(host.Request.post(url, body.clone()).header("X-Name", "Ada")) } }
pub fn keep(name: str, text: str) -> str {
    provide { host.web.Local("gt-page-") } {
        host.Settings.set(name, text)
        let now = host.Settings.get(name) ?? "nothing"
        host.Settings.remove(name)
        "$now, \${host.Settings.get(name) ?? "nothing"}"
    }
}`,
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

test('settings are in localStorage, when there is one', () => {
  assert.equal(fast.keep('theme', 'dark'), 'nothing, nothing');
  const kept = new Map();
  globalThis.localStorage = {
    getItem: (key) => kept.get(key) ?? null,
    setItem: (key, text) => kept.set(key, text),
    removeItem: (key) => kept.delete(key),
  };
  assert.equal(fast.keep('theme', 'dark'), 'dark, nothing');
});
