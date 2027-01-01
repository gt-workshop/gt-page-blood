// The world outside of this machine, made up. A scene says what its websites and servers answer. Nothing leaves the
// machine: an address that no scene knows is refused, and the capture says so.
import { COMPANION, isForHost } from './app/computer.mjs';
import { get } from './get.mjs';

/** Pages may ask, and read all that the answer says. The app on a computer always may. */
const ANYONE = {
  'access-control-allow-origin': '*',
  'access-control-expose-headers': '*',
};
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

/** Scripts that were changed on their way, by what has changed them and their address. */
const configured = new Map();
function isMeant(pattern, address) {
  if (pattern instanceof RegExp) return pattern.test(address);
  return pattern.endsWith('*')
    ? address.startsWith(pattern.slice(0, -1))
    : pattern === address;
}

/** A value from JSON, or nothing. */
function parsed(text) {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** Puts the keys of objects in order, which no server minds, and opens texts that are JSON themselves. */
function tidy(_, value) {
  const isJson = typeof value === 'string' && /^[[{]/.test(value);
  const opened = (isJson && parsed(value)) || value;
  return opened?.constructor === Object
    ? Object.fromEntries(
        Object.entries(opened).sort(([a], [b]) => (a < b ? -1 : 1))
      )
    : opened;
}

/** A question as captures list it: in one line, and below it a long body in lines of its own. */
function inWords({ method, url, headers, body }) {
  const value = parsed(body);
  const text = value && JSON.stringify(value, tidy);
  const isLong = text?.length > 200;
  const line = [
    method,
    url,
    headers.authorization && `authorization: ${headers.authorization}`,
    headers.cookie && `cookie: ${headers.cookie}`,
    !headers.accept || headers.accept.startsWith('*')
      ? ''
      : `accept: ${headers.accept}`,
    !isLong && (text ?? body),
  ]
    .filter(Boolean)
    .join(' · ');
  return isLong
    ? [line, ...JSON.stringify(value, tidy, 2).split('\n')]
    : [line];
}

/**
 * `sites` maps an address to its answer: a text, `{ status, type, text, headers, private, down }`, or a function of the
 * request that gives one of them. An address that ends with * is the start of many. `private` sites don't let other
 * pages read them, and those that are `down` don't answer at all. After `hold(address)`, it answers only after
 * `release(address)`. `change(address, answer)` gives another answer from then on, and without one the first again. A
 * function that gives nothing leaves the answer to the one before it. In all of these an address may be a regular
 * expression.
 */
export class Outside {
  /** What was asked for, in order, for the next capture: a list of lines for each request. */
  asked = [];
  /** What is out there, with the answers that a scene changed and those that it holds back. */
  #world;
  /** Ends when the page has taken in all answers so far. */
  #taken = Promise.resolve();
  /** Lets this class answer for the program too. Otherwise that comes from its server without a detour. */
  #watch;
  /** Without a connection, the program doesn't come from here either. */
  isOffline = false;
  /** The page as its server sends it, in scenes in which it matters what comes later: scripts that it doesn't name. */
  first;
  /** Whether none of those arrives. */
  isCutOff = false;
  /** A pattern for the addresses of scripts that don't arrive, if only those are missing. */
  lacks;

  /**
   * `configure` may change a script of the page on its way, and gives nothing for those that stay as they are. A page
   * `beside` another one is in the same world.
   */
  constructor({ page, sites = {}, origin, traffic, configure, beside }) {
    this.configure = configure;
    this.page = page;
    this.#world = beside
      ? beside.#world
      : { sites: { ...sites }, holds: [], changes: [] };
    this.origin = origin;
    this.traffic = traffic;
  }

  get sites() {
    return this.#world.sites;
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
    let watching;
    this.#watch = () =>
      (watching ??= context.route(
        (url) => isOurs(url) && /\.m?js$/.test(url.pathname),
        (route) => this.#program(route)
      ));
    const isWatched = this.configure || this.first || this.lacks;
    if (this.#held('scripts') || isWatched) await this.#watch();
  }

  /** Lets the scripts arrive again that were missing. */
  complete() {
    this.isCutOff = false;
    this.lacks = undefined;
  }

  #isLater(path) {
    return this.first !== undefined && !this.first.includes(path);
  }

  #isMissing(path) {
    return this.isCutOff ? this.#isLater(path) : this.lacks?.test(path);
  }

  /** The program itself. It can be kept back, and the page that comes from the server works without it for a moment. */
  async #program(route) {
    const request = route.request();
    const isScript = request.resourceType() === 'script';
    const path = new URL(request.url()).pathname;
    if (this.isOffline || (isScript && this.#isMissing(path))) {
      await route.abort('internetdisconnected').catch(() => {});
      return;
    }
    const held =
      this.#held('scripts') ??
      (this.#isLater(path) ? this.#held('later scripts') : undefined);
    if (held && isScript) {
      const released = this.traffic.hold(request);
      await held.promise;
      released();
      void this.traffic.forget(request);
    }
    const url = request.url();
    const name = `${this.configure?.name} ${url}`;
    if (this.configure && !configured.has(name))
      configured.set(
        name,
        get(url)
          .then((response) => response.text())
          .then(this.configure)
      );
    const body = this.configure && (await configured.get(name));
    await (
      body
        ? route.fulfill({ contentType: 'text/javascript', body })
        : route.continue()
    ).catch(() => {});
  }

  /**
   * A place in the line of answers, which the page gets one after the other. Before each of them it shows what it has
   * done so far, as it would while a real answer is on its way. Otherwise it would depend on the speed of this machine
   * what happens between two answers, and whether a button that waits for one of them loses the focus.
   */
  line() {
    const before = this.#taken;
    const { promise, resolve: leave } = Promise.withResolvers();
    this.#taken = before.then(() => promise);
    const give = async (request, answer) => {
      await before;
      // A page that is about to be left shows nothing more. Others may be gone.
      if (!request.isNavigationRequest())
        await this.page.evaluate(() => window.__still.calm()).catch(() => {});
      const end = this.traffic.end(request);
      await answer().then(
        () => end,
        () => {}
      );
      leave();
    };
    return { give, leave };
  }

  #held(address) {
    return this.#world.holds.find(({ pattern }) => isMeant(pattern, address));
  }

  /**
   * Keeps the answers of an address back until `release` is called. `scripts` are those of the page itself, and `later
   * scripts` only those that it doesn't name.
   */
  hold(pattern) {
    this.#world.holds.push({ pattern, ...Promise.withResolvers() });
    return pattern === 'scripts' ? this.#watch?.() : undefined;
  }

  /** With `again`, only those that wait already are answered, and the next ones have to wait again. */
  release(pattern, { again } = {}) {
    const isIt = (held) => String(held.pattern) === String(pattern);
    const world = this.#world;
    for (const held of world.holds.filter(isIt)) held.resolve();
    world.holds = world.holds.filter((held) => !isIt(held));
    if (again) this.hold(pattern);
  }

  change(pattern, answer) {
    const world = this.#world;
    world.changes = world.changes.filter(
      (change) => String(change.pattern) !== String(pattern)
    );
    if (answer) world.changes.push({ pattern, answer });
  }

  async #find(address, request) {
    const answers = [
      this.#world.changes.find(({ pattern }) => isMeant(pattern, address))
        ?.answer,
      this.sites[address] ??
        Object.entries(this.sites).find(([key]) => isMeant(key, address))?.[1],
    ];
    for (const answer of answers) {
      const value =
        typeof answer === 'function' ? await answer(request) : answer;
      if (value !== undefined)
        return typeof value === 'string' ? { text: value } : value;
    }
    return undefined;
  }

  /**
   * What is out there, for the app around the page. `pause` is called when the answer is held back, and gives what to
   * call once it isn't any more. Gives nothing for an address that nobody knows.
   */
  async ask({ pause, ...question }) {
    const address = question.url.href;
    const lines = inWords(question);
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
    // Its place is certain now. Reading the headers takes longer for some than for others. What a browser asks the app
    // itself isn't listed, like what a page asks its own server.
    const lines = [];
    if (url.origin !== COMPANION) this.asked.push(lines);
    let place = this.line();
    const headers = await request.allHeaders();
    const body = request.postData();
    const method = request.method();
    const asked = isReader ? '/markdown' : url.href;
    lines.push(...inWords({ method, url: asked, headers, body }));
    const held = this.#held(address);
    if (held) {
      place.leave();
      const released = this.traffic.hold(request);
      await held.promise;
      released();
      place = this.line();
    }
    const answer = await this.#find(address, { method, url, headers, body });
    if (!answer) lines.push(`refused ${address}`);
    await place.give(request, () => {
      if (!answer || answer.down)
        return route.abort(isReader ? 'failed' : 'connectionrefused');
      if (isReader) return route.fulfill(readFor(answer));
      return route.fulfill({
        status: answer.status ?? 200,
        contentType: answer.type ?? 'text/plain; charset=utf-8',
        headers: { ...(answer.private ? NOBODY : ANYONE), ...answer.headers },
        body: answer.text ?? '',
      });
    });
  }
}
