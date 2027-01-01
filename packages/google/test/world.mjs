// A made-up world for two sessions that do the same things: time that only passes when the test says so, documents at
// Google that others write in too, and a network that is slow and breaks. Everything comes from a seed, so that two
// worlds with the same seed are the same as long as they are asked the same.
import { googleRequests } from '../../../apps/page/src/library/googleWrite.ts';
import { GoogleError } from '../../../apps/page/src/library/googleClient.ts';
import { readGoogleDocument } from '../../../apps/page/src/library/googleRead.ts';
import { schema } from '../../doc/test/original.mjs';
import { Chance } from '../../doc/test/random.mjs';
import { Docs } from './docs.mjs';
import { randomEdits, TYPING } from './edits.mjs';

/** Time for everything that uses `setTimeout` and `Date.now`, until `end` brings back the real one. */
export class Time {
  #real = { setTimeout, clearTimeout, now: Date.now, Temporal: globalThis.Temporal };
  #timers = [];
  #count = 0;
  #comesLast = false;
  /** `turns` says how often everything gets a turn after something happened. React needs a few. */
  constructor(now = 1e9, turns = 1) {
    this.now = now;
    this.turns = turns;
    globalThis.setTimeout = (run, ms = 0) => {
      const timer = { at: this.now + Math.max(0, Math.round(ms)) + (this.#comesLast ? 0.5 : 0), id: ++this.#count, run };
      this.#timers.push(timer);
      return timer;
    };
    globalThis.clearTimeout = (timer) => {
      this.#timers = this.#timers.filter((other) => other !== timer);
    };
    Date.now = () => this.now;
    // Blood's clock looks here first.
    globalThis.Temporal = undefined;
  }
  end() {
    const { now, ...real } = this.#real;
    Object.assign(globalThis, real);
    Date.now = now;
  }
  /**
   * The timers that `set` sets come after all others that are due at the same moment. Otherwise those come first that were set
   * first, and the original sets the one for saving anew with every change of its state, whether it has to or not.
   */
  last(set) {
    const before = this.#comesLast;
    this.#comesLast = true;
    try {
      return set();
    } finally {
      this.#comesLast = before;
    }
  }
  /** Lets a session save last of all that is due at a moment. */
  saveLast(session) {
    const { autosave, subscribe } = session;
    session.autosave = () => {
      session.subscribe = (notify) => subscribe(() => this.last(notify));
      const stop = this.last(() => autosave.call(session));
      session.subscribe = subscribe;
      return stop;
    };
  }
  /** Lets everything happen that doesn't wait for a timer. */
  async settle() {
    for (let i = 0; i < this.turns; i++) await new Promise((resolve) => setImmediate(resolve));
  }
  /** Lets this much time pass, and waits for `check` whenever something has happened in both worlds. */
  async pass(ms, check = () => {}) {
    const end = this.now + Math.round(ms);
    const next = () => this.#timers.reduce((first, timer) => (timer.at < first.at ? timer : first), { at: end + 1 });
    for (let timer = next(); timer.at < end + 1; timer = next()) {
      this.now = Math.max(this.now, Math.floor(timer.at));
      clearTimeout(timer);
      timer.run();
      await this.settle();
      if (next().at >= this.now + 1) await check();
    }
    this.now = end;
  }
}

/** A number for a text, the same every time. */
const numberOf = (text) => [...text].reduce((sum, c) => (Math.imul(sum, 31) + c.codePointAt(0)) | 0, 7);

export const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const CODES = ['unavailable', 'unavailable', 'limit', 'denied', 'missing', 'expired', 'invalid', 'conflict'];

/** Whether no character of a text is cut in half. A Blood `str` can't hold half of one. */
export const isWhole = (text) => text.isWellFormed();

/** Google with two documents, for one of the sessions. */
export class Google {
  /** What was asked, with the time and everything that came along. */
  log = [];
  #asked = new Map();
  constructor(seed, time, { failures = 0.06, slow = 0.1, odd = 0.01 } = {}) {
    Object.assign(this, { seed, time, failures, slow, odd });
    this.c = new Chance(seed ^ 0x5bd1e995);
    this.files = Object.fromEntries(['one', 'two'].map((id) => [id, this.file(id, odd)]));
  }
  file(id, odd) {
    const docs = new Docs(this.c, { odd, tabs: 1 + this.c.below(2), blocks: this.c.below(4) });
    const can = { canEdit: true, canCopy: true, canComment: true, canRename: true };
    return { id, docs, title: 'Title of ' + id, seen: 1, ...can, hasRevision: true, isShort: this.c.is(0.8), before: undefined, threads: [] };
  }
  /** The document as its reader gets it: some may only look at it, and some documents take more than one request. */
  read({ id, docs, title, hasRevision, isShort }) {
    const document = { ...docs.get(), documentId: id, title };
    if (!hasRevision) delete document.revisionId;
    if (!isShort) delete document.commentsViewMode;
    return document;
  }
  /** What a person may do changes, or someone deletes a tab. */
  turn(id, name) {
    const file = this.files[id];
    if (name !== 'tab') file[name] = !file[name];
    else if (file.docs.tabs.length > 1) {
      file.docs.tabs.splice(this.c.below(2), 1);
      file.docs.version += 1;
    }
  }
  /** Someone else writes in a document. */
  write(id) {
    const file = this.files[id];
    const tab = this.c.pick(readGoogleDocument(this.read(file)).tabs);
    const next = randomEdits(this.c, schema.nodeFromJSON(tab.content), { kinds: this.c.is(0.8) ? TYPING : undefined, odd: 0 });
    try {
      this.change(file, googleRequests(tab, next.toJSON()));
    } catch {
      // The edit isn't one that the small Google Docs can make there.
    }
  }
  change(file, requests) {
    const before = this.read(file);
    const { docs } = file;
    const copy = structuredClone(docs.tabs);
    try {
      docs.update(requests);
      // Google refuses a change that cuts a character in half, which one for an older revision can do here.
      for (const { units } of docs.tabs) if (!isWhole(units.map(({ text = ' ' }) => text).join(''))) throw new Error('This cuts a character');
    } catch {
      docs.tabs = copy;
      throw new GoogleError('invalid');
    }
    file.before = before;
    // Drive can need a while until it knows.
    if (this.c.is(0.7)) file.seen = docs.version;
  }

  /** Someone else comments on a document, replies, or says that something is done. */
  discuss(id) {
    const { threads } = this.files[id];
    const thread = threads.length && !this.c.is(0.3) ? this.c.pick(threads) : undefined;
    const text = 'Text ' + this.c.below(9);
    if (!thread) threads.push(this.post(text, this.c.is(0.5), { quote: this.c.pick(['', 'a', 'quote']), resolved: false, replies: [] }));
    else if (this.c.is(0.5)) thread.replies.push(this.post(text, this.c.is(0.5)));
    else if (this.c.is(0.7)) thread.resolved = !thread.resolved;
    else threads.splice(threads.indexOf(thread), 1);
  }
  post = (text, mine, more) => ({ id: 'doco.' + ++this.posts, text, author: mine ? 'Me' : 'Ada', createdTime: 'then', mine, ...more });
  posts = 0;
  thread(file, id) {
    const found = file.threads.find((thread) => thread.id === id);
    if (!found) throw new GoogleError('missing');
    return found;
  }

  /** What our code talks to. */
  client = {
    metadata: (id) =>
      this.answer('metadata', [id], ({ docs, seen, canEdit, canCopy, canComment, canRename }, c) => ({
        version: String(c.is(0.9) ? docs.version : seen),
        canEdit,
        canCopy,
        canComment,
        ...(canRename && { canRename }),
      })),
    revision: (id) => this.answer('revision', [id], ({ docs }) => docs.revision),
    // Sometimes the document from before the last change comes.
    get: (id) => this.answer('get', [id], (file, c) => (file.before && c.is(0.05) ? file.before : this.read(file))),
    rename: (id, title) => this.answer('rename', [id, title], (file) => void (file.title = title)),
    save: (id, revision, requests, collaborative) =>
      this.answer('save', [id, revision, requests, collaborative], (file, c) => {
        if (revision !== file.docs.revision && (!collaborative || c.is(0.2))) throw new GoogleError('conflict');
        this.change(file, requests);
        return c.is(0.9) ? file.docs.revision : undefined;
      }),
    comments: (id) => this.answer('comments', [id], ({ threads }) => threads),
    createComment: (id, text, quote) => this.answer('createComment', [id, text, quote ?? ''], (file) => this.#comment(file, text, quote)),
    insertComment: (id, revision, range, text) =>
      this.answer('insertComment', [id, revision, range, text], (file) => {
        if (revision !== file.docs.revision) throw new GoogleError('conflict');
        return this.#comment(file, text, 'somewhere').id;
      }),
    reply: (id, thread, text) => this.answer('reply', [id, thread, text], (file) => void this.thread(file, thread).replies.push(this.post(text, true))),
    setResolved: (id, thread, isResolved) =>
      this.answer('setResolved', [id, thread, isResolved], (file) => void (this.thread(file, thread).resolved = isResolved)),
    editComment: (id, thread, text, reply) =>
      this.answer('editComment', [id, thread, text, reply], (file) => {
        const found = this.thread(file, thread);
        const post = reply ? found.replies.find((one) => one.id === reply) : found;
        if (!post) throw new GoogleError('missing');
        post.text = text;
      }),
    deleteComment: (id, thread, reply) =>
      this.answer('deleteComment', [id, thread, reply], (file) => {
        const found = this.thread(file, thread);
        if (reply) found.replies = found.replies.filter((one) => one.id !== reply);
        else file.threads = file.threads.filter((one) => one !== found);
      }),
  };
  #comment(file, text, quote = '') {
    const thread = this.post(text, true, { quote, resolved: false, replies: [] });
    file.threads.push(thread);
    return thread;
  }
  /** Notes what was asked, and gives the chance for the answer. It doesn't depend on what else is asked at that time. */
  note(kind, asked) {
    const line = JSON.stringify([this.time.now, kind, ...asked]);
    const times = (this.#asked.get(line) ?? 0) + 1;
    this.#asked.set(line, times);
    this.log.push(line);
    return new Chance(this.seed ^ numberOf(line + times));
  }
  async answer(kind, asked, act) {
    const c = this.note(kind, asked);
    const fails = c.is(this.failures) && c.pick(CODES);
    const length = c.next() * (c.is(this.slow) ? 7000 : 250);
    const share = c.next();
    await wait(length * share);
    // An answer that gets lost doesn't mean that nothing has happened.
    const happens = !fails || (fails === 'unavailable' && c.is(0.5));
    const result = happens ? act(this.files[asked[0]], c) : undefined;
    await wait(length * (1 - share));
    if (fails) throw new GoogleError(fails);
    return structuredClone(result);
  }
}
