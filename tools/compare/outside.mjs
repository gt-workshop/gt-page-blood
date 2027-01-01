// The world outside of this machine, made up. A scene says what its websites and servers answer. Nothing leaves the
// machine: an address that no scene knows is refused, and the capture says so.
import { isForHost } from './app/host.mjs';

const ANYONE = { 'access-control-allow-origin': '*' };
/** Without this header Playwright would allow everyone. */
const NOBODY = { 'access-control-allow-origin': 'https://elsewhere.invalid' };

/** Whether a page asks for something itself. A window that it opens may not even have a frame yet. */
export function isFrom(page, request) {
  try {
    return request.frame().page() === page;
  } catch {
    return false;
  }
}

/** What the editor's own server makes of a file that other pages may not read: library/markdownDownload.server.ts. */
function readFor({ status = 200, type = 'text/plain', text = '' }) {
  if (Buffer.byteLength(text) > 2 * 1024 * 1024) return { status: 413 };
  const isMarkdown =
    status === 200 &&
    /\/(?:x-)?(?:markdown|mdx|plain|octet-stream)\b/i.test(type) &&
    /\S/.test(text) &&
    !/^\s*<(?:!doctype\s+html|html|head|body)\b/i.test(text);
  return isMarkdown
    ? { contentType: 'text/plain; charset=utf-8', body: text }
    : { status: 502 };
}

/** Scripts that were changed on their way, by their address. They are the same in every scene. */
const configured = new Map();
function isMeant(pattern, address) {
  if (pattern instanceof RegExp) return pattern.test(address);
  return pattern.endsWith('*')
    ? address.startsWith(pattern.slice(0, -1))
    : pattern === address;
}

/** A question in one line, as captures list them. */
const inWords = ({ method, url, headers, body }) =>
  [
    method,
    url,
    headers.authorization && `authorization: ${headers.authorization}`,
    headers.cookie && `cookie: ${headers.cookie}`,
    !headers.accept || headers.accept.startsWith('*')
      ? ''
      : `accept: ${headers.accept}`,
    body,
  ]
    .filter(Boolean)
    .join(' · ');

/**
 * `sites` maps an address to its answer: a text, `{ status, type, text, headers, private, down, waits }`, or a
 * function of the request that gives one of them. An address that ends with * is the start of many. `private` sites
 * don't let other pages read them, and those that are `down` don't answer at all. One that `waits`, and any after
 * `hold(address)`, answers only after `release(address)`. `change(address, answer)` gives another answer from then on,
 * and without one the first again. In all of these an address may be a regular expression.
 */
export class Outside {
  /** What was asked for, in order, for the next capture: a list of lines for each request. */
  asked = [];
  #holds = [];
  #changes = [];

  /** `configure` may change a script of the page on its way, and gives nothing for those that stay as they are. */
  constructor({ page, sites = {}, origin, traffic, configure }) {
    this.configure = configure;
    this.page = page;
    this.sites = { ...sites };
    this.origin = origin;
    this.traffic = traffic;
    for (const [address, { waits }] of Object.entries(sites))
      if (waits) this.hold(address);
  }

  /** `host` is what the app does outside of its page, in scenes that play the app. */
  async open(context, host) {
    const isOurs = (url) => url.origin === this.origin;
    // The editor asks its own server to read a website that doesn't let pages do it. That server isn't in the browser.
    await context.route(
      (url) => !isOurs(url) || url.pathname === '/markdown',
      (route) => this.#answer(route)
    );
    if (host)
      await context.route(
        (url) => isOurs(url) && isForHost(url),
        (route) => host.answer(route)
      );
    if (this.#held('scripts') || this.configure)
      await context.route(
        (url) => isOurs(url) && /\.m?js$/.test(url.pathname),
        (route) => this.#program(route)
      );
  }

  /** The program itself. It can be kept back, and the page that comes from the server works without it for a moment. */
  async #program(route) {
    const request = route.request();
    const held = this.#held('scripts');
    if (held && request.resourceType() === 'script') {
      const released = this.traffic.hold(request);
      await held.promise;
      released();
    }
    const url = request.url();
    if (this.configure && !configured.has(url))
      configured.set(
        url,
        fetch(url)
          .then((response) => response.text())
          .then(this.configure)
      );
    const body = this.configure && (await configured.get(url));
    await (
      body
        ? route.fulfill({ contentType: 'text/javascript', body })
        : route.continue()
    ).catch(() => {});
  }

  #held(address) {
    return this.#holds.find(({ pattern }) => isMeant(pattern, address));
  }

  /** Keeps the answers of an address back until `release` is called. `scripts` are those of the page itself. */
  hold(pattern) {
    this.#holds.push({ pattern, ...Promise.withResolvers() });
  }

  release(pattern) {
    const isIt = (held) => String(held.pattern) === String(pattern);
    for (const held of this.#holds.filter(isIt)) held.resolve();
    this.#holds = this.#holds.filter((held) => !isIt(held));
  }

  change(pattern, answer) {
    this.#changes = this.#changes.filter(
      (change) => String(change.pattern) !== String(pattern)
    );
    if (answer) this.#changes.push({ pattern, answer });
  }

  async #find(address, request) {
    const answer =
      this.#changes.find(({ pattern }) => isMeant(pattern, address))?.answer ??
      this.sites[address] ??
      Object.entries(this.sites).find(([key]) => isMeant(key, address))?.[1];
    const value = typeof answer === 'function' ? await answer(request) : answer;
    return typeof value === 'string' ? { text: value } : value;
  }

  /**
   * What is out there, for the app around the page. `pause` is called when the answer is held back, and gives what to
   * call once it isn't any more. Gives nothing for an address that nobody knows.
   */
  async ask({ pause, ...question }) {
    const address = question.url.href;
    const lines = [inWords(question)];
    this.asked.push(lines);
    const held = this.#held(address);
    if (held) {
      const resume = pause();
      await held.promise;
      resume();
    }
    const answer = await this.#find(address, question);
    if (!answer) lines.push(`refused ${address}`);
    return answer;
  }

  async #answer(route) {
    const request = route.request();
    if (!isFrom(this.page, request)) {
      await route.abort().catch(() => {});
      return;
    }
    const url = new URL(request.url());
    const isReader = url.origin === this.origin;
    const address = isReader
      ? JSON.parse(request.postData() ?? '{}').url
      : url.href;
    // Its place is certain now. Reading the headers takes longer for some than for others.
    const lines = [];
    this.asked.push(lines);
    const headers = await request.allHeaders();
    const body = request.postData();
    const method = request.method();
    lines.push(
      inWords({ method, url: isReader ? '/markdown' : url.href, headers, body })
    );
    const held = this.#held(address);
    if (held) {
      const released = this.traffic.hold(request);
      await held.promise;
      released();
    }
    const answer = await this.#find(address, { method, url, headers, body });
    try {
      if (!answer || answer.down) {
        if (!answer) lines.push(`refused ${address}`);
        await route.abort(isReader ? 'failed' : 'connectionrefused');
      } else if (isReader) await route.fulfill(readFor(answer));
      else
        await route.fulfill({
          status: answer.status ?? 200,
          contentType: answer.type ?? 'text/plain; charset=utf-8',
          headers: { ...(answer.private ? NOBODY : ANYONE), ...answer.headers },
          body: answer.text ?? '',
        });
    } catch {
      // The page gave up or went away before the answer.
    }
  }
}
