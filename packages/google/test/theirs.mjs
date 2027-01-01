// The original's GT Page on a desk of its own, with everything that it shows of Google Docs.
import { AsyncLocalStorage } from 'node:async_hooks';
import { isDeepStrictEqual } from 'node:util';
import { document, Event, window } from './browser.mjs';
import { load } from './original.mjs';

export const originals = await load(true);
const { driveErrors, schema, localDocuments, UserError, libraryErrors } =
  originals;
const CONFIG = {
  clientId: 'client',
  desktopClientId: 'desktop',
  apiKey: 'key',
  appId: 'project',
};
/** Content with all attributes, so that one that is left out because it's the usual one makes no difference. */
export const whole = (content) =>
  content && schema.nodeFromJSON(content).toJSON();
const text = (node) => node?.textContent ?? '';
/** The requests that look at a document together, for everything that one of them does. */
const look = new AsyncLocalStorage();
/** What the original can do with comments. */
const COMMENTS = [
  'comments',
  'createComment',
  'insertComment',
  'reply',
  'setResolved',
  'editComment',
  'deleteComment',
];

/** The original's GT Page, with the parts that it shows of Google Docs. */
export class Original {
  /** What came of it for the rest of GT Page, with the time. */
  log = [];
  constructor(drive) {
    this.drive = drive;
    this.page = {
      isCovered: false,
      onOpen: () => this.note('show'),
      onCopy: ({ title, content }) => this.note('copy', title, whole(content)),
    };
    this.root = document.body.appendChild(document.createElement('div'));
    globalThis.fetch = (...all) => this.#fetch(...all);
    localDocuments.save = () => this.#keepCopy();
    this.client = new originals.GoogleClient(CONFIG, true);
    this.#joinLooks();
    this.#dropLateComments();
    this.shown = originals.show(this.root, this.client, this.page);
    drive.time.saveLast(this.shown.integration.session);
  }
  end() {
    this.ends.forEach(clearTimeout);
    this.shown.end();
    this.root.remove();
  }
  note = (...what) => this.log.push(JSON.stringify([Date.now(), ...what]));
  get google() {
    return this.page.google;
  }

  /**
   * Two requests for a document that go together. Once one of them has failed, ours stops the other. The original lets it go
   * on for nobody, and could still hear from it that the access has ended. So here it finds nobody any more either.
   *
   * When something else has found out that the access has ended, the original says so with the first of the two answers, and
   * ours with the second, unless Google refuses the first one.
   */
  #joinLooks() {
    let last;
    for (const name of ['metadata', 'get', 'revision']) {
      const ask = this.client[name].bind(this.client);
      this.client[name] = (id) => {
        if (last?.id !== id || last.at !== Date.now())
          last = { id, at: Date.now(), asked: [], isRefused: false };
        const own = last;
        const asked = look.run(own, () => ask(id));
        own.asked.push(asked);
        return asked.catch(async (error) => {
          if (error.code === 'expired' && !own.isRefused)
            await Promise.allSettled(own.asked);
          own.hasFailed = true;
          throw error;
        });
      };
    }
  }

  /**
   * What comes of comments after their document was closed. The original would take the next ones for changed and load the
   * document once more, or show one of them. Ours doesn't hear them any more.
   *
   * It also goes on to say that a comment isn't posted, after it was, if it began to say so while that was on its way. If it
   * said so before, it takes away whatever it says by then, which nobody may have seen.
   */
  #dropLateComments() {
    for (const name of COMMENTS) {
      const ask = this.client[name].bind(this.client);
      this.client[name] = async (...all) => {
        const { discussion } = this.google;
        const answer = await ask(...all);
        if (this.google.discussion !== discussion)
          throw new TypeError('Failed to fetch');
        const { error } = this.google;
        if (name === 'comments' || !error) return answer;
        if (error === driveErrors.unsent) this.google.setError('');
        else void this.#keepSaying(error);
        return answer;
      };
    }
  }
  /** Says it again if it is taken away in this moment. React needs some steps for that. */
  async #keepSaying(error) {
    for (let i = 0; i < 6 && this.google.error; i++)
      await new Promise(setImmediate);
    if (!this.google.error) this.google.setError(error);
  }

  /**
   * Saves a copy on this computer. The document makes room for it if it is still the same object then. Ours looks whether it
   * still says the same, which it can also do after it was read again.
   */
  async #keepCopy() {
    const { session } = this.google;
    const shown = (file) => file?.draft ?? file?.tab.content;
    const before = shown(session.snapshot().file);
    const isKept = await this.drive.keep();
    const { file } = session.snapshot();
    if (file && isDeepStrictEqual(shown(file), before)) {
      if (file.draft) file.draft = before;
      else file.tab.content = before;
    }
    if (!isKept) throw new UserError(libraryErrors.quota);
  }

  async #fetch(url, { method = 'GET', headers, body, signal }) {
    const answer = (status, data) => ({
      ok: status < 300,
      status,
      json: async () => data,
    });
    if (!url.startsWith('/google/')) {
      const reply = await globalThis.googleReply(
        JSON.stringify({
          token: headers.get('Authorization'),
          method,
          url,
          body: body ?? '',
        })
      );
      const own = look.getStore();
      if (!reply || own?.hasFailed) throw new TypeError('Failed to fetch');
      const status = Number(reply.slice(0, 3));
      if (own && status >= 300) own.isRefused = true;
      if (status === 401) this.#noticeEnd(Date.now());
      return answer(status, JSON.parse(reply.slice(3)));
    }
    const data = JSON.parse(body);
    if (url.endsWith('cancel'))
      return (this.drive.note('cancel', []), answer(200, {}));
    if (url.endsWith('revoke'))
      return answer((await this.drive.revoke(data.session)) ? 200 : 502, {});
    return new Promise((resolve, reject) => {
      signal?.addEventListener('abort', () => reject(signal.reason));
      void this.drive.ask(data).then((result) => {
        if (result.session) this.#noticeEnd(result.session.expires);
        resolve(
          result.failure === 'browser' ? answer(502, {}) : answer(200, result)
        );
      });
    });
  }
  /**
   * The original only notices that the access has ended when it looks for news the next time, or draws something for another
   * reason. Which comes first decides what it says then, so both notice it at once here.
   */
  #noticeEnd(at) {
    const notice = async () => {
      // Google can have ended it before its time, and the person can have signed in again.
      if (!this.google.connected || this.client.connected) return;
      await this.google.session.refresh();
      this.shown.draw();
    };
    this.ends.push(setTimeout(notice, at - Date.now()));
  }
  ends = [];

  /** The dialog in front, which is all that someone can reach. */
  get front() {
    return [...document.querySelectorAll('dialog:modal')].at(-1);
  }
  /** What can be pressed in one of the parts. */
  controls(part, selector = 'button, input, textarea') {
    const place = document.getElementById(part);
    const isFree = (node) =>
      node.matches(':enabled') &&
      !node.closest('[inert]:not(.menu)') &&
      node.getAttribute('aria-disabled') !== 'true';
    return [...place.querySelectorAll(selector)].filter(
      (node) => isFree(node) && (!this.front || this.front.contains(node))
    );
  }

  #dialog() {
    const { action } = this.google;
    const own = document.querySelector('#dialogs dialog');
    if (!own) return null;
    const command = own.querySelector('button[type="submit"]');
    const field = own.querySelector(
      action.kind === 'recent' ? 'input[type="radio"]:checked' : 'input'
    );
    const isNamed = action.kind !== 'settings';
    return {
      kind: action.kind,
      problem: text(own.querySelector('.dialog-error')),
      busy: own.getAttribute('closedby') === 'none',
      canSubmit: !!command && !command.disabled && !command.closest('[inert]'),
      ...(isNamed && { name: field?.value ?? '' }),
      ...(action.kind === 'new' && {
        created: !!text(own.querySelector('output')),
      }),
      ...(action.kind === 'recent' && {
        files: action.files.map(({ id, title }) => `${id} ${title}`),
      }),
    };
  }
  #link() {
    const { loading, error, prompt } = this.page.links;
    const own = document.querySelector('#link dialog');
    const parts = own && [
      text(own.querySelector('h2')),
      text(own.querySelector('p')),
      prompt.error ?? '',
      prompt.busy ? prompt.pending : prompt.label,
      prompt.view,
      prompt.url,
    ];
    return [loading ?? '', error, ...(parts ?? [])];
  }
  #file() {
    const {
      page,
      editable,
      busy,
      comments,
      canComment,
      selected,
      notes,
      anchor,
      targets,
      quotes,
      unsent,
    } = this.google;
    const told = ({ id, author, text, mine }) =>
      [id, author, text, mine].join(' ');
    const form = document.querySelector('.comment-form button[type="submit"]');
    return {
      page: page.id,
      title: page.title,
      content: whole(page.content),
      status: document.querySelector('#menu output').getAttribute('aria-label'),
      readOnly: !editable || busy,
      comments,
      canComment,
      offers: canComment && selected && !comments && !notes.draft,
      anchor: anchor?.id ?? '',
      threads:
        notes.threads
          ?.map((t) =>
            [told(t), t.quote, t.resolved, ...t.replies.map(told)].join(' ')
          )
          .join(' | ') ?? 'none',
      targets: (notes.threads ?? []).map((t) => targets.get(t.id) ?? ''),
      quotes: (quotes ?? []).map(({ id }) => id),
      unsent,
      posting: !!notes.posting,
      problems: [notes.readingError ?? '', notes.writingError ?? ''],
      ...(notes.draft && { draft: notes.draft.text }),
      ...(form && { canPost: !form.disabled }),
    };
  }
  state() {
    const {
      connected,
      busy,
      cancelSignIn,
      message,
      error,
      confirmDiscard,
      discards,
      highlight,
    } = this.google;
    return {
      ...(this.google.page && this.#file()),
      connected,
      busy,
      signingIn: !!cancelSignIn,
      message,
      error: !!error,
      discarding: confirmDiscard,
      counts: `${discards} ${highlight}`,
      guarded: !window.dispatchEvent(
        new Event('beforeunload', { cancelable: true })
      ),
      dialog: this.#dialog(),
      link: this.#link(),
    };
  }
}
