// What the page of the new version asks its computer for. ../page/computer.mjs brings the questions, and the names are
// those in packages/page/web/app/computer.blood. The page has its clock with it and talks to the internet itself, so
// nothing happens here unless it asks.
import { createPublicKey, verify } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { TYPES } from '../../../apps/web/serve/server.ts';
import { site as signIn } from '../../../apps/web/signin/site.ts';
import { Computer } from './computer.mjs';
import { movedIn } from './kept.mjs';

/** Where the button at the end of a sign-in asks for the window of the app. */
const RETURN = '/return';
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

  get #answers() {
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
      answer: (visit, page) => this.#visits.get(visit)(page),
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

  /** Answers a question of the page. */
  async answer(route) {
    const request = route.request();
    const [what, ...given] = request.postDataJSON();
    const give = (said) =>
      this.outside.line().give(request, () => route.fulfill({ json: said }));
    if (what === 'next') {
      const value = await this.#nextVisit(request, ...given);
      await give({ value });
      return;
    }
    let said;
    try {
      said = { value: this.#answers[what](...given) };
    } catch ({ message }) {
      said = { problem: message };
    }
    await give(said);
  }

  /** Waits for a browser, which doesn't keep time from passing. Gives a visit without a path if none can come. */
  async #nextVisit(request, paths) {
    if (!this.#isOpen) return { id: 0, path: '' };
    const resume = this.outside.traffic.hold(request);
    const visit = await new Promise((come) =>
      this.#waiting.add({ request, paths, come })
    );
    resume();
    return visit;
  }

  async visit(request) {
    const { pathname: path, search } = new URL(request.url);
    const isMeant = (top) =>
      path === top || (top.endsWith('/') && path.startsWith(top));
    const question = [...this.#waiting].find(
      ({ request, paths }) => !request.failure() && paths.some(isMeant)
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
    const file = (await signIn.files()).get(path);
    if (!file) return new Response(undefined, { status: 404 });
    const headers = { 'content-type': TYPES[extname(path)] };
    return new Response(await readFile(file), { headers });
  }
}
