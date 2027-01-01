// Lets time pass in a page whose clock stands still, and waits until the page is calm.
//
// A page is calm when nothing is on its way: no requests, no work in the database or in a worker, no messages,
// and two turns and a drawn frame in which nothing changed. Only then the next timer, frame or animation may run.
// So work that takes real time takes none in the page, and everything happens in the same order each time.
const PATIENCE = 45_000;

/** The moment at which every scene begins: a Thursday morning in New York. */
export const START = Date.parse('2026-01-15T14:30:00Z');

const isScript = /\b(?:java|ecma)script\b/i;
const withoutHash = (url) => url.split('#', 1)[0];

/**
 * What a page is waiting for: its requests, and scripts that arrived but that the browser hasn't read yet. The browser
 * tells of them on the channel on which it answers questions, so nothing that began before an answer can be missed.
 * Only Playwright sees what workers ask for.
 */
export class Traffic {
  /** By the number of a request, or by the request itself as long as only Playwright has told of it. */
  #open = new Map();
  /** How many more requests to an address the page has told of than Playwright. */
  #ahead = new Map();
  /** The scripts that the browser has read in this page. */
  #read = new Set();
  #waiting = [];
  /** What to call at the end of a request, and those that have ended. */
  #ends = new Map();
  #over = new WeakSet();
  /** When the last request ended that only Playwright sees. What it brought still has to be read and run. */
  ended = 0;

  constructor(page, devtools) {
    this.#follow(devtools);
    page.on('request', (request) => {
      const url = withoutHash(request.url());
      const isNew = this.#count(url, -1) < 0;
      if (isNew && request.resourceType() !== 'eventsource')
        this.#open.set(request, { url });
    });
    const end = (request) => {
      this.#over.add(request);
      this.#ends.get(request)?.();
      if (!this.#open.has(request)) return;
      this.ended = performance.now();
      this.#close(request);
    };
    page.on('requestfinished', end);
    page.on('requestfailed', end);
    this.start = async () => {
      const { targetInfo } = await devtools.send('Target.getTargetInfo');
      this.page = targetInfo.targetId;
      await devtools.send('Network.enable');
      await devtools.send('Debugger.enable');
      await devtools.send('Debugger.setSkipAllPauses', { skip: true });
    };
  }

  #count(url, by) {
    const ahead = (this.#ahead.get(url) ?? 0) + by;
    this.#ahead.set(url, ahead);
    return ahead;
  }

  #follow(devtools) {
    devtools.on('Network.requestWillBeSent', (event) => {
      const { requestId, loaderId, frameId, type, request } = event;
      // The script of a worker. The worker gets it, and not the page.
      if (!loaderId) return;
      const url = withoutHash(request.url);
      // Playwright may have told of the same request first.
      const known =
        this.#count(url, 1) <= 0 &&
        [...this.#open].find(
          ([key, one]) => typeof key !== 'string' && one.url === url
        );
      if (known) this.#open.delete(known[0]);
      // The development server talks to a page about new builds all the time.
      if (type === 'EventSource') return;
      // A new page doesn't get the answers that the one before it was waiting for.
      if (requestId === loaderId && frameId === this.page) {
        this.#open.clear();
        this.#read.clear();
      }
      // A script that is loaded ahead is only read when something needs it.
      const isNeeded = type === 'Script' && !request.isLinkPreload;
      const asked = known ? known[1] : { url };
      this.#open.set(requestId, Object.assign(asked, { isNeeded }));
    });
    devtools.on('Network.responseReceived', ({ requestId, response }) => {
      const asked = this.#open.get(requestId);
      if (asked && !(response.status < 300 && isScript.test(response.mimeType)))
        asked.isNeeded = false;
    });
    devtools.on('Network.loadingFinished', ({ requestId }) => {
      const asked = this.#open.get(requestId);
      if (asked?.isNeeded && !this.#read.has(asked.url)) asked.isHere = true;
      else this.#close(requestId);
    });
    devtools.on('Network.loadingFailed', ({ requestId }) =>
      this.#close(requestId)
    );
    const read = ({ url }) => {
      this.#read.add(url);
      for (const [id, asked] of this.#open)
        if (asked.isHere && asked.url === url) this.#close(id);
    };
    devtools.on('Debugger.scriptParsed', read);
    devtools.on('Debugger.scriptFailedToParse', read);
  }

  #close(id) {
    if (this.#open.delete(id)) this.#tell();
  }

  /** Ends when the page has the answer to a request, or doesn't want it any more. */
  async end(request) {
    if (this.#over.has(request)) return;
    let timer;
    await new Promise((resolve) => {
      this.#ends.set(request, resolve);
      // Nobody tells of a request whose page went away.
      timer = setTimeout(resolve, 1000);
    });
    clearTimeout(timer);
    this.#ends.delete(request);
  }

  /** Waits for its end too, and then for nothing more. A worker may be gone that wanted it, and nobody tells of that. */
  async forget(request) {
    await this.end(request);
    this.#close(request);
  }

  /** An answer that a scene holds back doesn't keep the page from being calm. Gives a way to end that. */
  hold(request) {
    const url = withoutHash(request.url());
    const asked =
      this.#open.get(request) ??
      [...this.#open.values()].find((one) => one.url === url && !one.isHeld);
    if (!asked) return () => {};
    asked.isHeld = true;
    this.#tell();
    return () => {
      asked.isHeld = false;
    };
  }

  /** The addresses that the page is waiting for. */
  get #awaited() {
    return [...this.#open.values()].filter(({ isHeld }) => !isHeld);
  }

  get busy() {
    return this.#awaited.length > 0;
  }

  #tell() {
    if (this.busy) return;
    for (const resolve of this.#waiting.splice(0)) resolve();
  }

  async quiet() {
    if (!this.busy) return;
    let timer;
    const late = new Promise((_, reject) => {
      timer = setTimeout(() => {
        const urls = this.#awaited.map(({ url }) => url);
        reject(new Error(`No answer from ${urls.join(', ')}`));
      }, PATIENCE);
    });
    const done = new Promise((resolve) => this.#waiting.push(resolve));
    await Promise.race([done, late]).finally(() => clearTimeout(timer));
  }
}

/** A page that was reloaded in the middle of a question can't answer it, so ask the new one. */
async function ask(frame, question, value) {
  for (const started = performance.now(); ; ) {
    try {
      return await frame.evaluate(question, value);
    } catch (error) {
      const gone = /context was destroyed|navigat|__still/i.test(error.message);
      if (frame.isDetached()) return undefined;
      if (!gone || performance.now() - started > PATIENCE) throw error;
      await frame.waitForLoadState('commit').catch(() => {});
    }
  }
}

export class Time {
  /** What time it is in the page. */
  now = START;
  /** What the app does outside of its page, in scenes that play the app. Its clock is the one of the page. */
  host;
  /** Ends with the step of time that the page is taking. */
  step;

  constructor(page, traffic) {
    this.page = page;
    this.traffic = traffic;
  }

  #everywhere(question, value) {
    return Promise.all(
      this.page.frames().map((frame) => ask(frame, question, value))
    );
  }

  /** Waits until the page is calm. */
  async calm() {
    const { page, traffic } = this;
    const started = performance.now();
    let before;
    for (let looks = 0; ; looks++) {
      // Few looks in all that time mean that the machine is too busy, and many that the page is.
      if (performance.now() - started > PATIENCE)
        throw new Error(`The page never comes to rest (${looks} looks)`);
      await traffic.quiet();
      await this.host?.calm();
      if (traffic.busy) continue;
      const happened = String(
        await this.#everywhere(
          (again) => window.__still.calm(again),
          before !== undefined
        )
      );
      await this.host?.calm();
      if (traffic.busy) continue;
      // What a worker got runs a moment later, and nothing tells when.
      const since = performance.now() - traffic.ended;
      if (since < 25) {
        await new Promise((resolve) => setTimeout(resolve, 25 - since));
        continue;
      }
      if (happened === before) return;
      before = happened;
      const workers = page.workers();
      if (!workers.length) return;
      // A worker answers this after the messages that it got before.
      await Promise.all(
        workers.map((worker) => worker.evaluate(() => 0).catch(() => {}))
      );
    }
  }

  /** Lets time pass, with everything that is due in that time. */
  async pass(ms) {
    await this.calm();
    const [now] = await this.#everywhere(() => window.__still.time());
    const end = now + ms;
    for (;;) {
      const until = Math.min(end, this.host?.next ?? end);
      this.step = this.#everywhere(
        (until) => [window.__still.pass(until), window.__still.time()],
        until
      ).then((steps) => {
        this.now = steps[0]?.[1] ?? until;
        return steps.some((step) => step?.[0]);
      });
      const isMore = await this.step;
      await this.calm();
      if (isMore) continue;
      // The page has nothing more to do until then, so the app around it has its turn.
      if (this.host?.run(until)) await this.calm();
      else if (until === end) return;
    }
  }

  /** The computer sleeps: the clock goes on, and everything that was due in that time only happens afterwards. */
  async sleep(ms) {
    await this.calm();
    await this.#everywhere((by) => window.__still.skip(by), ms);
    this.now += ms;
  }
}
