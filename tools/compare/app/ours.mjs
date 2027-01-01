// What the page of the new version asks its computer for. ../page/computer.mjs brings the questions, and the names are
// those in packages/page/web/app/computer.blood. The page has its clock with it and talks to the internet itself, so
// nothing happens here unless it asks.
import { createDecipheriv, createPublicKey, verify } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { dist } from '../../../apps/web/build/folders.ts';
import { TYPES } from '../../../apps/web/serve/server.ts';
import { Computer } from './computer.mjs';
import { movedIn } from './kept.mjs';

/** Where the button at the end of a sign-in asks for the window of the app. */
const RETURN = '/return';
/** The pages for a sign-in, and their files. */
const PAGES = join(dist, 'signin/static');
const base64 = (bytes) => Buffer.from(bytes).toString('base64url');

export class Ours extends Computer {
  /** Whether browsers can come back. */
  #isOpen = false;
  /** Questions for the next browser that comes to one of their paths. */
  #waiting = new Set();
  /** What to do with the page for a visit, by its number. */
  #visits = new Map();
  #lastVisit = 0;
  #files = new Map();

  /** `files` is what the original's app kept. */
  constructor({ files = {}, ...more }) {
    super(more);
    Object.assign(this, movedIn(files));
  }

  /** The app is closed and opened again. */
  start() {
    this.#isOpen = false;
    this.disconnect();
  }

  /** The page goes away, and its questions with it. */
  disconnect() {
    this.#waiting.clear();
  }

  // Nothing here waits for a time, or goes on without the page.
  next = Infinity;
  run() {
    return false;
  }
  async calm() {}

  /** What the computer does for somebody who asks. */
  #answers(asker) {
    const unlocked = () => {
      if (this.isLocked) throw new Error('The keychain is locked');
      return this.secrets;
    };
    const keep = (place, name, value) =>
      void (value === undefined ? place.delete(name) : place.set(name, value));
    return {
      secret: (name) => unlocked().get(name),
      keepSecret: (name, text) => keep(unlocked(), name, text),
      file: (name) => this.#files.get(name),
      keepFile: (name, data) => keep(this.#files, name, data),
      open: (address) => this.open(address),
      listen: () => {
        if (!this.hasPort) throw new Error('The port is in use');
        this.#isOpen = true;
      },
      next: (paths) => this.#nextVisit(asker, paths),
      answer: (visit, page) => this.#visits.get(visit)(page),
      opened(key, nonce, sealed) {
        const [text, tag] = [sealed.slice(0, -16), sealed.slice(-16)];
        const open = createDecipheriv(
          'aes-256-gcm',
          Buffer.from(key),
          Buffer.from(nonce)
        ).setAuthTag(Buffer.from(tag));
        return [...open.update(Buffer.from(text)), ...open.final()];
      },
      isSigned: ({ modulus, exponent }, message, signature) => {
        const key = { kty: 'RSA', n: base64(modulus), e: base64(exponent) };
        return verify(
          'RSA-SHA256',
          Buffer.from(message),
          createPublicKey({ key, format: 'jwk' }),
          Buffer.from(signature)
        );
      },
    };
  }

  /**
   * Answers a question, which is what the computer should do and with what. `asker` has `isGone()`, and `pause()`, which
   * is called when the answer takes longer, because a person has to do something. It gives what to call when that is over.
   */
  async reply([what, ...given], asker) {
    try {
      return { value: await this.#answers(asker)[what](...given) };
    } catch ({ message }) {
      return { problem: message };
    }
  }

  /** Answers a question of the page. */
  async answer(route) {
    const request = route.request();
    const said = await this.reply(request.postDataJSON(), {
      isGone: () => Boolean(request.failure()),
      pause: () => this.outside.traffic.hold(request),
    });
    await this.outside
      .line()
      .give(request, () => route.fulfill({ json: said }));
  }

  /** Waits for a browser, which doesn't keep time from passing. Gives a visit without a path if none can come. */
  async #nextVisit(asker, paths) {
    if (!this.#isOpen) return { id: 0, path: '' };
    const resume = asker.pause();
    const visit = await new Promise((come) =>
      this.#waiting.add({ asker, paths, come })
    );
    resume();
    return visit;
  }

  async visit(request) {
    const { pathname: path, search } = new URL(request.url);
    const isMeant = (top) =>
      path === top || (top.endsWith('/') && path.startsWith(top));
    const question = [...this.#waiting].find(
      ({ asker, paths }) => !asker.isGone() && paths.some(isMeant)
    );
    if (question) {
      this.#waiting.delete(question);
      const id = ++this.#lastVisit;
      const answered = new Promise((done) => this.#visits.set(id, done));
      question.come({
        id,
        method: request.method,
        path,
        query: search.slice(1),
        headers: [...request.headers],
        body: await request.text(),
      });
      const { status, headers, body, data } = await answered;
      const content = data.length ? Buffer.from(data) : body;
      const init = { status, headers };
      return new Response(status === 204 ? undefined : content, init);
    }
    if (path === RETURN && request.method === 'POST') {
      // Browsers set this themselves, so that no other website can bring the window forward.
      const isOwn = request.headers.get('sec-fetch-site') === 'same-origin';
      if (isOwn) this.show();
      return new Response(undefined, { status: isOwn ? 204 : 403 });
    }
    const file = await readFile(join(PAGES, path)).catch(() => undefined);
    if (!file) return new Response(undefined, { status: 404 });
    const headers = { 'content-type': TYPES[extname(path)] };
    return new Response(file, { headers });
  }
}
