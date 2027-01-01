// The `Worker` of a browser, made of Node's own threads, so that what the compiler writes runs as it is.
import { Worker as Thread } from 'node:worker_threads';

/** What a worker finds around it in a browser. Messages wait until its code listens. */
const around = `data:text/javascript,${encodeURIComponent(`
import { parentPort } from 'node:worker_threads';
let listener;
globalThis.self = globalThis;
globalThis.postMessage = (message) => parentPort.postMessage(message);
Object.defineProperty(globalThis, 'onmessage', {
  get: () => listener,
  set(next) {
    if (!listener) parentPort.on('message', (data) => listener({ data }));
    listener = next;
  },
});
`)}`;

const running = new Set();
globalThis.Worker = class {
  #thread;
  constructor(url, { type }) {
    if (type !== 'module') throw new TypeError('not a module');
    this.#thread = new Thread(new URL(url), {
      execArgv: ['--import', around],
    });
    running.add(this);
    this.#thread.on('message', (data) => this.onmessage?.({ data }));
    this.#thread.on('error', (error) =>
      this.onerror?.(
        // A file that isn't there has no message in a browser.
        error.code === 'ERR_MODULE_NOT_FOUND'
          ? {}
          : { message: `Uncaught ${error}` }
      )
    );
  }
  postMessage(message) {
    this.#thread.postMessage(message);
  }
  terminate() {
    running.delete(this);
    return this.#thread.terminate();
  }
};
/** How many workers nobody ended yet. */
export const alive = () => running.size;
/** Ends those, so that the tests can. */
export const endAll = () =>
  Promise.all([...running].map((worker) => worker.terminate()));
