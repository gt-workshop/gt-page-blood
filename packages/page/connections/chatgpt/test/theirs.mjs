// The original as the tests run it: its main process, its queue and its screens as they are. Each object is one run of the
// app, whose window can be loaded again.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  appOrigin,
  companionOrigin,
  createChatGPT,
} from '../../../../chatgpt/test/original.mjs';
import { AS_APP, original } from '../../../test/original.mjs';
import { Screen, element } from '../../../test/react.mjs';

/** What its window shows of the connection. `app` gets the account, and what the document would get. */
const { Screens } = await original(
  `import { useEffect } from 'react';
import { ChatGPTConnection } from './ChatGPTConnection';
import { ConnectionSetups } from './ConnectionSetup';
import { useChatGPT, useChatGPTFixes } from './useChatGPT';
const pangram = { setup: { open: false } };
export function Screens({ app }) {
  const account = (app.account = useChatGPT(false));
  const fixes = useChatGPTFixes(account);
  useEffect(() => app.useFixes(fixes), [fixes]);
  return (
    <>
      <ChatGPTConnection account={account} />
      <ConnectionSetups chatgpt={account} pangram={pangram} />
    </>
  );
}`,
  { folder: 'workspace', define: AS_APP }
);

const callbackUri = companionOrigin + '/auth/callback';

export class Theirs {
  /** The one that runs now, which hears what its page asks. */
  static current;
  /** The comments of the document on the screen, as in `Page`, and whether it can get fixes. */
  cards = new Map();
  canFix = false;

  /** `computer` has the folder, the keychain, which build this is for it, and what the browser was sent to and got. */
  constructor(computer) {
    this.computer = computer;
    this.main = createChatGPT(
      computer,
      async (url) => void computer.opened.push(url),
      async () => {}
    );
    Theirs.current = this;
    this.#open();
  }
  #open() {
    this.page = new Screen(() => element(Screens, { app: this }));
    this.page.change();
  }
  /** Ends the app, or only its window. */
  close() {
    this.page.close();
    this.queue?.stop();
    this.main.close();
  }
  reload() {
    this.close();
    this.queue = this.report = this.suggest = undefined;
    this.canFix = false;
    this.cards = new Map();
    this.#open();
  }
  /** What its page asks the main process. */
  async answer({ signal, ...options }) {
    const given = { ...options, signal };
    const work = this.main.handle(new Request(appOrigin + '/chatgpt', given));
    if (!signal) return work;
    const stopped = new Promise((_, reject) => {
      if (signal.aborted) reject(signal.reason);
      signal.addEventListener('abort', () => reject(signal.reason));
    });
    return Promise.race([work, stopped]);
  }
  /** Somebody comes back in the browser. */
  async visit({ query, headers }) {
    const request = new Request(callbackUri + query, { headers });
    const response = await this.main.callback(request);
    this.computer.pages.push({
      status: response.status,
      headers: Object.fromEntries(response.headers),
      body: await response.text(),
    });
  }

  useFixes(suggest) {
    this.suggest = suggest;
    this.#queue();
  }
  /** Another document is on the screen. `show` and `edit` say what is there. */
  open() {
    this.report = undefined;
    this.#queue();
  }
  #queue() {
    this.queue?.stop();
    this.cards = new Map();
    const suggest = this.canFix ? this.suggest : undefined;
    this.queue = suggest?.((cards) => (this.cards = cards));
    this.#feed();
  }
  #feed() {
    const { doc, issues, settings } = this.report ?? {};
    if (doc) this.queue?.update(doc, issues, settings);
    else this.queue?.pause();
  }
  /** The checks are through with the text. */
  show(report) {
    this.report = report;
    this.#feed();
  }
  edit = () => this.show(undefined);
  want = (issue) => this.cards.get(issue)?.retry();

  /** What stays on the computer. */
  kept() {
    const read = (name) => {
      const path = join(this.computer.directory, name);
      return existsSync(path) ? readFileSync(path, 'utf8') : undefined;
    };
    const profile = read('chatgpt.enc');
    return {
      profile: profile && JSON.parse(profile),
      hint: read('chatgpt.startup'),
    };
  }
}
