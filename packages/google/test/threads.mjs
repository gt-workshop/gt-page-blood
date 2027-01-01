// Our comment threads behind the interface of the original's class.
import { build } from '../../../tools/bloodjs/test/build.mjs';
import { connect, LINE, message } from './line.mjs';

const source = String.raw`
${LINE}
pub struct App { threads: google.Threads, steps: google.ThreadsSteps }
pub fn start(id: str) -> App { App { threads: google.Threads.of(google.Threads.new(), id), steps: google.ThreadsSteps {} } }

pub fn compose(mut a: App, draft: str) { a.threads.compose(if draft.is_empty() { .None } else { .Some(draft_of(read(draft))) }) }
pub fn refresh(mut a: App, is_forced: bool, tag: u32, now: f64) { a.threads.refresh(is_forced, tag, now, mut a.steps) }
pub fn post(mut a: App, command: str, now: f64) { a.threads.post(deed_of(read(command)), now, mut a.steps) }

fn read(text: str) -> json.Value { json.parse(text) ?? json.null() }
fn at(v: json.Value, key: str) -> json.Value { v.get(key) ?? json.null() }
fn text_of(v: json.Value, key: str) -> str { at(v, key).as_str() ?? "" }
fn index_of(v: json.Value, key: str) -> u64 { (at(v, key).as_f64() ?? 0.0).to_u64() }
fn target_of(v: json.Value) -> google.PostId { google.PostId { thread: text_of(v, "thread"), reply: at(v, "reply").as_str() } }
fn draft_of(v: json.Value) -> google.Draft {
    let aim: google.Aim = match text_of(v, "kind") {
        "reply" => .Reply(text_of(v, "thread"))
        "edit" => .Edit(target_of(v))
        _ => .Comment { quote: text_of(v, "quote"), place: if v.get("anchor") is .Some(anchor) { .Some(place_of(anchor)) } else { .None } }
    }
    google.Draft { text: text_of(v, "text"), aim }
}
fn place_of(v: json.Value) -> google.CommentPlace {
    let place = at(v, "range")
    let range = google.Range { tab_id: .Some(text_of(place, "tabId")), start_index: index_of(place, "startIndex"), end_index: index_of(place, "endIndex") }
    google.CommentPlace { revision: text_of(v, "revision"), range }
}
fn deed_of(v: json.Value) -> google.Deed {
    match text_of(v, "kind") {
        "delete" => .Delete(target_of(v))
        "resolve" => .Resolve { thread: text_of(v, "thread"), is_resolved: at(v, "resolved").as_bool() == .Some(true) }
        _ => .Write(draft_of(v))
    }
}

pub fn next_job(mut a: App) -> Option<google.ThreadsJob> { a.steps.jobs.try_remove(0) }
/// What is over: "changed", "posted" with the id of a comment, or "polled" with a tag.
pub fn next_news(mut a: App) -> Option<str> {
    .Some(match a.steps.news.try_remove(0)? { .Changed => "changed", .Posted { thread, .. } => "posted $thread", .Polled(tag) => "polled $tag" })
}
pub fn perform(token: str, move job: google.ThreadsJob) -> google.ThreadsAnswer needs { std.tasks.Tasks } {
    provide { Line, js.Clock } { google.perform_threads(.Some(google.Token.new(token, 9e15)), job) }
}
pub fn hear(mut a: App, move answer: google.ThreadsAnswer, now: f64) { a.threads.on(move answer, now, mut a.steps) }

/// The state as the original has it, without the draft's own object.
pub fn shown(a: App) -> str {
    let o = json.object()
    if a.threads.all is .Some(all) { o.put("threads", json.list([shown_thread(t) for t in all])) }
    if a.threads.draft is .Some(d) { o.put("draft", json.text(d.text)) }
    if a.threads.unread is .Some(why) { o.put("readingError", json.text("$why")) }
    if a.threads.unsent is .Some(why) { o.put("writingError", json.text("$why")) }
    o.put("posting", json.boolean(a.threads.posting is .Some(_)))
    o.done().write()
}
fn put_post(mut o: json.Object, p: google.Post) {
    o.put("id", json.text(p.id))
    o.put("text", json.text(p.text))
    o.put("author", json.text(p.author))
    o.put("createdTime", json.text(p.created))
    o.put("mine", json.boolean(p.is_mine))
}
fn shown_thread(t: google.Thread) -> json.Value {
    let o = json.object()
    put_post(mut o, t.post)
    o.put("resolved", json.boolean(t.is_resolved))
    o.put("quote", json.text(t.quote))
    o.put("replies", json.list([shown_post(r) for r in t.replies]))
    o.done()
}
fn shown_post(p: google.Post) -> json.Value {
    let o = json.object()
    put_post(mut o, p)
    o.done()
}
`;
const { fast: ours } = await build(source, ['host', 'json', 'doc', 'google'], {
  onlyFast: true,
});

/** The original's class with our threads inside. There is no checked build of them, because their addresses need `urls.encode`. */
export class GoogleThreads {
  #app;
  #token;
  #changed;
  #tags = 0;
  #waiting = new Map();
  #listeners = new Set();
  #state = {};
  #draft;
  #thread;
  constructor(client, id, anchorsChanged) {
    this.#app = ours.start(id);
    this.#token = connect(client);
    this.#changed = anchorsChanged;
  }
  snapshot = () => this.#state;
  subscribe = (notify) => {
    this.#listeners.add(notify);
    return () => this.#listeners.delete(notify);
  };
  #show() {
    const { draft, readingError, writingError, ...state } = JSON.parse(
      ours.shown(this.#app)
    );
    this.#state = {
      ...state,
      draft: draft === undefined ? undefined : this.#draft,
    };
    if (readingError) this.#state.readingError = message(readingError);
    if (writingError) this.#state.writingError = message(writingError);
    for (const notify of this.#listeners) notify();
  }
  /** Does what the threads ask for, and tells who waits. The promise ends with the jobs that there are now. */
  #settle() {
    const jobs = [];
    for (let job; (job = ours.nextJob(this.#app)); ) jobs.push(job);
    this.#show();
    for (let news; (news = ours.nextNews(this.#app)) !== undefined; ) {
      const [kind, value] = news.split(' ');
      if (kind === 'changed') this.#changed?.();
      else if (kind === 'posted') this.#thread = value;
      else this.#waiting.get(value)?.();
    }
    return Promise.all(
      jobs.map(async (job) => {
        const answer = await ours.perform(this.#token, job);
        ours.hear(this.#app, answer, Date.now());
        void this.#settle();
      })
    );
  }
  compose(draft) {
    if (this.#state.posting) return;
    this.#draft = draft;
    ours.compose(this.#app, JSON.stringify(draft) ?? '');
    void this.#settle();
  }
  async refresh(force = false) {
    await new Promise((resolve) => {
      const tag = ++this.#tags;
      this.#waiting.set(String(tag), resolve);
      ours.refresh(this.#app, force, tag, Date.now());
      void this.#settle();
    });
    // An answer that is there already needs a few steps more here than in the original.
    await new Promise((resolve) => setImmediate(resolve));
  }
  /** The id of the comment once it is posted, or nothing. */
  async post(command) {
    if (this.#state.posting) return;
    this.#thread = undefined;
    ours.post(this.#app, JSON.stringify(command), Date.now());
    const settled = this.#settle();
    // Nobody waits for the reading that comes after it.
    if (this.#state.posting) await settled;
    return this.#thread;
  }
}
