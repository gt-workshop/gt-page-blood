import assert from 'node:assert/strict';
import { subscribe, unsubscribe } from 'node:diagnostics_channel';
import { createServer } from 'node:http';
import { after, test } from 'node:test';
import { get } from '../get.mjs';

const server = createServer((_, response) => response.end('here'));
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
