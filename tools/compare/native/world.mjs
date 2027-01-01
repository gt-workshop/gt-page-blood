// The world outside of a native window, made up: other machines, the computer with its keychain and the person's browser,
// and the app around the page. The window asks a small server for all of it. What the questions are like is said in
// packages/page/native/trial/world.blood and app.blood.
import { mkdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { text } from 'node:stream/consumers';
import { openAccounts } from '../app/accounts.mjs';
import { google as names } from '../app/build.mjs';
import { Ours } from '../app/ours.mjs';
import { Outside } from '../outside.mjs';
import { START } from '../time.mjs';

/** The number of a question, and the address that it is for if it isn't for the computer. */
const QUESTION = /^\/(\d+)(?:\/(.+))?$/;
/** The question that has waited as long as it can, and the answer to it. */
const LATE = /^\/late\/(\d+)$/;
const TOO_LATE = { status: 598 };
/** What Google knows the app by, as in the original's build. */
const NAMES = {
  client: names.VITE_GOOGLE_CLIENT_ID,
  desktop: names.VITE_GOOGLE_DESKTOP_CLIENT_ID,
  project: names.VITE_GOOGLE_APP_ID,
  key: names.VITE_GOOGLE_API_KEY,
};

export class World {
  /** The numbers of the questions that take longer. */
  #waiting = new Set();
  /** What ends a question too early, by its number. */
  #ends = new Map();
  /** The clock of the window, which goes on with what the person does. */
  time = { now: START };
  #server = createServer((request, response) => {
    void this.#hear(request, response);
  });

  /** Ends the wait for the computer's list of apps. */
  #added;
  /** The folder for the files that the person brings, and the paths of the last ones. */
  #folder;
  #files = [];
  /** What the app is like, and what comes of something that it does. */
  #app;

  /** `folder` is a place for files of the person. */
  constructor(scene, folder) {
    const { google, app = {} } = scene;
    this.#folder = folder;
    this.#app = {
      google: () => (google === false ? undefined : NAMES),
      update: () => app.updates,
      shortcut: () => app.shortcut,
      addShortcut: async ({ pause }) => {
        const resume = pause();
        const isThere = await new Promise((done) => (this.#added = done));
        resume();
        return isThere;
      },
      files: () => this.#files,
    };
    const { accounts, sites, surround } = openAccounts(scene);
    this.accounts = accounts;
    this.outside = new Outside({ sites });
    this.computer = surround(
      (given) =>
        new Ours({ time: this.time, outside: this.outside, log: [], ...given })
    );
    for (const address of scene.holds ?? []) this.outside.hold(address);
  }

  /** The files that the person picks in every panel from now on. */
  bring(files) {
    const folder = join(this.#folder, 'brought');
    mkdirSync(folder, { recursive: true });
    this.#files = files.map(({ name, text: content = '', bytes }) => {
      const path = join(folder, name);
      writeFileSync(path, bytes ? Buffer.from(bytes) : content);
      return path;
    });
  }

  /** Says whether the app is in the computer's list of apps now. */
  add(isThere) {
    this.#added(isThere);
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
    const [, late] = LATE.exec(request.url) ?? [];
    if (late) {
      this.#waiting.delete(late);
      this.#ends.get(late)?.(TOO_LATE);
    }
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
      const question = JSON.parse(body);
      const own = this.#app[question[0]];
      const said = own
        ? { value: await own(asker) }
        : await this.computer.reply(question, asker);
      response.end(JSON.stringify(said));
      return;
    }
    const { method, headers } = request;
    const url = new URL(address);
    const question = { method, url, headers, body: body || undefined, pause };
    const answer =
      !this.outside.isOffline &&
      (await Promise.race([
        this.outside.ask(question),
        new Promise((end) => this.#ends.set(number, end)),
      ]));
    this.#ends.delete(number);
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
