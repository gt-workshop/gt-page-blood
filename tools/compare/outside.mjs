// The world outside of this machine, made up. A scene says what its websites and servers answer. Nothing leaves the
// machine: an address that no scene knows is refused, and the capture says so.
const ANYONE = { 'access-control-allow-origin': '*' };

/**
 * `sites` maps an address to its answer: a text, `{ status, type, text, headers, private }`, or a function of the
 * request that gives one of them. `private` sites don't let other pages read them. `hold()` keeps an answer back.
 */
export class Outside {
  /** What was asked for, in order, for the next capture. */
  asked = [];
  #holds = new Map();

  constructor({ sites = {}, origin, traffic }) {
    this.sites = { ...sites };
    this.origin = origin;
    this.traffic = traffic;
  }

  async open(context) {
    const isOurs = (url) => url.origin === this.origin;
    // The editor asks its own server to read a website that doesn't let pages do it. That server isn't in the browser.
    await context.route(
      (url) => !isOurs(url) || url.pathname === '/markdown',
      (route) => this.#answer(route)
    );
  }

  /** Keeps the answers of an address back until `release` is called. */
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
      } else if (isReader)
        await route.fulfill(
          (answer.status ?? 200) === 200
            ? { contentType: 'text/plain; charset=utf-8', body: answer.text }
            : { status: 502, body: '' }
        );
      else
        await route.fulfill({
          status: answer.status ?? 200,
          contentType: answer.type ?? 'text/plain; charset=utf-8',
          headers: { ...(answer.private ? {} : ANYONE), ...answer.headers },
          body: answer.text ?? '',
        });
    } catch {
      // The page gave up or went away before the answer.
    }
  }
}
