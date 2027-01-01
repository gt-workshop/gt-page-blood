// A made-up server for both versions, which keeps what each of them asks.

/** The network for ours. `reply` gets an address and what was sent, and says the status and the text of the answer. */
export function ourNet(reply) {
  const asked = [];
  const send = (request) => {
    asked.push({
      url: request.url,
      method: request.method.toUpperCase(),
      headers: Object.fromEntries(
        request.headers.map(([name, value]) => [name.toLowerCase(), value])
      ),
      body: request.body,
      redirect: request.redirects === 'Refuse' ? 'error' : 'follow',
      wait: request.waitMs,
    });
    const { status, body } = reply(request.url, request.body);
    return { status, headers: [], body, isUtf8: true, hasMark: false };
  };
  // Ours has to say where a stream ends. It doesn't get to see what comes after that.
  const sendUntil = (request, last) => {
    const answer = send(request);
    let body = '';
    for (const event of answer.body.split(/(?<=\n\r?\n)/)) {
      body += event;
      const data = /\n\r?\n$/.test(event) && dataOf(event);
      if (data && last(data)) break;
    }
    return { ...answer, body };
  };
  return { asked, net: { send, sendUntil } };
}
const dataOf = (event) =>
  event
    .split(/\r?\n/)
    .filter((line) => line.startsWith('data:'))
    .map((line) => line.slice(5).trimStart())
    .join('\n');

/** The same server for the original, and what it was asked. */
export function theirNet(t, reply) {
  const asked = [];
  let wait;
  t.mock.method(AbortSignal, 'timeout', (ms) => {
    wait = ms;
    return new AbortController().signal;
  });
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const request = new Request(url, options);
    const headers = Object.fromEntries(request.headers);
    // `jose` says its name and refuses a redirect by not following it.
    delete headers['user-agent'];
    // What Node sends for a request that no cache should answer.
    if (request.cache === 'no-store') {
      headers.pragma = 'no-cache';
      headers['cache-control'] = 'no-cache';
    }
    asked.push({
      url: request.url,
      method: request.method,
      headers,
      body: await request.text(),
      redirect: request.redirect === 'manual' ? 'error' : request.redirect,
      wait,
    });
    const { status, body, pieces } = reply(request.url, asked.at(-1).body);
    return new Response(pieces ? inPieces(pieces) : body, { status });
  });
  return asked;
}

/** A body that comes in these pieces. */
const inPieces = (pieces) =>
  new ReadableStream({
    start(controller) {
      for (const piece of pieces) controller.enqueue(piece);
      controller.close();
    },
  });
