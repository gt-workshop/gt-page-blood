// Our session behind the interface of the original's class, so that both can do the same things side by side, and the
// original's own tests can run with ours.
import assert from 'node:assert/strict';
import { googleErrors, libraryErrors } from '../../../apps/page/src/library/errors.ts';
import { GoogleError } from '../../../apps/page/src/library/googleClient.ts';
import { localTabContent as localCopy } from '../../../apps/page/src/library/googleSession.ts';
import { build } from '../../../tools/bloodjs/test/build.mjs';
import { schema } from '../../doc/test/original.mjs';

const source = String.raw`
/// What the test server answers: the status and the body of it. Nothing at all is a server that can't be reached.
priv fn reply(asked: str) -> str needs { std.tasks.Tasks } { js.expr("globalThis.googleReply(#0)", wait: true) }
priv layer Line: host.Net needs { std.tasks.Tasks } {
    fn send(move r: host.Request) -> host.Response fails { host.NoAnswer } {
        let o = json.object()
        let method = r.method
        o.put("method", json.text("$method".replace("Method.", "").upper()))
        o.put("url", json.text(r.url))
        for (name, value) in r.headers { if name == "Authorization" { o.put("token", json.text(value)) } }
        o.put("body", json.text(r.body))
        let answer = reply(o.done().write())
        if answer.is_empty() { fail .Unreachable { detail: "" } }
        host.Response { status: (std.num.parse_u64(answer[0..3]) ?? 0).to_u32(), body: answer[3..].clone() }
    }
}

pub struct App { pool: doc.Pool, session: google.Session, steps: google.Steps }
pub fn start() -> App { App { pool: doc.Pool.new(), session: google.Session.new(), steps: google.Steps {} } }

pub fn open(mut a: App, id: str, tab: Option<str>, tag: u32) { a.session.open(id, tab, tag, mut a.steps) }
pub fn cancel(mut a: App, tag: u32) { a.session.cancel_opening(tag) }
pub fn close(mut a: App, discards: bool) -> bool { a.session.close(discards) }
pub fn select(mut a: App, tab: str) -> bool { a.session.select(tab) }
/// Why the document can't have another name, or nothing.
pub fn rename(mut a: App, id: str, title: str) -> str { match try a.session.rename(id, title, mut a.steps) { .Ok(()) => "", .Err(why) => "$why" } }
pub fn edit(mut a: App, content: str, now: f64) {
    let n = node_of(mut a.pool, content)
    a.session.edit(a.pool, n, now)
}
pub fn discard(mut a: App) { a.session.discard() }
pub fn forget_comments(mut a: App) { a.session.forget_comments() }
pub fn poll(mut a: App, tag: u32, now: f64) { a.session.poll(tag, now, mut a.steps) }
pub fn refresh(mut a: App, is_forced: bool, now: f64) { a.session.refresh(is_forced, now, mut a.steps) }
pub fn save(mut a: App, now: f64) { let _ = a.session.save(mut a.pool, now, mut a.steps) }
pub fn flush(mut a: App, tag: u32, now: f64) { a.session.flush(mut a.pool, tag, now, mut a.steps) }
pub fn save_at(a: App) -> Option<f64> { a.session.save_at() }
pub fn next_poll(a: App) -> f64 { a.session.next_poll() }
pub fn updates(a: App) -> u32 { a.session.updates }

pub fn next_job(mut a: App) -> Option<google.SessionJob> { a.steps.jobs.try_remove(0) }
/// What is over, such as "3 true".
pub fn next_news(mut a: App) -> Option<str> {
    .Some(match a.steps.news.try_remove(0)? {
        .Opened { tag, result } => match result { .Ok(is_open) => "$tag $is_open", .Err(why) => "$tag $why" }
        .Renamed(result) => match result { .Ok(()) => "0 true", .Err(why) => "0 $why" }
        .Flushed { tag, is_saved } => "$tag $is_saved"
        .Polled(tag) => "$tag true"
    })
}
/// Does a piece of work with a token of this name.
pub fn perform(token: str, move job: google.SessionJob) -> google.SessionAnswer needs { std.tasks.Tasks } {
    provide { Line, js.Clock } { google.perform_session(.Some(google.Token.new(token, 9e15)), move job) }
}
pub fn hear(mut a: App, move answer: google.SessionAnswer, now: f64) { a.session.on(mut a.pool, move answer, now, mut a.steps) }

/// The state as the original has it. Content is JSON in a text, so that what stays the same can be found again.
pub fn shown(a: App) -> str {
    let o = json.object()
    if a.session.file is .Some(f) { o.put("file", shown_file(a.pool, f)) }
    if a.session.is_saving { o.put("saving", json.boolean(true)) }
    if a.session.refused is .Some(why) { o.put("error", json.text(match why { .Unsupported => "Unsupported", .Trouble(own) => "$own" })) }
    if a.session.offline is .Some(why) { o.put("offline", json.text("$why")) }
    o.done().write()
}
fn shown_file(p: doc.Pool, f: google.File) -> json.Value {
    let o = json.object()
    o.put("id", json.text(f.document.id))
    o.put("title", json.text(f.document.title))
    o.put("revision", json.text(f.document.revision ?? ""))
    o.put("tabs", json.list([json.text(t.id) for t in f.document.tabs]))
    o.put("tab", json.text(f.tab().id))
    o.put("paragraphs", json.list([json.list([json.number(at.start.to_f64()), json.number(at.end.to_f64())]) for at in f.tab().paragraphs]))
    o.put("content", json.text(p.to_json(f.tab().content).write()))
    o.put("version", json.text(f.access.version))
    o.put("can", json.list([json.boolean(can) for can in [f.access.can_edit, f.access.can_copy, f.access.can_comment, f.access.can_rename]]))
    if f.draft is .Some(n) { o.put("draft", json.text(p.to_json(n).write())) }
    if f.merged is .Some(n) { o.put("merged", json.text(p.to_json(n).write())) }
    if f.has_conflict { o.put("conflict", json.boolean(true)) }
    if f.pending is .Some(w) {
        let (is_confirmed, content) = (w.is_confirmed, p.to_json(w.content).write())
        o.put("pending", json.text("$is_confirmed $content"))
    }
    o.done()
}
pub fn local_content(content: str) -> str {
    let p = doc.Pool.new()
    let n = node_of(mut p, content)
    let copy = google.local_content(mut p, n)
    p.to_json(copy).write()
}
fn node_of(mut p: doc.Pool, text: str) -> doc.Node { p.from_json(json.parse(text) ?? json.null()) ?? p.node(.Title, []) }
`;
export const { fast, checked, folder } = await build(source, ['host', 'json', 'doc', 'google'], { onlyFast: process.env.ONLY === 'fast' });

const MIME = 'application/vnd.google-apps.document';
const STATUS = { expired: 401, limit: 429, denied: 403, missing: 404, conflict: 409, invalid: 400 };
const lines = new Map();
/** Gives a request to the client that the session with this token has, as Google would answer it. */
globalThis.googleReply = async (asked) => {
  const { token, ...request } = JSON.parse(asked);
  return lines.get(token.replace('Bearer ', ''))(request);
};

/** Calls the functions of an original client for the requests that ours makes. */
function serve(client) {
  let refused;
  const call = {
    GET: async (url, id) => {
      if (url.pathname.startsWith('/drive/')) {
        const { version, canEdit, canCopy, canComment, canRename } = await client.metadata(id);
        const capabilities = { canEdit, canModifyContent: canEdit, canCopy, canDownload: canCopy, canComment, canRename };
        return { mimeType: MIME, version, capabilities };
      }
      if (url.searchParams.has('fields')) return { revisionId: await client.revision(id) };
      // Ours asks for less when Google refuses. The original does that in its client.
      if (!url.searchParams.has('commentsViewMode')) throw refused;
      return await client.get(id).catch((error) => {
        refused = error;
        throw error;
      });
    },
    PATCH: async (_url, id, { name }) => {
      await client.rename(id, name);
      return { id };
    },
    POST: async (_url, id, { requests, writeControl: { targetRevisionId, requiredRevisionId } }) => {
      const revision = await client.save(id, targetRevisionId ?? requiredRevisionId, requests, !!targetRevisionId);
      return { documentId: id, writeControl: { requiredRevisionId: revision } };
    },
  };
  return async ({ method, url, body }) => {
    const address = new URL(url);
    const id = address.pathname.split('/').at(-1).replace(':batchUpdate', '');
    try {
      return '200' + JSON.stringify(await call[method](address, id, body && JSON.parse(body)));
    } catch (error) {
      // What isn't an error of Google's is a connection that broke.
      return error instanceof GoogleError ? `${STATUS[error.code] ?? 500}{}` : '';
    }
  };
}

const nodeIn = (text) => schema.nodeFromJSON(JSON.parse(text)).toJSON();
const lower = (name) => name.replace(/^(Trouble|Refusal)\./, '').replace(/^./, (c) => c.toLowerCase());
const message = (name) => (/Unsupported/.test(name) ? libraryErrors.googleUnsupportedEdit : googleErrors[lower(name)]);
let count = 0;

/** The original's class, with the session of one of the two builds inside. */
export const sessionOf = (ours) =>
  class GoogleSession {
    #app = ours.start();
    #token = 's' + count++;
    #tags = 0;
    #waiting = new Map();
    #listeners = new Set();
    #shown = '{}';
    #updates = 0;
    #state = {};
    // Nodes and tabs that were there before, by their JSON, because tests ask whether they are still the same.
    #known = new Map();
    constructor(client) {
      lines.set(this.#token, serve(client));
    }
    snapshot = () => this.#state;
    /** Grows whenever the editor has to take over what the session has. */
    get updates() {
      return ours.updates(this.#app);
    }
    subscribe = (notify) => {
      this.#listeners.add(notify);
      return () => this.#listeners.delete(notify);
    };
    #keep(key, make) {
      if (!this.#known.has(key)) this.#known.set(key, make());
      return this.#known.get(key);
    }
    #node = (text) => text && this.#keep(text, () => nodeIn(text));
    #read(text) {
      const { file, saving, error, offline } = JSON.parse(text);
      const state = { ...(saving && { saving }), ...(error && { error: message(error) }), ...(offline && { offline: message(offline) }) };
      if (!file) return state;
      const { id, title, revision, tabs, tab, paragraphs, content, version, can, draft, merged, conflict, pending } = file;
      const [canEdit, canCopy, canComment, canRename] = can;
      const makeTab = () => ({ id: tab, content: this.#node(content), paragraphs: paragraphs.map(([start, end]) => ({ start, end })) });
      return {
        ...state,
        file: this.#keep(JSON.stringify(file), () => ({
          doc: { id, title, revisionId: revision, tabs },
          tab: this.#keep(JSON.stringify([id, revision, tab, content]), makeTab),
          metadata: { version, canEdit, canCopy, canComment, canRename },
          draft: this.#node(draft),
          merged: this.#node(merged),
          conflict,
          pendingWrite: pending && { confirmed: pending.startsWith('true'), sent: nodeIn(pending.slice(pending.indexOf('{'))) },
        })),
      };
    }

    /**
     * Does what the session asks for, and tells who waits. The promise ends when nothing is left to do. `wasEdited` says that
     * the person did something, even if that changed nothing.
     */
    #settle(wasEdited = false) {
      const jobs = [];
      for (let job; (job = ours.nextJob(this.#app)); ) jobs.push(job);
      const [shown, { updates }] = [ours.shown(this.#app), this];
      if (wasEdited || shown !== this.#shown || updates !== this.#updates) {
        if (shown !== this.#shown) this.#state = this.#read(shown);
        this.#shown = shown;
        this.#updates = updates;
        for (const notify of this.#listeners) notify();
      }
      for (let news; (news = ours.nextNews(this.#app)) !== undefined; ) {
        const [tag, result] = news.split(' ');
        const { resolve, reject } = this.#waiting.get(Number(tag)) ?? {};
        this.#waiting.delete(Number(tag));
        if (/^(true|false)$/.test(result)) resolve?.(result === 'true');
        else reject?.(new GoogleError(lower(result)));
      }
      return Promise.all(
        jobs.map(async (job) => {
          const answer = await ours.perform(this.#token, job);
          ours.hear(this.#app, answer, Date.now());
          await this.#settle();
        })
      );
    }
    /** Waits for the news with a tag of its own, which `act` gets. */
    #wait(act, tag = ++this.#tags) {
      return new Promise((resolve, reject) => {
        this.#waiting.set(tag, { resolve, reject });
        act(tag);
        void this.#settle();
      });
    }

    async open(id, tab, signal) {
      signal?.throwIfAborted();
      const own = ++this.#tags;
      const cancel = () => ours.cancel(this.#app, own);
      signal?.addEventListener('abort', cancel);
      const opened = await this.#wait((tag) => ours.open(this.#app, id, tab, tag), own);
      signal?.removeEventListener('abort', cancel);
      signal?.throwIfAborted();
      return opened;
    }
    close(discard = false) {
      const closed = ours.close(this.#app, discard);
      void this.#settle();
      return closed;
    }
    async rename(id, title) {
      const refused = ours.rename(this.#app, id, title);
      if (refused) throw new GoogleError(lower(refused));
      await this.#wait(() => {}, 0);
    }
    select(tab) {
      const selected = ours.select(this.#app, tab);
      void this.#settle();
      return selected;
    }
    edit(content) {
      const before = JSON.parse(ours.shown(this.#app)).file?.draft;
      ours.edit(this.#app, JSON.stringify(content), Date.now());
      const { draft } = JSON.parse(ours.shown(this.#app)).file ?? {};
      // The test's own object, which may leave out attributes that have a default.
      if (draft && draft !== before) this.#known.set(draft, content);
      void this.#settle(true);
    }
    discard() {
      ours.discard(this.#app);
      void this.#settle();
    }
    invalidateAnchors() {
      ours.forgetComments(this.#app);
    }
    async poll() {
      const now = Date.now();
      await this.#wait((tag) => ours.poll(this.#app, tag, now));
      return ours.nextPoll(this.#app) - now;
    }
    async refresh(force = false) {
      ours.refresh(this.#app, force, Date.now());
      await this.#settle();
    }
    async save() {
      ours.save(this.#app, Date.now());
      await this.#settle();
    }
    flush() {
      return this.#wait((tag) => ours.flush(this.#app, tag, Date.now()));
    }
    autosave() {
      let timer;
      const schedule = () => {
        clearTimeout(timer);
        const at = ours.saveAt(this.#app);
        if (at !== undefined) timer = setTimeout(() => void this.save(), Math.max(0, at - Date.now()));
      };
      const stop = this.subscribe(schedule);
      schedule();
      return () => {
        clearTimeout(timer);
        stop();
      };
    }
  };
export const canEdit = ({ doc, metadata }) => !!doc.revisionId && metadata.canEdit;
/** The original's copy for this machine, when ours is the same. Ours joins texts that stand next to each other. */
export function localTabContent(node) {
  const copy = localCopy(node);
  const joined = schema.node(copy.type, copy.attrs, copy.content.map((child) => schema.nodeFromJSON(child)));
  for (const { localContent } of [fast, checked ?? fast]) assert.deepEqual(nodeIn(localContent(JSON.stringify(node))), joined.toJSON());
  return copy;
}
