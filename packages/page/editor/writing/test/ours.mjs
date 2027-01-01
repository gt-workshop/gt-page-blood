// Ours with the same document: the whole page, and a small shell around it that does what it asks for.
import { build } from '../../../../../tools/bloodjs/test/build.mjs';
import { PERSON } from '../../../test/ours.mjs';
import { WORK_MS } from './theirs.mjs';

const { fast } = await build(
  `
pub fn start(has_chatgpt: bool) -> page.State {
    provide { host.Settings.Brief, chatgpt.Memory.Brief, pangram.Memory.Brief } {
        // It remembers that somebody is connected.
        if has_chatgpt { host.Settings.set("chatgpt", "active:x") ?? () }
        let s = page.start(1440.0, false)
        if has_chatgpt { page.connections.add(mut s, "x") }
        s
    }
}
pub fn begin() -> page.Msg { .Start }
pub fn on(mut s: page.State, now: u64, move msg: page.Msg) -> view.Commands<page.Msg, page.Job> {
    let c = view.Commands<page.Msg, page.Job>.none()
    s.now = now
    page.on(mut s, move msg, mut c)
    c
}
pub fn grader() -> grading.Analyzer { grading.Analyzer.new() }
pub fn grade(mut a: grading.Analyzer, move job: grading.Job) -> page.Msg { page.editor.writing.graded(a.perform(job)) }

pub fn loaded(content: str) -> page.Msg {
    let value = json.parse(content) ?? json.null()
    let document = library.Document { id: "a", title: "", content: value, created_at: 0.0, updated_at: 0.0 }
    .Files(.Loaded(page.files.Loaded { entries: [library.Entry.of(document)], folders: [], is_ordered: true, active: "a" }))
}
/// What comes of the work for ChatGPT.
pub fn opened(profile: str) -> page.Msg {
    .Chatgpt(.Done(.Opened { profile: try chatgpt.Profile.read(profile), fixes: chatgpt.Cache {}, notice: .None }))
}
pub fn listed(reader: chatgpt.Reader) -> page.Msg {
    let models: Vec<chatgpt.Model> = [chatgpt.Model { id: "gpt-6.2-sol", name: "GPT-6.2-Sol", is_default: true }]
    .Chatgpt(.Done(.Listed { reader, token: "access", models: .Ok(models) }))
}
pub fn kept() -> page.Msg { .Chatgpt(.Done(.Kept)) }
pub fn says(why: chatgpt.Trouble) -> str { why.problem().text() }
pub fn suggested(id: u32, replies: Vec<chatgpt.Reply>) -> page.Msg {
    .Chatgpt(.Done(.Suggested { id, token: "access", replies: .Ok(replies.clone()) }))
}
pub fn offline(id: u32) -> page.Msg { .Chatgpt(.Done(.Suggested { id, token: "access", replies: .Err(.Connection) })) }

/// An edit that the view of the document would send.
pub fn edit(mut s: page.State, kind: str, from: u64, to: u64, text: str) -> Option<page.Msg> {
    let was = s.editor.open.take()
    let .Some(o) = move was else { return .None }
    let found = change(o.now, mut o.pool, kind, from, to, text)
    s.editor.open = .Some(move o)
    let .Some(tr) = move found else { return .None }
    .Some(.Editor(.Edit(move tr)))
}
fn change(now: doc.State, mut p: doc.Pool, kind: str, from: u64, to: u64, text: str) -> Option<doc.Transaction> {
    now.edit { mut tr =>
        match kind {
            "type" => try tr.insert_text_at(mut p, text, from, to)
            "erase" => try tr.delete(mut p, from, to)
            "split" => try tr.split(mut p, from)
            "strong" => try tr.add_mark(mut p, from, to, .Strong)
            _ => try tr.add_mark(mut p, from, to, .Code)
        }
    }
}
pub struct Mark { from: u64, to: u64, name: str, number: u32, note: Option<u64> }
/// The marks in the document, each with its check and the place of its finding among the notes.
pub fn marks(s: page.State) -> Vec<Mark> {
    let checks: view grading.State = s.editor.writing.checks
    let .Some(report) = checks.report else { return [] }
    [Mark {
        from: d.from
        to: d.to
        name: if d.look is .Issue { name, .. } { name.clone() } else { "" }
        number: d.number
        note: report.findings.find_index { f => f.id == d.number }
    } for d in checks.marks.all()]
}
pub fn click(s: page.State, at: Option<Mark>) -> page.Msg {
    .Editor(.Notes(.Press(if at is .Some(m) { .Some(s.editor.writing.checks.finding_at(m.from, m.number)) } else { .None })))
}
pub fn content(s: page.State) -> str { if s.editor.open is .Some(o) { o.pool.to_json(o.now.doc).write() } else { "" } }
pub fn selection(s: page.State) -> Vec<u64> { if s.editor.open is .Some(o) { [o.now.selection.from(), o.now.selection.to()] } else { [] } }

fn shown(mut v: view.View<page.Msg>, s: page.State) { page.draw(s, mut v) }
${PERSON}
/// What can be pressed in the element with this class.
pub fn controls_in(s: page.State, class: str) -> Vec<str> {
    let t = tree_of(s)
    [name_of(t, at) for at in pressed_in(t, class)]
}
pub fn press_in(s: page.State, class: str, index: u64) -> page.Msg {
    let t = tree_of(s)
    let .Some((listener, event)) = press_of(t, pressed_in(t, class)[index]) else { return .Nothing }
    told(s, listener, event)
}
fn pressed_in(t: view.Tree, class: str) -> Vec<u64> {
    let from = t.nodes.find_index { n => n.class == class } ?? return []
    [at for at in from..t.nodes[from].end.to_u64() if press_of(t, at) is .Some(_)]
}
pub fn slide(s: page.State, index: u64, grade: u32) -> page.Msg {
    let t = tree_of(s)
    let handles = [at for at in 0..t.nodes.len() if t.attr(at.to_u32(), .Type) == .Some("range")]
    told(s, listener_of(t, handles[index], .Input) ?? return .Nothing, .Value("$grade"))
}
pub fn close_popup(s: page.State) -> page.Msg {
    let t = tree_of(s)
    let popup = t.nodes.find_index { n => n.class == "writing" } ?? return .Nothing
    told(s, listener_of(t, popup, .Toggle) ?? return .Nothing, .On(false))
}`,
  [
    'chatgpt',
    'doc',
    'grading',
    'host',
    'json',
    'library',
    'page',
    'pangram',
    'view',
  ],
  { onlyFast: true }
);

/** What a person reads when ChatGPT can't be reached, and when it takes too long. */
export const OFFLINE = fast.says('Connection');
export const STOPPED = fast.says('Stopped');
const client = { clientId: 'oaiapp_example', subject: 'abc', email: null };
const PROFILE = JSON.stringify({
  hostId: 'urn:uuid:1',
  account: client,
  registering: null,
  reconsent: false,
  active: {
    ...client,
    idToken: 'id',
    accessToken: 'access',
    refreshToken: null,
    expiresAt: Number.MAX_SAFE_INTEGER,
    scopes: ['resource.invoke', 'chatgpt.tokens.use.direct'],
  },
  model: '',
  enabled: true,
  cacheKey: '',
});

export class Ours {
  #state;
  #grader = fast.grader();
  #timers = new Map();
  #marks = [];
  #request;
  constructor(content, hasChatGPT) {
    this.#state = fast.start(hasChatGPT);
    this.#tell(fast.begin());
    this.#tell(fast.loaded(JSON.stringify(content)));
    if (hasChatGPT) this.#tell(fast.opened(PROFILE));
  }
  close() {
    for (const timer of this.#timers.values()) clearTimeout(timer);
    this.#timers.clear();
  }

  #tell(msg) {
    const waiting = [msg];
    while (waiting.length) {
      const asked = fast.on(this.#state, Date.now(), waiting.shift());
      for (const command of asked.now) this.#obey(command, waiting);
      for (const work of asked.work) this.#begin(work);
      waiting.push(...asked.late);
    }
  }
  #obey({ $, _0, name = _0, ms, msg }, waiting) {
    if ($ === 'Next') waiting.push(_0);
    if ($ !== 'After' && $ !== 'Forget') return;
    clearTimeout(this.#timers.get(name));
    const ring = () => this.#tell(msg);
    if ($ === 'After') this.#timers.set(name, setTimeout(ring, ms));
  }
  #begin({ $, _0, job = _0 }) {
    if ($ === 'Stop' && _0 === 'chatgpt fixes') this.#request = undefined;
    if (job.$ === 'Grade') this.#grade(job._0);
    if (job.$ === 'Account') this.#ask(job._0._0);
  }
  #grade(job) {
    const answer = () => this.#tell(fast.grade(this.#grader, job));
    // The original tries drafts on the page, which takes it no time here.
    if (job.$ === 'Try') queueMicrotask(answer);
    else setTimeout(answer, WORK_MS);
  }
  #ask(job) {
    const answer = (msg) => queueMicrotask(() => this.#tell(msg));
    if (job.$ === 'List') answer(fast.listed(job.reader));
    if (job.$ === 'Keep') answer(fast.kept());
    if (job.$ === 'Suggest') this.#request = job;
  }
  /** What ChatGPT is asked now. */
  asked = () => this.#request?.questions;
  /** It answers that, or can't be reached. */
  answer(replies) {
    const { id } = this.#request;
    this.#request = undefined;
    this.#tell(replies ? fast.suggested(id, replies) : fast.offline(id));
  }

  edit({ kind, from = 0, to = from, text = '', mark = kind }) {
    if (kind === 'undo' || kind === 'redo') {
      const tool = kind === 'undo' ? 'Undo' : 'Redo';
      return this.#tell({ $: 'Editor', _0: { $: 'Tool', _0: tool } });
    }
    const msg = fast.edit(this.#state, mark, from, to, text);
    if (msg) this.#tell(msg);
  }
  /** The marks in the document, each with the place of its finding among the notes. */
  marks() {
    this.#marks = fast
      .marks(this.#state)
      .sort((a, b) => a.from - b.from || a.to - b.to || a.note - b.note);
    return this.#marks.map(({ from, to, name, note }) => ({
      from,
      to,
      name,
      note,
    }));
  }
  /** Clicks on the mark with this place among them, or beside all marks. */
  click = (index) => this.#tell(fast.click(this.#state, this.#marks[index]));
  state = () => ({
    doc: JSON.parse(fast.content(this.#state)),
    selection: fast.selection(this.#state),
  });

  html = () => fast.html(this.#state);
  controls = (name) => fast.controlsIn(this.#state, name);
  press = (name, index) => this.#tell(fast.pressIn(this.#state, name, index));
  slide = (index, grade) => this.#tell(fast.slide(this.#state, index, grade));
  closePopup = () => this.#tell(fast.closePopup(this.#state));
}
