// Reads files through Node's own modules, with servers and names that are made up.
import assert from 'node:assert/strict';
import dns from 'node:dns';
import { EventEmitter } from 'node:events';
import https from 'node:https';
import { Readable } from 'node:stream';
import test from 'node:test';
import { build } from '../../../../tools/bloodjs/test/build.mjs';

const ORIGIN = 'https://gt.page';
const FILE = 'https://docs.example.org/Guide%20one.mdx';

const { fast: node } = await build(
  `
layer Nothing: site.Depot {
    fn setting(_name: str) -> Option<str> { .None }
    fn size(_file: str) -> u64 { 0 }
}
pub fn answer(move request: site.Request, gone: js.Signal) -> site.Answer needs { std.tasks.Tasks } {
    provide { Nothing } { site.node.answer(site.Request { method: .Post, ..request }, gone) }
}
`,
  ['site', 'site.node'],
  { onlyFast: true }
);

const post = (url, { signal = new AbortController().signal } = {}) =>
  node.answer(
    {
      url: ORIGIN + '/markdown',
      headers: [
        ['content-type', 'application/json'],
        ['origin', ORIGIN],
      ],
      body: JSON.stringify({ url }),
    },
    signal
  );
const status = async (...given) => (await post(...given)).page.status;

/** Answers every request with this, as `https.get` would. */
function serve(t, answer) {
  return t.mock.method(https, 'get', (_url, _options, receive) => {
    receive(answer());
    return new EventEmitter();
  });
}
const response = (body, headers = {}, statusCode = 200) =>
  Object.assign(Readable.from(body), { statusCode, headers });

test('nothing is asked for an address that is not one of a public file', async (t) => {
  const get = t.mock.method(https, 'get', () => assert.fail());
  for (const host of ['localhost', '127.0.0.1', '8.8.8.8', '[::1]'])
    assert.equal(
      await status(FILE.replace('docs.example.org', host)),
      400,
      host
    );
  assert.equal(await status(FILE, { signal: AbortSignal.abort() }), 502);
  assert.equal(get.mock.callCount(), 0);
});

test('the socket uses the address that was checked', async (t) => {
  const get = t.mock.method(https, 'get', () => {
    throw new Error('unavailable');
  });
  assert.equal(await status(FILE), 502);
  const [url, options] = get.mock.calls[0].arguments;
  assert.equal(String(url), FILE);
  assert.equal(options.family, 4);
  assert.equal(options.agent, false);
  assert.ok(options.signal instanceof AbortSignal);
  assert.deepEqual(options.headers, {
    Accept: 'text/markdown, text/mdx, text/plain',
  });
  let address = '';
  const resolve = t.mock.method(dns, 'lookup', (_name, family, done) => {
    assert.equal(family, 4);
    done(null, address);
  });
  const closed = `127.0.0.1 10.0.0.8 172.18.1.1 192.168.0.5 169.254.169.254 100.64.0.1
    0.0.0.0 225.1.2.3 ::1 ::ffff:127.0.0.1`;
  for (address of [...closed.split(/\s+/), '8.8.8.8']) {
    resolve.mock.resetCalls();
    const done = t.mock.fn();
    options.lookup('docs.example.org', {}, done);
    assert.equal(resolve.mock.callCount(), 1);
    assert.equal(done.mock.callCount(), 1);
    const given = done.mock.calls[0].arguments;
    if (address === '8.8.8.8') assert.deepEqual(given, [null, address, 4]);
    else assert.ok(given[0] instanceof Error, address);
  }
  resolve.mock.mockImplementation((_name, _family, done) =>
    done(new Error('no such name'))
  );
  const done = t.mock.fn();
  options.lookup('docs.example.org', {}, done);
  assert.equal(done.mock.calls[0].arguments[0].message, 'no such name');
});

test('the answer is the text, without what its server says about it', async (t) => {
  const text = '# Guide\n\n<Note /> Käse 🧀\n';
  const bytes = Buffer.from(text);
  let answer;
  const get = serve(t, () => answer);
  // One of the characters is in two pieces.
  answer = response([bytes.subarray(0, 21), bytes.subarray(21)], {
    'content-type': 'text/markdown',
    'set-cookie': ['untrusted'],
    location: 'https://example.org/redirect.md',
  });
  const { page } = await post(FILE);
  assert.equal(page.status, 200);
  assert.equal(page.body, text);
  const headers = new Map(page.headers);
  assert.match(headers.get('content-type'), /^text\/plain/);
  assert.equal(headers.get('cache-control'), 'no-store');
  assert.equal(headers.get('set-cookie'), undefined);
  assert.equal(headers.get('location'), undefined);
  assert.equal(get.mock.callCount(), 1);

  const plain = { 'content-type': 'text/plain' };
  const long = { ...plain, 'content-length': '9000000' };
  const cases = [
    ['a redirect', [text], plain, 302, 502],
    ['a page', [text], { 'content-type': 'text/html' }, 200, 502],
    ['a long page', [text], { ...long, 'content-type': 'text/html' }, 200, 502],
    ['said to be long', [text], long, 200, 413],
    ['long', [Buffer.alloc(2 ** 21, 'a'), 'a'], plain, 200, 413],
    ['as long as it may be', [Buffer.alloc(2 ** 21, 'a')], plain, 200, 200],
    ['not UTF-8', [Buffer.from([0x61, 0xff])], plain, 200, 502],
    ['cut in a character', [Buffer.from([0x61, 0xf0])], plain, 200, 502],
    ['an HTML page', ['<html><p>'], plain, 200, 502],
  ];
  for (const [name, body, headers, upstream, expected] of cases) {
    answer = response(body, headers, upstream);
    const asked = answer;
    assert.equal(await status(FILE), expected, name);
    assert.ok(asked.destroyed, name);
  }
});

test('whoever leaves stops the file, and gets nothing of it', async (t) => {
  const stopper = new AbortController();
  const stream = new Readable({
    read() {
      this.push(Buffer.from('# Partial'));
      stopper.abort();
    },
  });
  serve(t, () => Object.assign(stream, { statusCode: 200, headers: {} }));
  const { page } = await post(FILE, { signal: stopper.signal });
  assert.equal(page.status, 502);
  assert.equal(page.body, '');
  assert.ok(stream.destroyed);
});
