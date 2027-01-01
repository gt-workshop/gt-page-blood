import assert from 'node:assert/strict';
import { subscribe, unsubscribe } from 'node:diagnostics_channel';
import { createServer } from 'node:http';
import { after, test } from 'node:test';
import { get, isThere } from '../get.mjs';

const sent = [];
const server = createServer((request, response) => {
  if (request.url !== '/slowly') return response.end('here');
  response.write('here');
  setTimeout(() => response.end(() => sent.push(request.url)), 20);
});
await new Promise((resolve) => server.listen(0, 'localhost', resolve));
const url = `http://localhost:${server.address().port}`;
after(() => server.close());

/** Does nothing else for so long, like somebody who compares large pictures. */
const beBusy = (ms) =>
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

test('a server answers, even if this program is busy when the connection begins', async () => {
  let connections = 0;
  const begins = ({ socket }) =>
    socket.once('connectionAttempt', () => {
      connections++;
      queueMicrotask(() => beBusy(1000));
    });
  subscribe('net.client.socket', begins);
  const answer = await get(url).then((response) => response.text());
  unsubscribe('net.client.socket', begins);
  assert.equal(answer, 'here');
  assert.equal(connections, 1);
});

test('whoever is there has said everything once that is known', async () => {
  assert.equal(await isThere(`${url}/slowly`), true);
  assert.deepEqual(sent, ['/slowly']);
  assert.equal(await isThere('http://localhost:1'), false);
});
