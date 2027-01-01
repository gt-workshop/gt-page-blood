// Made-up servers for both versions, which keep what each of them asks. A reply has a `status`, `headers`, and a `body`
// of bytes that may come in `pieces`. Without a reply nobody is there.
import crypto from 'node:crypto';
import { syncBuiltinESMExports } from 'node:module';
import { join } from 'node:path';
import timers from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { below } from './texts.mjs';

/** Builds a reply. Anything but bytes is sent as JSON. */
export function reply(status, value, type = 'application/json', more = {}) {
  const body = Buffer.isBuffer(value)
    ? value
    : Buffer.from(JSON.stringify(value) ?? '');
  const headers = type === undefined ? {} : { 'content-type': type };
  return { status, headers: { ...headers, ...more }, body };
}

/** Answers that can't have a body. */
const isEmpty = (status) => status === 204 || status === 205 || status === 304;
const fatal = { fatal: true };

/** The network for ours. `folder` is where the code of Blood is, whose errors say that nobody is there. */
export async function ourNet(folder, answer) {
  const { BloodError } = await import(
    pathToFileURL(join(folder, 'blood-runtime.js')).href
  );
  const asked = [];
  const sendUntil = (request, last) => {
    const headers = Object.fromEntries(new Headers(request.headers));
    const redirect = request.redirects === 'Refuse' ? 'error' : 'follow';
    const { url, method, body, waitMs } = request;
    asked.push({
      url,
      method,
      headers,
      body,
      redirect,
      wait: waitMs || undefined,
    });
    const given = answer(url, body);
    if (!given)
      throw new BloodError('host.NoAnswer', {
        $: 'Unreachable',
        detail: 'Nobody is there',
      });
    const bytes = isEmpty(given.status) ? Buffer.alloc(0) : given.body;
    if (bytes.length > request.most)
      throw new BloodError('host.NoAnswer', 'TooLong');
    const common = {
      status: given.status,
      headers: [...new Headers(given.headers)],
      hasMark: bytes.indexOf('\ufeff') === 0,
    };
    try {
      const text = new TextDecoder('utf-8', fatal).decode(bytes);
      return {
        ...common,
        body: text.slice(0, endOf(text, last)),
        isUtf8: true,
      };
    } catch (error) {
      if (!(error instanceof TypeError)) throw error;
      return {
        ...common,
        body: new TextDecoder().decode(bytes),
        isUtf8: false,
      };
    }
  };
  return {
    asked,
    net: { send: (request) => sendUntil(request, () => false), sendUntil },
  };
}
/** Where the event ends after which nothing is read any more. */
function endOf(text, last) {
  let from = 0;
  for (const { 0: end, index } of text.matchAll(/\r?\n\r?\n/g)) {
    const data = text
      .slice(from, index)
      .split(/\r?\n/)
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).trimStart())
      .join('\n');
    from = index + end.length;
    if (data && last(data)) return from;
  }
  return text.length;
}

/** The same for the original, which asks with `fetch`. */
export function theirNet(t, answer) {
  const asked = [];
  let wait;
  t.mock.method(AbortSignal, 'timeout', (ms) => {
    wait = ms;
    return new AbortController().signal;
  });
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const own = wait;
    wait = undefined;
    const request = new Request(url, options);
    const headers = Object.fromEntries(request.headers);
    // What Node sends for a request that no cache should answer.
    if (request.cache === 'no-store') {
      headers.pragma = 'no-cache';
      headers['cache-control'] = 'no-cache';
    }
    const { method, redirect } = request;
    const at =
      asked.push({
        url: request.url,
        method,
        headers,
        body: '',
        redirect,
        wait: own,
      }) - 1;
    const body = await request.text();
    asked[at].body = body;
    const given = answer(request.url, body);
    if (!given) throw new TypeError('fetch failed');
    const { status } = given;
    return new Response(isEmpty(status) ? null : inPieces(given), {
      status,
      headers: given.headers,
    });
  });
  return asked;
}
const inPieces = ({ body, pieces = [body] }) =>
  new ReadableStream({
    start(controller) {
      for (const piece of pieces)
        if (piece.length) controller.enqueue(new Uint8Array(piece));
      controller.close();
    },
  });

/** Ends the pauses of both versions at once, and keeps how long they would have been. Nothing else gets late. */
export function skipPauses(t, longest) {
  const pauses = [];
  const limits = [];
  t.mock.method(timers, 'setTimeout', async (ms) => void pauses.push(ms));
  syncBuiltinESMExports();
  t.mock.method(globalThis, 'setTimeout', (done, ms) => {
    if (ms > longest) return void limits.push(ms);
    pauses.push(ms);
    queueMicrotask(done);
  });
  return { pauses, limits };
}

/** What is the same for both versions: what servers answer, which `replyTo` makes up when the first one asks, and chance. */
export class Shared {
  replies = [];
  constructor(replyTo) {
    this.replyTo = replyTo;
    this.newStep();
  }
  /** Goes on to something else. */
  newStep() {
    this.replies.length = 0;
    this.drawn = new Map();
    this.turn();
  }
  /** Starts over for the other version. */
  turn() {
    this.asked = this.draws = 0;
  }
  answer = (url, body) => {
    const i = this.asked++;
    if (!(i in this.replies)) this.replies[i] = this.replyTo(url, body);
    return this.replies[i];
  };
  bytes = (n) => {
    const key = `${n} ${this.draws++}`;
    if (!this.drawn.has(key))
      this.drawn.set(
        key,
        Uint8Array.from({ length: n }, () => below(256))
      );
    return this.drawn.get(key);
  };
  /** Gives the original these bytes too. */
  mockChance(t) {
    t.mock.method(crypto, 'randomBytes', (n) => Buffer.from(this.bytes(n)));
    syncBuiltinESMExports();
  }
  /** The answers of this step, for whoever looks into a failure. */
  show = () =>
    this.replies
      .map((r) =>
        r
          ? `${r.status} ${r.headers['content-type']} ${String(r.body).slice(0, 600)}`
          : 'nobody'
      )
      .join('\n');
}

/** Calls a function of Blood with the services that it needs. In which order it takes them is up to the compiler. */
export function call(f, given, services) {
  const names = /\(([^)]*)\)/.exec(String(f))[1].split(', ');
  return f(
    ...given,
    ...names.slice(given.length).map((name) => services[name])
  );
}
