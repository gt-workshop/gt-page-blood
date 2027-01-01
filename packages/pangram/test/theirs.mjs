// The original as the tests run it: its main process as it is, and of its page what it makes of the answers.
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createPangram } from '../../../apps/desktop/src/pangram.ts';
import { callbackUri } from '../../../apps/desktop/src/pangramAuth.ts';
import { pangramProblems as problems } from '../../../apps/page/src/library/pangram.ts';
import { appOrigin } from '../../../apps/page/src/library/platform.ts';

const AWAY = { connected: false, enabled: false, pending: false };

/** The original's main process, and what it keeps on the computer. */
export class TheirMain {
  /** What the browser was sent to, and the pages that its visits got. */
  opened = [];
  pages = [];
  /** Whether browsers can come back, which they can from the first sign-in on. */
  isOpen = false;
  constructor(directory, keychain) {
    for (const name of ['pangram.enc', 'pangram-client', 'pangram.startup'])
      rmSync(join(directory, name), { force: true });
    this.directory = directory;
    this.safeStorage = {
      isAsyncEncryptionAvailable: async () => !keychain.noWriting,
      encryptStringAsync: async (text) => Buffer.from(text),
      async decryptStringAsync(bytes) {
        if (keychain.noReading) throw new Error('private-keychain');
        return { result: bytes.toString() };
      },
    };
  }
  start(build) {
    const open = async (url) => void this.opened.push(url);
    const storage = {
      directory: this.directory,
      safeStorage: this.safeStorage,
      keychainIdentity: build,
    };
    this.isOpen = false;
    this.main = createPangram(storage, open, async () => {
      this.isOpen = true;
    });
  }
  /** Loads the window again. The main process goes on without what its page wanted. */
  reload() {
    this.main.close();
  }
  async visit({ method, query, headers }) {
    const response = await this.main.callback(
      new Request(callbackUri + query, { method, headers })
    );
    this.pages.push({
      status: response.status,
      headers: Object.fromEntries(response.headers),
      body: await response.text(),
    });
  }
  /** Says beside the account that this build checks documents. */
  forge(build) {
    writeFileSync(join(this.directory, 'pangram.startup'), build);
  }
  kept() {
    const read = (name) =>
      existsSync(join(this.directory, name))
        ? readFileSync(join(this.directory, name), 'utf8')
        : undefined;
    const account = read('pangram.enc');
    return {
      account: account && JSON.parse(account),
      name: read('pangram-client'),
      build: read('pangram.startup'),
    };
  }
}

export class Theirs extends TheirMain {
  async start(build) {
    super.start(build);
    await this.#load();
  }
  async reload() {
    super.reload();
    await this.#load();
  }
  async #load() {
    this.status = AWAY;
    this.error = '';
    this.setup = this.current = undefined;
    await this.sync('status');
  }
  async ask(body) {
    const headers = { 'content-type': 'application/json' };
    const response = await this.main.handle(
      new Request(`${appOrigin}/pangram`, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
      })
    );
    const data = await response.json();
    return response.ok
      ? { data }
      : { problem: problems[data.error] ?? problems.failed };
  }
  async sync(action) {
    const { data, problem } = await this.ask({ action });
    if (problem) {
      this.error = problem;
      return false;
    }
    // The window to choose in opens after a sign-in.
    if (data.connected && this.status.pending) this.setup = true;
    if (!data.connected) this.setup = undefined;
    this.status = data;
    this.error = data.notice ? problems[data.notice] : '';
    return !data.notice;
  }
  /** What the person does with their account. */
  async update(action) {
    this.error = '';
    this.current = undefined;
    return this.sync(action);
  }
  async visit(visit) {
    await super.visit(visit);
    // The page asks how it went only as long as somebody signs in.
    if (this.status.pending) await this.sync('status');
  }
  /** Checks the document, if it should be and wasn't yet. */
  async follow(document) {
    if (
      !document ||
      !this.status.connected ||
      !this.status.enabled ||
      this.setup !== undefined
    )
      this.current = undefined;
    else if (this.current?.key !== document.key) {
      this.current = { key: document.key, ranges: [], problem: '' };
      const { data, problem } = await this.ask({
        action: 'scan',
        requestId: randomUUID(),
        text: document.text,
        automatic: true,
      });
      if (problem) this.current.problem = problem;
      else this.current.ranges = data.ranges;
      if (
        [problems.expired, problems.storage, problems.access].includes(problem)
      )
        await this.sync('status');
      await this.follow(document);
    }
  }
}
