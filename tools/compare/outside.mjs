// The world outside of this machine, made up. A scene says what its websites and servers answer. Nothing leaves the
// machine: an address that no scene knows is refused, and the capture says so.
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

/**
 * `sites` maps an address to its answer: a text, `{ status, type, text, headers, private, down, waits }`, or a
 * function of the request that gives one of them. `private` sites don't let other pages read them, and those that are
 * `down` don't answer at all. One that `waits`, and any after `hold(address)`, answers only after `release(address)`.
 */
export class Outside {
  /** What was asked for, in order, for the next capture. */
  asked = [];
  #holds = new Map();

  constructor({ page, sites = {}, origin, traffic }) {
    this.page = page;
    this.sites = { ...sites };
    this.origin = origin;
    this.traffic = traffic;
    for (const [address, { waits }] of Object.entries(sites))
      if (waits) this.hold(address);
  }

  async open(context) {
    const isOurs = (url) => url.origin === this.origin;
    // The editor asks its own server to read a website that doesn't let pages do it. That server isn't in the browser.
    await context.route(
      (url) => !isOurs(url) || url.pathname === '/markdown',
      (route) => this.#answer(route)
    );
    if (this.#holds.has('scripts'))
      await context.route(
        (url) => isOurs(url) && /\.m?js$/.test(url.pathname),
        (route) => this.#wait(route)
      );
  }

  /** Keeps back the program itself, which the page that comes from the server works without for a moment. */
  async #wait(route) {
    const held = this.#holds.get('scripts');
    if (held && route.request().resourceType() === 'script') {
      const released = this.traffic.hold(route.request());
      await held.promise;
      released();
    }
    await route.continue().catch(() => {});
  }

  /** Keeps the answers of an address back until `release` is called. `scripts` are those of the page itself. */
  hold(address) {
    this.#holds.set(address, Promise.withResolvers());
  }

  release(address) {
    this.#holds.get(address)?.resolve();
    this.#holds.delete(address);
  }

  async #find(address, request) {
    const answer = this.sites[address];
    const value = typeof answer === 'function' ? await answer(request) : answer;
    return typeof value === 'string' ? { text: value } : value;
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
    const headers = await request.allHeaders();
    const body = request.postData();
    this.asked.push(
      [
        request.method(),
        isReader ? '/markdown' : url.href,
        headers.authorization && `authorization: ${headers.authorization}`,
        headers.cookie && `cookie: ${headers.cookie}`,
        headers.accept?.startsWith('*') ? '' : `accept: ${headers.accept}`,
        body,
      ]
        .filter(Boolean)
        .join(' · ')
    );
    const held = this.#holds.get(address);
    if (held) {
      const released = this.traffic.hold(request);
      await held.promise;
      released();
    }
    const answer = await this.#find(address, {
      method: request.method(),
      url,
      headers,
      body,
    });
    try {
      if (!answer || answer.down) {
        if (!answer) this.asked.push(`refused ${address}`);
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
