import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { connect } from 'node:http2';
import { test } from 'node:test';
import { brotliDecompressSync } from 'node:zlib';
import { makeCertificate, openFront } from '../speed/front.mjs';

const PAGE = '<!doctype html><p>A river.</p>';

/** A server of a quick build, which says when there is another one. */
async function serve() {
  const server = createServer((request, response) => {
    if (request.url === '/_/changes') {
      response.writeHead(200, { 'Content-Type': 'text/event-stream' });
      response.write('\n');
      return;
    }
    response.writeHead(200, { 'Content-Type': 'text/html' }).end(PAGE);
  });
  server.listen(0, 'localhost');
  await once(server, 'listening');
  return server;
}

test('a page comes packed and only once, and an answer without an end not at all', async () => {
  const server = await serve();
  const certificate = makeCertificate();
  const front = await openFront(
    `http://localhost:${server.address().port}`,
    certificate
  );
  const visit = connect(front.url, { ca: certificate.cert });
  async function ask(path, headers) {
    const request = visit.request({ ':path': path, ...headers });
    const signal = AbortSignal.timeout(5000);
    const [answer] = await once(request, 'response', { signal });
    const body = [];
    for await (const part of request) body.push(part);
    return { answer, body: Buffer.concat(body) };
  }
  try {
    const first = await ask('/');
    assert.equal(first.answer[':status'], 200);
    assert.equal(brotliDecompressSync(first.body).toString(), PAGE);
    const again = await ask('/', { 'if-none-match': first.answer.etag });
    assert.equal(again.answer[':status'], 304);
    assert.equal(again.body.length, 0);
    const { answer } = await ask('/_/changes');
    assert.equal(answer[':status'], 404);
    assert.deepEqual(
      front.sent.map(({ path, kind, bytes }) => [path, kind, bytes]),
      [
        ['/', 'page', first.body.length],
        ['/', 'page', 0],
        ['/_/changes', 'other', 0],
      ]
    );
  } finally {
    visit.destroy();
    front.close();
    server.close();
    server.closeAllConnections();
  }
});
