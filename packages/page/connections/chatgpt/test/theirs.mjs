// The original as the tests run it: its main process, its queue and its screens as they are. Each object is one run of the
// app.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  appOrigin,
  companionOrigin,
  createChatGPT,
} from '../../../../chatgpt/test/original.mjs';
import { Components } from '../../../test/components.mjs';
import { React, load } from '../../../test/original.mjs';

/** What its window shows of the connection. `onFixes` gets what its document would. */
const { Screens } = await load(
  `import { useEffect } from 'react';
import { ChatGPTConnection } from './ChatGPTConnection';
import { ConnectionSetups } from './ConnectionSetup';
import { useChatGPT, useChatGPTFixes } from './useChatGPT';
const pangram = { setup: { open: false } };
export function Screens({ onFixes }) {
  const account = useChatGPT(false);
  const fixes = useChatGPTFixes(account);
  useEffect(() => onFixes(fixes), [fixes]);
  return (
    <>
      <ChatGPTConnection account={account} />
      <ConnectionSetups chatgpt={account} pangram={pangram} />
    </>
  );
}`,
  {
    folder: 'workspace',
    once: /\/(useChatGPT|chatgpt|chatgptModels|locale|errors|messages\.en-US)(\.ts)?$/,
  }
);

const callbackUri = companionOrigin + '/auth/callback';

export class Theirs {
  /** The one that runs now, which hears what its page asks. */
  static current;
  /** The comments of the document on the screen, as in `Page`, and whether it can get fixes. */
  cards = new Map();
  canFix = false;

  /** `computer` has the folder, the keychain, and what the browser was sent to and got. */
  constructor(computer) {
    this.computer = computer;
    const { directory, safeStorage, opened } = computer;
    this.main = createChatGPT(
      { directory, safeStorage, keychainIdentity: 'x' },
      async (url) => void opened.push(url),
      async () => {}
    );
    Theirs.current = this;
    const onFixes = (suggest) => {
      this.suggest = suggest;
      this.#queue();
    };
    this.page = new Components(() => React.createElement(Screens, { onFixes }));
  }
  /** Ends the app. */
  close() {
    this.page.close();
    this.queue?.stop();
    this.main.close();
  }
  get account() {
    return this.page.given.ChatGPTConnection.account;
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
      hint: read('chatgpt.startup')?.replace(':x', ''),
    };
  }
}
