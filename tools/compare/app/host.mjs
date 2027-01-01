// What the app does outside of its page: the original's own code, apps/desktop/src/host.ts, in a world of its own. It
// has the clock of the page, files in memory, and a keychain and a browser that are made up, and everything that it
// asks the internet for is answered by ../outside.mjs. ./build.mjs makes the program.
import * as crypto from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { compileFunction } from 'node:vm';
import { noise } from '../noise.mjs';
import { START } from '../time.mjs';
import { memoryFiles } from './files.mjs';

/** The address of the app's own page, and the one to which browsers bring the result of a sign-in. */
const APP = 'gtpage://app';
export const COMPANION = 'http://127.0.0.1:9465';
const services = new RegExp(noise.services);
/** Whether the page asks the app around it. */
export const isForHost = (url) => services.test(url.pathname);

/** What the program finds as global names instead of Node's. */
const WORLD = [
  'require',
  'module',
  'exports',
  'process',
  'Date',
  'performance',
  'setTimeout',
  'clearTimeout',
  'AbortSignal',
  'crypto',
  'fetch',
];
const nodes = createRequire(import.meta.url);

/** Random numbers that are the same each time. */
function chance() {
  let rolls = 0;
  const roll = () =>
    crypto.createHash('sha256').update(`roll ${++rolls}`).digest();
  const randomBytes = (size) =>
    Buffer.concat(Array.from({ length: Math.ceil(size / 32) }, roll)).subarray(
      0,
      size
    );
  function randomUUID() {
    const bytes = randomBytes(16);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    return bytes
      .toString('hex')
      .replace(/^(.{8})(.{4})(.{4})(.{4})/, '$1-$2-$3-$4-');
  }
  return { randomBytes, randomUUID };
}

const programs = new Map();
function load(file, world) {
  if (!programs.has(file))
    programs.set(file, compileFunction(readFileSync(file, 'utf8'), WORLD));
  const module = { exports: {} };
  const all = { ...world, module, exports: module.exports };
  programs.get(file)(...WORLD.map((name) => all[name]));
  return module.exports;
}

export class Host {
  /** What waits for a time, by its number. */
  #waiting = new Map();
  #lastId = 0;
  /** Work that Node does elsewhere, such as checking a signature. */
  #working = 0;
  /** Goes up whenever something begins or ends, so that a quiet moment can be told from a busy one. */
  #happened = 0;
  /** What the keychain and the files of the app hold, by their names. */
  files = new Map();
  /** A keychain that is locked refuses everything. */
  isLocked = false;
  /** The addresses that the app opened in the browser. */
  opened = [];

  constructor({ program, time, outside, log }) {
    this.time = time;
    this.outside = outside;
    const { createHost } = load(program, this.#world());
    this.app = createHost(
      '/',
      async (address) => {
        this.opened.push(address);
        log.push(`opens in the browser: ${address}`);
      },
      { directory: '/', keychainIdentity: 'test', safeStorage: this.#keychain }
    );
  }

  get #keychain() {
    const open = (value) => {
      if (this.isLocked) throw new Error('The keychain is locked');
      return value;
    };
    return {
      isAsyncEncryptionAvailable: async () => !this.isLocked,
      encryptStringAsync: async (text) => open(Buffer.from(text)),
      decryptStringAsync: async (data) => open({ result: data.toString() }),
    };
  }

  #world() {
    const now = () => this.time.now;
    class StillDate extends Date {
      constructor(...args) {
        if (args.length) super(...args);
        else super(now());
      }
      static now = now;
    }
    const wait = (run, ms = 0, ...args) => {
      const id = ++this.#lastId;
      this.#happened++;
      this.#waiting.set(id, { id, at: now() + ms, run: () => run(...args) });
      return { id, unref() {}, ref() {} };
    };
    const forget = (timer) => void this.#waiting.delete(timer?.id);
    class Signal extends AbortSignal {
      static timeout(ms) {
        const controller = new AbortController();
        const late = new DOMException('It took too long.', 'TimeoutError');
        wait(() => controller.abort(late), ms);
        return controller.signal;
      }
    }
    const pause = (ms, value, { signal } = {}) =>
      new Promise((resolve, reject) => {
        signal?.throwIfAborted();
        const timer = wait(() => {
          signal?.removeEventListener('abort', stop);
          resolve(value);
        }, ms);
        const stop = () => {
          forget(timer);
          reject(signal.reason);
        };
        signal?.addEventListener('abort', stop, { once: true });
      });
    const { randomBytes, randomUUID } = chance();
    const files = memoryFiles(this.files);
    const modules = {
      'node:crypto': { ...crypto, randomBytes, randomUUID },
      'node:fs': files.sync,
      'node:fs/promises': files.promises,
      'node:timers/promises': { setTimeout: pause },
      // Nothing may listen here. Browsers come in through `browse`.
      'node:http': {
        createServer: () => ({
          once() {},
          off() {},
          listen: (_port, _name, done) => done(),
          close() {},
          closeAllConnections() {},
        }),
      },
    };
    const { subtle } = crypto.webcrypto;
    return {
      require: (name) => modules[name] ?? nodes(name),
      process: { env: {}, versions: process.versions },
      Date: StillDate,
      performance: { now: () => now() - START },
      setTimeout: wait,
      clearTimeout: forget,
      AbortSignal: Signal,
      crypto: {
        randomUUID,
        subtle: new Proxy(subtle, {
          get:
            (_, name) =>
            (...args) =>
              this.#work(subtle[name](...args)),
        }),
      },
      fetch: (...args) => this.#fetch(...args),
    };
  }

  #begin() {
    this.#working++;
    this.#happened++;
  }

  #end() {
    this.#working--;
    this.#happened++;
  }

  /** Counts a promise as work until it's settled. */
  async #work(promise) {
    this.#begin();
    try {
      return await promise;
    } finally {
      this.#end();
    }
  }

  async #fetch(address, { signal, redirect, ...init } = {}) {
    signal?.throwIfAborted();
    const request = new Request(address, init);
    const body = init.body ? await request.text() : undefined;
    const stopped = Promise.withResolvers();
    const stop = () => stopped.reject(signal.reason);
    signal?.addEventListener('abort', stop, { once: true });
    const asked = this.outside.ask({
      method: request.method,
      url: new URL(request.url),
      headers: Object.fromEntries(request.headers),
      body,
      // An answer that a scene holds back is no work, so time goes on.
      pause: () => {
        this.#end();
        return () => this.#begin();
      },
    });
    const answer = await Promise.race([
      this.#work(asked),
      stopped.promise,
    ]).finally(() => signal?.removeEventListener('abort', stop));
    const { status = 200, type, headers, text, down } = answer ?? {};
    const isElsewhere = status >= 300 && status < 400 && redirect === 'error';
    if (!answer || down || isElsewhere) throw new TypeError('fetch failed');
    return new Response(text, {
      status,
      headers: { ...(type && { 'content-type': type }), ...headers },
    });
  }

  /** Waits until nothing goes on here, apart from what waits for a time or for an answer that is held back. */
  async calm() {
    for (;;) {
      const before = this.#happened;
      for (let i = 0; i < 3; i++) await new Promise(setImmediate);
      if (this.#working <= 0 && this.#happened === before) return;
    }
  }

  /** When something is due here. */
  get next() {
    return Math.min(...[...this.#waiting.values()].map(({ at }) => at));
  }

  /** Runs the first thing that is due at a time. Says whether there was one. */
  run(until) {
    const [first] = [...this.#waiting.values()]
      .filter(({ at }) => at <= until)
      .toSorted((a, b) => a.at - b.at || a.id - b.id);
    if (!first) return false;
    this.#waiting.delete(first.id);
    this.#happened++;
    first.run();
    return true;
  }

  /** Answers a question of the page, which doesn't keep time from passing. */
  async answer(route) {
    const request = route.request();
    // The page asks in the middle of a step of time. What time it is then is only known after that step.
    await this.time.step;
    const resume = this.outside.traffic.hold(request);
    const response = await this.app.handle(
      new Request(APP + new URL(request.url()).pathname, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: request.postData(),
      })
    );
    const body = Buffer.from(await response.arrayBuffer());
    resume();
    const { status, headers } = response;
    // The page may have given up by now.
    await route
      .fulfill({ status, headers: Object.fromEntries(headers), body })
      .catch(() => {});
  }

  /** What the app answers a browser that comes back from a sign-in. */
  browse(address, { method = 'GET', headers = {}, body } = {}) {
    const { host } = new URL(COMPANION);
    return this.app.browser(
      new Request(address, { method, headers: { host, ...headers }, body })
    );
  }
}
