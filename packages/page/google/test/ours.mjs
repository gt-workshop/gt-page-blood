// Our GT Page with Google Docs, on a computer that does what it asks for: everything that it shows around the document that
// is open, and its editor.
import { build } from '../../../../tools/bloodjs/test/build.mjs';
import { Computer, COMPUTER, TOLD } from '../../../google/test/computer.mjs';
import { whole } from '../../../google/test/theirs.mjs';
import { steps } from '../../../grading/test/steps.mjs';
import { PERSON } from '../../test/ours.mjs';
import { inOrder } from './theirs.mjs';

/** The documents that are on the computer. */
const LOCAL = ['a', 'b'];

const source = String.raw`
${COMPUTER}
${TOLD}
${steps}
${PERSON}
/// GT Page once it is loaded and has these documents.
pub fn start(ids: Vec<str>) -> page.State {
    let s = provide { host.Settings.Brief } { page.start(1440.0, false) }
    s.google = page.google.State.start(true)
    s.google.add(page.google.parts())
    s.add_rest(page.parts())
    for id in ids {
        let content = read("{\"type\":\"doc\",\"content\":[{\"type\":\"paragraph\"}]}")
        s.files.shelf.add(library.Entry.of(.{ id: id.clone(), title: id.clone(), content, created_at: 0.0, updated_at: 0.0 }), "")
    }
    s.files.is_ready = true
    s
}

pub fn tell(mut s: page.State, move msg: page.Msg, now: u64) -> view.Commands<page.Msg, page.Job> {
    let c = view.Commands<page.Msg, page.Job>.none()
    s.now = now
    page.on(mut s, move msg, mut c)
    c
}
/// Pastes a link where its text could go too.
pub fn paste(mut s: page.State, text: str, now: u64) -> view.Commands<page.Msg, page.Job> {
    let c = view.Commands<page.Msg, page.Job>.none()
    s.now = now
    let _ = page.links.paste(mut s, text, .Nothing, mut c)
    page.on(mut s, .Nothing, mut c)
    c
}
/// The edit of the document that these steps make.
pub fn edit(mut s: page.State, steps: str) -> page.Msg fails { json.Bad } {
    let was = std.mem.take(mut s.editor.open)
    let .Some(o) = move was else { return .Nothing }
    let tr = o.now.tr()
    for own in json.decode<Vec<json.Value>>(steps)? {
        let step = step_in(own, mut o.pool, tr.doc)?
        tr.step(mut o.pool, step) ?? fail json.Bad { wanted: "a step that fits" }
    }
    s.editor.open = .Some(move o)
    .Editor(.Edit(move tr))
}
pub fn select(s: page.State, anchor: u64, head: u64) -> page.Msg {
    let .Some(o) = s.editor.open else { return .Nothing }
    let tr = o.now.tr()
    tr.set_selection(.Text { anchor, head })
    .Editor(.Edit(move tr))
}
/// The keys that save, which mean nothing without a document of Google Docs.
pub fn save(s: page.State) -> Option<page.Msg> {
    if !s.google.is_open() { return .None }
    match page.google.press(.{ key: "s", held: .{ meta: true } }) { .Take(msg) => .Some(msg), _ => .None }
}
pub fn perform(move job: google.Job) -> page.Msg needs { std.tasks.Tasks } {
    provide { Line, js.Clock, js.Random, Window, Room } { page.google.perform(move job) }
}

/// Each part as the bench of the original has it.
fn shown(mut v: view.View<page.Msg>, s: page.State) {
    let is_open = s.google.is_open()
    part(mut v, "row") { mut v => page.google.row(mut v, s) }
    part(mut v, "menu") { mut v => if is_open { page.google.draw(mut v, s, .Bar) } }
    part(mut v, "actions") { mut v => if is_open { page.google.draw(mut v, s, .Actions) } }
    part(mut v, "feedback") { mut v => page.google.draw(mut v, s, .Notice) }
    part(mut v, "tabs") { mut v => if s.google.tabs() is .Some(t) { v.div("google-tabs") { mut v => page.google.draw_tabs(t, mut v) } } }
    part(mut v, "comments") { mut v => page.google.draw(mut v, s, .Comments) }
    part(mut v, "dialogs") { mut v => page.google.draw(mut v, s, .Dialogs) }
    part(mut v, "link") { mut v => if s.links.now.prompt() is .Some(_) { page.links.feedback(mut v, s) } }
    part(mut v, "discard") { mut v => page.google.draw(mut v, s, .Discard) }
}
fn part(mut v: view.View<page.Msg>, name: str, inside: |mut view.View<page.Msg>| -> ()) {
    v.div("") { mut v =>
        v.attr(.Id, name)
        inside(mut v)
    }
}
/// The place of a button or a field in the tree, by its number among all of them.
fn place_at(t: view.Tree, number: u64) -> Option<u64> {
    let seen = 0u64
    for i in 0..t.nodes.len() {
        if !(t.nodes[i].tag is .Button | .Input | .Textarea) { continue }
        if seen == number { return .Some(i) }
        seen += 1
    }
    .None
}
/// What GT Page hears when somebody presses it, writes this in it or presses a key in it.
pub fn press_at(s: page.State, number: u64) -> Option<page.Msg> {
    let t = tree_of(s)
    let (listener, event) = press_of(t, place_at(t, number)?)?
    .Some(told(s, listener, event))
}
pub fn write_at(s: page.State, number: u64, text: str) -> Option<page.Msg> {
    let t = tree_of(s)
    .Some(told(s, listener_of(t, place_at(t, number)?, .Input)?, .Value(text.clone())))
}
pub fn key_at(s: page.State, number: u64, key: str, is_held: bool) -> Option<page.Msg> {
    let t = tree_of(s)
    .Some(told(s, listener_of(t, place_at(t, number)?, .KeyDown)?, .Key(view.Key { key: key.clone(), held: .{ meta: is_held } })))
}

/// What the editor shows, apart from what JavaScript can read by itself.
pub fn written(s: page.State) -> str {
    let o = told_all(s.google.docs, if s.editor.open is .Some(own) && page.editor.linked.is_shown(s) { own.pool } else { s.google.pool }, s.links.now)
    if s.editor.open is .Some(own) && s.google.is_open() {
        let sets = s.editor.decorations(own)
        o.put("written", own.pool.to_json(own.now.doc))
        o.put("selection", json.list([json.number(own.now.selection.anchor().to_f64()), json.number(own.now.selection.head().to_f64())]))
        o.put("incoming", marked(sets[2]))
        o.put("quoted", marked(sets[3]))
    } else if s.files.entry(s.files.active) is .Some(e) && e.body is .Some(kept) {
        o.put("open", json.text(e.document.title))
        o.put("copied", kept.content.clone())
    }
    o.done().write()
}
fn marked(set: doc.decorations.DecorationSet) -> json.Value {
    json.list([json.list([json.number(m.from.to_f64()), json.number(m.to.to_f64()), json.text(if m.look is .Comment { id } { id } else { "" })]) for m in set.all()])
}
`;
const { fast } = await build(
  source,
  [
    ...['doc', 'doc.decorations', 'google', 'host', 'js', 'json', 'library'],
    ...['page', 'view'],
  ],
  { onlyFast: true }
);

export class OurPage extends Computer {
  #state = fast.start(LOCAL);
  /** What waits until everything before it has happened. */
  #waiting = [];
  /** The kinds of jobs that nobody did, with how often they came. */
  static left = {};
  constructor(drive) {
    super(drive);
    this.tell({ $: 'Files', _0: { $: 'Open', _0: 'a' } });
  }
  tell(msg) {
    if (msg) this.#carryOut(fast.tell(this.#state, msg, Date.now()));
  }
  wake() {
    this.tell('Nothing');
  }

  #carryOut({ now, work, late }) {
    for (const command of now) this.#obey(command);
    for (const job of work) this.#begin(job);
    this.#waiting.push(...late);
    for (let msg; (msg = this.#waiting.shift()) !== undefined; ) this.tell(msg);
  }
  #obey({ $, _0, name = _0, ms, msg }) {
    if ($ === 'Next') this.#waiting.push(_0);
    if ($ === 'Forget') this.forget(name);
    if ($ !== 'After') return;
    const act = () => this.tell(msg);
    if (name === 'google save') this.afterAll(name, ms, act);
    else this.after(name, ms, act);
  }
  #begin({ $, _0, name, job = _0 }) {
    if ($ === 'Stop') return this.stop(_0);
    if (job.$ === 'Google')
      return void this.run(
        name,
        () => fast.perform(job._0._0),
        (msg) => msg._0._0
      );
    const kind = `${job.$ ?? job} ${job._0?.$ ?? ''}`;
    OurPage.left[kind] = (OurPage.left[kind] ?? 0) + 1;
  }

  edit(steps) {
    this.tell(fast.edit(this.#state, JSON.stringify(steps)));
  }
  select(anchor, head) {
    this.tell(fast.select(this.#state, anchor, head));
  }
  paste(link) {
    this.#carryOut(fast.paste(this.#state, link, Date.now()));
  }
  save() {
    this.tell(fast.save(this.#state));
  }
  pressAt(number) {
    this.tell(fast.pressAt(this.#state, number));
  }
  writeAt(number, text) {
    this.tell(fast.writeAt(this.#state, number, text));
  }
  keyAt(number, key, isHeld) {
    this.tell(fast.keyAt(this.#state, number, key, isHeld));
  }
  dismiss() {
    this.tell(fast.dismiss(this.#state));
  }

  /** Closes the menu in the bar because somebody goes elsewhere. */
  leaveMenu() {
    if (this.#state.ui.isOpen)
      this.tell({ $: 'Ui', _0: { $: 'CloseMenu', back: false } });
  }

  get html() {
    const { ui } = this.#state;
    // What was in a menu fades out with it.
    if (!ui.isOpen) ui.menu = '';
    return fast.html(this.#state);
  }
  state() {
    const { content, copied, ...state } = JSON.parse(fast.written(this.#state));
    const history = this.#state.editor.open?.now.history;
    const isCopy = copied && !LOCAL.includes(state.open);
    return {
      ...state,
      ...(content && {
        content: whole(content),
        written: whole(state.written),
        undone: [history.done.events, history.undone.events],
        incoming: inOrder(state.incoming),
        quoted: inOrder(state.quoted),
      }),
      ...(isCopy && { copied: whole(copied) }),
    };
  }
}
