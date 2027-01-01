// Lets time pass in a page whose clock stands still, and waits until the page is calm.
//
// A page is calm when nothing is on its way: no requests, no work in the database or in a worker, no messages,
// and two turns and a drawn frame in which nothing changed. Only then the next timer, frame or animation may run.
// So work that takes real time takes none in the page, and everything happens in the same order each time.
const PATIENCE = 20_000;

/** The moment at which every scene begins: a Thursday morning in New York. */
export const START = Date.parse('2026-01-15T14:30:00Z');

/** The requests of a page that are on their way. */
export class Traffic {
  #open = new Map();
  #held = new Set();
  #waiting = [];
  /** When the last request ended. What it brought still has to be read and run. */
  ended = 0;

  /** Windows that the page opens aren't played, so what they ask for doesn't count. */
  constructor(page) {
    page.on('request', (request) => {
      // The development server talks to a page about new builds all the time.
      if (request.resourceType() === 'eventsource') return;
      // A new page doesn't get the answers that the one before it was waiting for.
      if (request.isNavigationRequest() && !request.frame().parentFrame())
        this.#open.clear();
      this.#open.set(request, performance.now());
    });
    const end = (request) => {
      this.#held.delete(request);
      if (!this.#open.delete(request)) return;
      this.ended = performance.now();
      this.#tell();
    };
    page.on('requestfinished', end);
    page.on('requestfailed', end);
  }

  /** An answer that a scene holds back doesn't keep the page from being calm. */
  hold(request) {
    this.#held.add(request);
    this.#tell();
    return () => this.#held.delete(request);
  }

  get busy() {
    return this.#open.size > this.#held.size;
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
        const urls = [...this.#open.keys()]
          .filter((request) => !this.#held.has(request))
          .map((request) => request.url());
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
    for (;;) {
      if (performance.now() - started > PATIENCE)
        throw new Error('The page never comes to rest');
      await traffic.quiet();
      const happened = String(
        await this.#everywhere(
          (again) => window.__still.calm(again),
          before !== undefined
        )
      );
      if (traffic.busy) continue;
      // Code that just came in runs a moment later, and nothing tells when.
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
    for (;;) {
      const more = await this.#everywhere(
        (until) => window.__still.pass(until),
        now + ms
      );
      await this.calm();
      if (!more.some(Boolean)) return;
    }
  }
}
