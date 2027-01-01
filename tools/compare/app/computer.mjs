// The computer that the app runs on, made up, as far as both versions use it in the same way: the person's browser,
// and the port to which that comes back from a sign-in. `Host` in ./host.mjs adds what the original needs, and `Ours`
// in ./ours.mjs what the new version does.
import { noise } from '../noise.mjs';

/** The address to which browsers bring the result of a sign-in. */
export const COMPANION = 'http://127.0.0.1:9465';
const services = new RegExp(noise.services);
/** Whether the page asks the app around it. */
export const isForHost = (url) => services.test(url.pathname);

export class Computer {
  /** The addresses that the app opened in the browser. */
  opened = [];

  /**
   * A keychain that `isLocked` refuses everything. Without `hasBrowser` there's nothing to open addresses with, and
   * without `hasPort` another program has the port to which browsers come back.
   */
  constructor({
    time,
    outside,
    log,
    isLocked = false,
    hasBrowser = true,
    hasPort = true,
  }) {
    Object.assign(this, { time, outside, log, isLocked, hasBrowser, hasPort });
    outside.sites[`${COMPANION}/*`] = (question) => this.#show(question);
  }

  /** Opens an address in the browser. */
  open(address) {
    if (!this.hasBrowser) throw new Error('There is no browser');
    this.opened.push(address);
    this.log.push(`opens in the browser: ${address}`);
  }

  /** Shows the window of the app, as the button at the end of a sign-in does. */
  show() {
    this.log.push('the window of the app comes to the front');
  }

  /** What the app answers a browser that comes back from a sign-in. */
  #visit(address, { method = 'GET', headers = {}, body } = {}) {
    const { host } = new URL(COMPANION);
    const all = { ...headers, host };
    return this.visit(new Request(address, { method, headers: all, body }));
  }

  /** Brings a browser back from a sign-in, and notes what the person sees there. */
  async browse(address, more) {
    const response = await this.#visit(address, more);
    const text = await response.text();
    const title = text.match(/<title>(.*?)<\/title>/)?.[1];
    this.log.push(`the browser shows: ${title ?? text} (${response.status})`);
  }

  /** The same for a tab beside the app, as `visit` in a scene opens it. */
  async #show({ url, ...question }) {
    // Browsers add this on the way, and only pages of this address ask here.
    const site = { 'sec-fetch-site': 'same-origin' };
    const response = await this.#visit(url.href, {
      ...question,
      headers: { ...site, ...question.headers },
    });
    const { status, headers } = response;
    return {
      status,
      type: headers.get('content-type') ?? undefined,
      headers: Object.fromEntries(headers),
      text: Buffer.from(await response.arrayBuffer()),
    };
  }
}
