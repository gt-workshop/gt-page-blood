// The original as the tests run it: its main process, its queue and its requests as they are, and of its page what
// decides something. Each object is one run of the app.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  formatMessage,
  userMessage,
} from '../../../apps/page/src/editor/locale.ts';
import { writingModels } from '../../../apps/page/src/library/chatgptModels.ts';
import { chatErrors } from '../../../apps/page/src/remix/errors.ts';
import {
  chatGPTAccount as t,
  workspace,
} from '../../../apps/page/src/workspace/messages.en-US.ts';
import {
  appOrigin,
  cachedChatGPTFixes,
  chatGPTAccount,
  chatGPTFixes,
  chatGPTModels,
  companionOrigin,
  createChatGPT,
  fixSession,
} from './original.mjs';

const callbackUri = companionOrigin + '/auth/callback';
const parts = ['pending', 'deferred', 'model', 'enabled', 'email', 'notice'];

export class Theirs {
  /** The one that runs now, which hears what its page asks. */
  static current;
  /** The account and what the person wants with it, as in `useChatGPT` and `useConnectionSetup`. */
  status;
  isBusy = false;
  error = '';
  setup;
  /** The button and its settings, as in `ChatGPTConnection`. `choice` is what stands in their window. */
  settings;
  isRunning = false;
  problem = '';
  choice;
  /** The comments of the document on the screen, as in `Page`, and whether it can get fixes. */
  cards = new Map();
  canFix = false;
  #latest = 0;
  #isDue = false;
  #seen = {};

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
    this.update({ action: 'status', startup: true }).catch(() => {});
  }
  /** Ends the app. */
  close() {
    this.isClosed = true;
    this.#follow('pending');
    this.#follow('loading');
    this.queue?.stop();
    this.main.close();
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

  /** Changes the page. Like React, it draws itself once after several changes. */
  change(next) {
    Object.assign(this, next);
    if (this.#isDue) return;
    this.#isDue = true;
    setImmediate(() => {
      this.#isDue = false;
      if (!this.isClosed) this.#draw();
    });
  }
  #draw() {
    const { status } = this;
    const isOpen = !!status?.connected && !status.deferred;
    if (!isOpen) this.settings = undefined;
    if (typeof this.settings !== 'object') this.choice = undefined;
    else this.choice ??= { enabled: status.enabled, model: status.model };
    this.#follow('pending', status?.pending, (own) => this.#look(own));
    this.#follow('loading', this.settings === 'loading', (own) =>
      this.#load(own)
    );
    const isWaiting = typeof this.setup === 'object' || this.isBusy;
    if (this.#seen.status === status && this.#seen.isWaiting === isWaiting)
      return;
    this.#seen = { status, isWaiting };
    this.suggest =
      isOpen && status.enabled && !isWaiting
        ? fixSession(async (...given) => {
            try {
              return await chatGPTFixes(...given);
            } catch (error) {
              if (!given[1].aborted) this.refresh().catch(() => {});
              throw error;
            }
          }, cachedChatGPTFixes)
        : undefined;
    this.#queue();
  }
  #running = {};
  /** Starts something when it begins to be wanted, and stops it when it isn't any more. */
  #follow(name, isWanted = false, start = undefined) {
    if (isWanted === !!this.#running[name]) return;
    this.#running[name]?.abort();
    this.#running[name] = isWanted ? new AbortController() : undefined;
    if (isWanted) start(this.#running[name].signal);
  }
  #look(signal) {
    const look = async () => {
      if (signal.aborted) return;
      try {
        if (!(await this.refresh()).pending) return;
      } catch (reason) {
        const notice = userMessage(reason, chatErrors.connection);
        if (this.status?.pending && !signal.aborted)
          this.change({ status: { ...this.status, notice } });
      }
      setTimeout(look, 1000);
    };
    setTimeout(look, 1000);
  }
  #load(signal) {
    chatGPTModels(AbortSignal.any([signal, AbortSignal.timeout(8000)])).then(
      (catalog) => {
        if (!signal.aborted) this.change({ settings: { catalog } });
      },
      (reason) => {
        if (signal.aborted) return;
        const error = userMessage(reason, chatErrors.models);
        this.change({ settings: { error } });
        this.refresh().catch(() => {});
      }
    );
  }

  async update(action) {
    const id = ++this.#latest;
    const next = await chatGPTAccount(action);
    if (this.#latest !== id) return next;
    if (next.pending) this.setup = 'pending';
    else if (!next.connected) this.setup = undefined;
    else if (action.action === 'login' || this.setup === 'pending')
      this.setup = { on: true };
    const last = this.status;
    const isSame =
      last?.connected &&
      next.connected &&
      parts.every((name) => last[name] === next[name]);
    this.change(isSame ? {} : { status: next });
    return next;
  }
  refresh = () => this.update({ action: 'status' });
  async #attempt(action) {
    this.change({ isBusy: true, error: '' });
    try {
      await this.update(action);
    } catch (reason) {
      this.change({ error: userMessage(reason, chatErrors.connection) });
    } finally {
      this.change({ isBusy: false });
    }
  }
  async #run(action) {
    if (this.isRunning) return;
    this.change({ isRunning: true, problem: '', error: '' });
    try {
      if (action.action === 'login') {
        const { status } = this;
        const current =
          !status || status.deferred ? await this.refresh() : status;
        if (current.connected) this.change({ settings: 'loading' });
        else if (!current.pending) this.#attempt(action);
      } else {
        const next = await this.update(action);
        if (!next.notice) this.closeSettings();
      }
    } catch (reason) {
      this.change({ problem: userMessage(reason, chatErrors.connection) });
    } finally {
      this.change({ isRunning: false });
    }
  }

  // What a person does.

  press = () => this.#run({ action: 'login' });
  pressOther = () => this.#run({ action: 'login', newAccount: true });
  /** The × beside the button, and the way out of the window after a sign-in that disconnects. */
  end() {
    this.setup = undefined;
    return this.#attempt({
      action: this.status?.connected ? 'logout' : 'cancel',
    });
  }
  setUp = (on) => this.change({ setup: { on } });
  leave() {
    const { on } = this.setup;
    this.change({ setup: undefined });
    const model = this.status.model;
    if (on) this.#attempt({ action: 'settings', enabled: true, model });
  }
  choose = (next) => this.change({ choice: { ...this.choice, ...next } });
  save() {
    if (this.settingsWindow().canSave)
      this.#run({ action: 'settings', ...this.choice });
  }
  disconnect = () => this.#run({ action: 'logout' });
  reload = () => this.change({ settings: 'loading' });
  closeSettings = () => this.change({ settings: undefined, problem: '' });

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

  // What the person sees, in the words of ours.

  button() {
    const { status } = this;
    const isLoading = this.settings === 'loading';
    const isSigningIn = !!status?.pending;
    const isBusy = isLoading || this.isRunning || this.isBusy;
    const email = status?.email ?? status?.savedEmail ?? '';
    const isProgress = isSigningIn || (isBusy && !status?.connected);
    const isOpen = this.settings || typeof this.setup === 'object';
    let label = status?.connected ? t.settings : workspace.connectChatGPT;
    if (isSigningIn) label = workspace.finishSignIn;
    return {
      label,
      title: isLoading ? t.loading : email,
      isBusy: isBusy || isSigningIn,
      isProgress,
      isSigningIn,
      canCancel: isSigningIn && !isBusy,
      lastAccount:
        isSigningIn || status?.connected ? '' : (status?.savedEmail ?? ''),
      error: isOpen ? '' : this.problem || this.error || status?.notice || '',
    };
  }
  setupWindow = () =>
    typeof this.setup === 'object' ? this.setup.on : undefined;
  /** As in `ChatGPTSettings`. */
  settingsWindow() {
    const { status, settings, choice } = this;
    if (!choice) return undefined;
    const { catalog } = settings;
    const choices = writingModels(catalog?.models ?? []);
    const find = (id) => catalog?.models.find((model) => model.id === id);
    const current = find(catalog?.defaultModel);
    const automatic = choices.find(({ id }) => id === current?.id);
    const noteOf = (model) => (model?.family && t.cost[model.family]) || '';
    const name = (text, model) => formatMessage(text, { model });
    const models = [
      {
        id: '',
        label: current
          ? name(current.default ? t.resolved : t.automaticModel, current.name)
          : t.default,
        note: noteOf(automatic),
      },
      ...choices
        .filter(({ id }) => id !== current?.id)
        .map((model) => ({
          id: model.id,
          label: model.name,
          note: noteOf(model),
        })),
    ];
    const isPinned =
      catalog && status.model && !models.some(({ id }) => id === status.model);
    const saved = find(status.model);
    return {
      subtitle: status.email ?? workspace.connected,
      isOn: choice.enabled,
      models: catalog && models,
      model: choice.model,
      savedModel: isPinned
        ? name(saved ? t.pinned : t.unavailable, saved?.name ?? status.model)
        : '',
      canSave:
        choice.enabled !== status.enabled || choice.model !== status.model,
      isBusy: this.isRunning,
      error: this.problem || settings.error || status.notice || '',
    };
  }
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
