// GT Page on two desks, the original's and ours, each with a Google Drive of its own. What is pressed in the original is what
// ours is told.
import { AsyncLocalStorage } from 'node:async_hooks';
import { document, Event, window } from './browser.mjs';
import { ours } from './app.mjs';
import { load } from './original.mjs';
import { connect } from './line.mjs';

const originals = await load(true);
const { schema, localDocuments, UserError, libraryErrors } = originals;
const CONFIG = {
  clientId: 'client',
  desktopClientId: 'desktop',
  apiKey: 'key',
  appId: 'project',
};
/** Content with all attributes, so that one that is left out because it's the usual one makes no difference. */
const whole = (content) => content && schema.nodeFromJSON(content).toJSON();
const text = (node) => node?.textContent ?? '';
export { connect, originals };
/** The requests that look at a document together, for everything that one of them does. */
const look = new AsyncLocalStorage();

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
    localDocuments.save = async () => {
      if (!(await drive.keep())) throw new UserError(libraryErrors.quota);
    };
    this.client = new originals.GoogleClient(CONFIG, true);
    this.#joinLooks();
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
   */
  #joinLooks() {
    let last;
    for (const name of ['metadata', 'get', 'revision']) {
      const ask = this.client[name].bind(this.client);
      this.client[name] = (id) => {
        if (last?.id !== id || last.at !== Date.now())
          last = { id, at: Date.now(), hasFailed: false };
        const own = last;
        return look
          .run(own, () => ask(id))
          .catch((error) => {
            own.hasFailed = true;
            throw error;
          });
      };
    }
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
      if (!reply || look.getStore()?.hasFailed)
        throw new TypeError('Failed to fetch');
      return answer(Number(reply.slice(0, 3)), JSON.parse(reply.slice(3)));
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

/** Ours, which is told what happens and says what to do. */
export class Ours {
  log = [];
  #app = ours.start(true);
  #timers = new Map();
  /** The jobs that have a name, and whether the person is asked something in them. */
  #jobs = new Map();
  constructor(drive) {
    this.drive = drive;
    globalThis.googleRoom = () => drive.keep();
    globalThis.googleWindow = {
      revoke: (value) => drive.revoke({ value }),
      ask: async (task) => {
        const asked = JSON.parse(task);
        const { id, session, failure } = await drive.ask({
          ...asked,
          session: this.#session(asked.session),
        });
        // What the page in the browser sends has to be right, which the layer of the app checks.
        const isOver = session && session.expires <= Date.now();
        if (session)
          this.#timers.set(
            session.expires,
            setTimeout(
              () => this.tell({ $: 'Covered', _0: this.isCovered }),
              session.expires - Date.now()
            )
          );
        return JSON.stringify(
          isOver
            ? { failure: 'browser' }
            : { id, failure, token: session?.value, expires: session?.expires }
        );
      },
    };
  }
  end() {
    for (const timer of this.#timers.values()) clearTimeout(timer);
  }
  note = (...what) => this.log.push(JSON.stringify([Date.now(), ...what]));
  /** The token with the time that it was given until. */
  #session = (value) => value && { value, expires: this.#ends.get(value) };
  #ends = new Map();

  isCovered = false;
  tell(msg) {
    if (msg.$ === 'Covered') this.isCovered = msg._0;
    ours.tell(this.#app, msg, Date.now());
    this.#carryOut();
  }
  edit(content) {
    ours.edit(this.#app, JSON.stringify(content), Date.now());
    this.#carryOut();
  }
  paste(link) {
    const isOpening = ours.paste(this.#app, link, Date.now());
    this.#carryOut();
    return isOpening;
  }
  tellLinks(msg) {
    ours.tellLinks(this.#app, msg, Date.now());
    this.#carryOut();
  }
  #carryOut() {
    for (let ask; (ask = ours.nextAsk(this.#app)) !== undefined; )
      this.#does[ask.$ ?? ask](ask);
  }
  #does = {
    Do: ({ _0: job }) => void this.#run(job),
    DoAs: ({ name, job }) => {
      this.#does.Stop({ _0: name });
      void this.#run(job, name);
    },
    Stop: ({ _0: name }) => {
      if (this.#jobs.delete(name)) this.drive.note('cancel', []);
    },
    After: ({ name, ms, msg }) => {
      clearTimeout(this.#timers.get(name));
      const set = () =>
        this.#timers.set(
          name,
          setTimeout(() => this.tell(msg), ms)
        );
      if (msg._0 === 'Save') this.drive.time.last(set);
      else set();
    },
    Forget: ({ _0: name }) => clearTimeout(this.#timers.get(name)),
    Show: () => this.note('show'),
    Left: () => this.note('left'),
    ShowCopy: ({ _0: copy }) =>
      this.note('copy', copy.title, whole(copy.content)),
    Link: ({ _0: msg }) => this.tellLinks(msg),
  };
  async #run(job, name) {
    const own = {};
    if (name) this.#jobs.set(name, own);
    const msg = await ours.perform(job);
    if (name && this.#jobs.get(name) !== own) return;
    if (name) this.#jobs.delete(name);
    const token = msg._0?.what?.grant?.token;
    if (token) this.#ends.set(token.secret(), token.until);
    this.tell(msg);
  }
  state() {
    const { content, ...state } = JSON.parse(ours.shown(this.#app));
    return { ...state, ...(content && { content: whole(content) }) };
  }
}
