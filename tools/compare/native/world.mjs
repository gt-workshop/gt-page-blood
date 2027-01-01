// The world outside of a native window, made up: other machines, and the computer with its keychain and the person's
// browser. The window asks a small server for all of it. What the questions are like is said in
// packages/page/native/trial/world.blood.
import { createServer } from 'node:http';
import { text } from 'node:stream/consumers';
import { openAccounts } from '../app/accounts.mjs';
import { Ours } from '../app/ours.mjs';
import { Outside } from '../outside.mjs';
import { START } from '../time.mjs';

/** The number of a question, and the address that it is for if it isn't for the computer. */
const QUESTION = /^\/(\d+)(?:\/(.+))?$/;

export class World {
  /** The numbers of the questions that take longer. */
  #waiting = new Set();
  /** The clock of the window, which goes on with what the person does. */
  time = { now: START };
  #server = createServer((request, response) => {
    void this.#hear(request, response);
  });

  constructor(scene) {
    const { accounts, sites, surround } = openAccounts(scene);
    this.accounts = accounts;
    this.outside = new Outside({ sites });
    this.computer = surround(
      (given) =>
        new Ours({ time: this.time, outside: this.outside, log: [], ...given })
    );
    for (const address of scene.holds ?? []) this.outside.hold(address);
  }

  async open() {
    // A connection never ends because of the real time, which is another one than the window's.
    this.#server.keepAliveTimeout = 0;
    await new Promise((resolve) =>
      this.#server.listen(0, '127.0.0.1', resolve)
    );
    this.url = `http://127.0.0.1:${this.#server.address().port}`;
    return this;
  }

  close() {
    this.#server.close();
    this.#server.closeAllConnections();
  }

  async #hear(request, response) {
    const body = await text(request);
    const [, number, address] = QUESTION.exec(request.url) ?? [];
    if (!number) {
      response.end(JSON.stringify([...this.#waiting].map(Number)));
      return;
    }
    // A question that nobody waits for any more doesn't take longer.
    response.on('close', () => this.#waiting.delete(number));
    const pause = () => {
      this.#waiting.add(number);
      return () => this.#waiting.delete(number);
    };
    if (!address) {
      const asker = { isGone: () => response.destroyed, pause };
      const said = await this.computer.reply(JSON.parse(body), asker);
      response.end(JSON.stringify(said));
      return;
    }
    const { method, headers } = request;
    const url = new URL(address);
    const question = { method, url, headers, body: body || undefined, pause };
    const answer = await this.outside.ask(question);
    if (!answer || answer.down) {
      response.destroy();
      return;
    }
    const { status = 200, type = 'text/plain; charset=utf-8' } = answer;
    const more = { 'content-type': type, ...answer.headers };
    // An answer that points to another address doesn't lead out of this world.
    if (more.location)
      more.location = `/${number}/${new URL(more.location, url)}`;
    response.writeHead(status, more).end(answer.text);
  }
}
