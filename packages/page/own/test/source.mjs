// Ours: GT Page for somebody with rules and an editor of their own, asked with texts in JSON.
import { PERSON } from '../../test/ours.mjs';

export const packages = [
  ...['highlight', 'host', 'library', 'page', 'rules', 'view'],
];

export const source = String.raw`
pub fn answer(q: Vec<str>) -> str {
    match q[0] {
        "life" => json.list(live(json.try_decode<Start>(q[1]) ?? Start {}, json.try_decode<Vec<Step>>(q[2]) ?? [])).write()
        "frame" => json.text(frame_of(json.try_decode<Start>(q[1]) ?? Start {})).write()
        _ => "null"
    }
}

/// What somebody has when they open GT Page.
@derive(json.Json)
struct Start {
    origin: str = "https://gt.page"
    width: f64 = 1440.0
    documents: Vec<library.Document> = []
    active: str = ""
    kept: Kept = Kept {}
    /// The settings of the checks, and those of an earlier version.
    checks: Option<str> = .None
    settings: Option<str> = .None
    /// Nothing when the database can't be opened.
    rules: Option<Vec<json.Value>> = .None
}
/// The editor that a browser keeps, and the one before it.
@derive(json.Json)
struct Kept { local: Option<str> = .None, session: Option<str> = .None }
/// Something that happens.
@derive(json.Json)
struct Step {
    act: str
    text: str = ""
    number: f64 = 0.0
    is_on: bool = false
    /// A list with the one value that this is about, because that can be anything.
    given: Vec<json.Value> = []
    kept: Kept = Kept {}
}
fn Step.value(s: Step) -> json.Value { if s.given.is_empty() { json.null() } else { s.given[0].clone() } }

// The browser.

/// What another tab does with the editors, and when there is no room for anything more.
service Shelf { fn put(kept: Kept); fn fill(is_full: bool) }
struct Stored { kept: Kept, settings: Map<str, str> = Map.new(), is_full: bool = false }
fn stored(kept: Kept) -> std.sync.Mutex<Stored> { std.sync.Mutex.new(Stored { kept: kept.clone() }) }
layer Tab(kept: Kept): library.Editors, host.Settings, Shelf {
    let now: std.sync.Mutex<Stored> = stored(kept)
    fn current() -> Option<str> { std.sync.Mutex.with(now, |mut s: Stored| -> Option<str> { s.kept.local.clone() }) }
    fn previous() -> Option<str> { std.sync.Mutex.with(now, |mut s: Stored| -> Option<str> { s.kept.session.clone() }) }
    fn replace(text: Option<str>) fails { library.NoEditor } {
        let is_kept = std.sync.Mutex.with(now, |mut s: Stored| -> bool {
            if s.is_full && text is .Some(_) { return false }
            s.kept = Kept { local: text.clone() }
            true
        })
        if !is_kept { fail .NotKept }
    }
    fn get(name: str) -> Option<str> { std.sync.Mutex.with(now, |mut s: Stored| -> Option<str> { s.settings.get_cloned(name) }) }
    fn set(name: str, text: str) fails { host.NotKept } {
        let is_kept = std.sync.Mutex.with(now, |mut s: Stored| -> bool {
            // There is always room for this one, as theirs.mjs explains.
            if s.is_full && name != "writing" { return false }
            s.settings.insert(name.clone(), text.clone())
            true
        })
        if !is_kept { fail host.NotKept { detail: "Full" } }
    }
    fn remove(name: str) { std.sync.Mutex.with(now, |mut s: Stored| -> () { let _ = s.settings.remove(name) }) }
    fn put(kept: Kept) { std.sync.Mutex.with(now, |mut s: Stored| -> () { s.kept = kept.clone() }) }
    fn fill(is_full: bool) { std.sync.Mutex.with(now, |mut s: Stored| -> () { s.is_full = is_full }) }
}
layer Database(rows: Option<Vec<json.Value>>): library.Rules {
    fn list() -> Vec<library.Rule> fails { library.NoRules } { if rules_in(rows) is .Some(saved) { library.read_rules(saved)? } else { fail .NoAccess } }
}
fn rules_in(rows: Option<Vec<json.Value>>) -> Option<Vec<json.Value>> { rows.clone() }

// Their life.

struct Life {
    s: page.State
    /// What the frame was told since the last time, and what else happened to it.
    told: Vec<json.Value> = []
    /// The number of the frame that has a port, and of the one before it.
    line: Option<u32> = .None
    last: Option<u32> = .None
    waiting: Vec<Work> = []
}
/// Work that takes a while, and the frame that had a port when it began.
struct Work { line: Option<u32>, job: page.own.Job }

fn live(start: Start, steps: Vec<Step>) -> Vec<json.Value> {
    provide { Tab(start.kept), Database(start.rules), rules.Engine.Told(Map.new()), highlight.Painter.Blank } {
        for (name, text) in [("checks", start.checks.clone()), ("settings", start.settings.clone())] {
            if text is .Some(kept) { let _ = try host.Settings.set(name, kept) }
        }
        let l = open(start)
        let seen = [l.look()]
        for step in steps {
            l.take(step)
            seen.push(l.look())
        }
        seen
    }
}
fn open(start: Start) -> Life needs { host.Settings, library.Editors, library.Rules, rules.Engine, highlight.Painter } {
    let l = Life { s: page.start(start.width, false) }
    l.s.origin = start.origin.clone()
    l.s.own.add(page.own.parts())
    l.s.own.has_browser = true
    l.s.own.is_awaited = true
    let entries = [library.Entry.of(d.clone()) for d in start.documents]
    l.tell(.Files(.Loaded(page.files.Loaded { entries, folders: [], is_ordered: false, active: start.active.clone() })))
    l.tell(.Own(.HasEditor))
    l.tell(.Own(.HasRules))
    l
}

fn Life.tell(mut l: Life, move msg: page.Msg) needs { host.Settings, library.Editors, library.Rules, rules.Engine, highlight.Painter } {
    let next: Vec<page.Msg> = [msg]
    while next.try_remove(0) is .Some(now) {
        let c = view.Commands<page.Msg, page.Job>.none()
        page.on(mut l.s, move now, mut c)
        for command in move c.now {
            match move command {
                .Next(more) => next.push(more)
                .FocusStill(name) => if name == page.own.FRAME { l.told.push(json.text("focus")) }
                _ => ()
            }
        }
        for work in move c.work {
            let job: page.Job = match move work { .Run(job) => job, .RunAs { job, .. } => job, .Stop(_) => .Reload }
            if l.work_on(move job) is .Some(more) { next.push(more) }
        }
    }
}
fn Life.work_on(mut l: Life, move job: page.Job) -> Option<page.Msg> needs { host.Settings, library.Editors, library.Rules, rules.Engine, highlight.Painter } {
    match move job {
        .Keep { name, text, problem } => {
            if (try host.Settings.set(name, text)) is .Err(_) && !problem.is_empty() { .Some(.Warn(problem)) } else { .None }
        }
        .Own(.Frame(.Connect(number))) => {
            l.told.push(json.text("connect"))
            l.line = .Some(number)
            .None
        }
        .Own(.Frame(.Post(message))) => {
            l.told.push(shown_message(message))
            .None
        }
        .Own(.Frame(.Close)) => {
            if l.line is .Some(_) {
                l.told.push(json.text("close"))
                l.last = l.line
            }
            l.line = .None
            .None
        }
        .Own(own) => {
            if own is .Run { .. } | .Color { .. } | .ReadRules {
                l.waiting.push(Work { line: l.line, job: own })
                return .None
            }
            .Some(page.own.perform(own))
        }
        _ => .None
    }
}
/// Nobody went to a heading in a message without one. JSON has no word for that.
fn shown_message(m: json.Value) -> json.Value {
    if !m.has("jump") || m.get("jump") is .Some(_) { return m.clone() }
    let o = json.object()
    for (key, value) in m.entries() { o.put(key, if key == "jump" { json.text("nowhere") } else { value.clone() }) }
    o.done()
}

fn Life.take(mut l: Life, step: Step) needs { host.Settings, library.Editors, Shelf, library.Rules, rules.Engine, highlight.Painter } {
    let active = l.s.files.active.clone()
    match step.act {
        "load" => if l.s.own.is_framed() { l.tell(.Own(.Frame(.Loaded))) }
        "say" => if (if step.is_on { l.last } else { l.line }) is .Some(frame) {
            if page.own.read(step.value()) is .Some(said) { l.tell(.Own(.Frame(.Said { frame, said }))) }
        }
        "key" => if l.s.own.is_framed() { l.tell(.Own(.Frame(.SelectAll))) }
        "rules" => if l.next_work({ job => job is .ReadRules }) is .Some(work) {
            let msg = page.own.perform(move work.job)
            l.tell(move msg)
        }
        "rule" => l.answer_rules(step)
        "colors" => if l.next_work({ job => job is .Color { .. } }) is .Some(work) && work.job is .Color { frame, .. } {
            l.tell(.Own(.Frame(.Colored { frame: frame, colors: if step.is_on { colors_in(step.value()) } else { [] } })))
        }
        "rename" => {
            l.tell(.Files(.Rename(active)))
            l.tell(.Files(.Dialog(.Type(step.text.clone()))))
            l.tell(.Files(.Dialog(.Submit)))
        }
        "restore" => {
            let version = library.Document { id: active.clone(), title: step.text.clone(), content: step.value(), created_at: 0.0, updated_at: 0.0 }
            l.tell(.Files(.Dialog(.Restored { id: active, version })))
        }
        "theme" => l.tell(.Frame(.ToggleTheme))
        "notes" => l.tell(.Frame(.Toggle(.Writing)))
        "resize" => l.tell(.Frame(.Resized(step.number)))
        "jump" => l.tell(.Files(.Jump(step.number.to_u64())))
        "open" => l.tell(.Files(.Open(step.text.clone())))
        "press" => if press_in(l.s, step.text, step.value().as_str() ?? "") is .Some(msg) { l.tell(move msg) }
        "tab" => Shelf.put(step.kept)
        "room" => Shelf.fill(step.is_on)
        _ => ()
    }
}
/// The work of this kind that waits for the longest time.
fn Life.next_work(mut l: Life, is_it: |page.own.Job| -> bool) -> Option<Work> {
    let at = l.waiting.find_index({ w => is_it(w.job) })?
    l.waiting.try_remove(at)
}
/// Answers about the rule that the editor in the frame waits for. Nobody waits for those of other frames any more.
fn Life.answer_rules(mut l: Life, step: Step) needs { host.Settings, library.Editors, library.Rules, rules.Engine, highlight.Painter } {
    while l.next_work({ job => job is .Run { .. } }) is .Some(work) {
        if !(work.job is .Run { .. }) { return }
        let is_wanted = work.line is .Some(frame) && l.line == .Some(frame)
        let .Run { run, source, .. } = move work.job else { return }
        if !is_wanted {
            l.tell(.Own(.Ran { run, answer: .Ok([]) }))
            continue
        }
        l.told.push(json.text("ran $source"))
        l.tell(.Own(.Ran { run, answer: if step.text.is_empty() { .Ok(spans_in(step.value())) } else { .Err(.Limit) } }))
        return
    }
}
fn spans_in(v: json.Value) -> Vec<rules.Span> { [rules.Span { start: number_in(s, 0), end: number_in(s, 1) } for s in v.items()] }
fn colors_in(v: json.Value) -> Vec<Vec<highlight.Range>> {
    [[highlight.Range { from: number_in(r, 0), to: number_in(r, 1), color: number_in(r, 2).to_u32() } for r in block.items()] for block in v.items()]
}
fn number_in(v: json.Value, at: u64) -> u64 { (v.items()[at].as_f64() ?? 0.0).to_u64() }

// What there is to see.

fn Life.look(mut l: Life) -> json.Value needs { host.Settings, library.Editors } {
    let o = json.object()
    o.put("told", json.list(std.mem.take(mut l.told)))
    o.put("is_framed", json.boolean(l.s.own.is_framed()))
    o.put("menu", texts_of(buttons_in(l.s, "their-menu")))
    o.put("warning", texts_of(warning_of(l.s)))
    if l.s.files.entry(l.s.files.active) is .Some(e) && e.whole() is .Some(d) {
        o.put("title", json.text(d.title))
        o.put("content", d.content.clone())
        o.put("is_pushed", json.boolean(d.github_dirty != .Some(true)))
    }
    let now = l.s.editor.writing.checks.settings
    o.put("checks", json.list([json.number(now.hard.to_f64()), json.number(now.very_hard.to_f64()), texts_of(now.disabled), texts_of([r.id.clone() for r in now.rules])]))
    o.put("has_notes", json.boolean(l.s.frame.writing.is_open))
    o.put("width", json.number(l.s.frame.width(.Writing)))
    o.put("settings", json.list([maybe(host.Settings.get(name)) for name in ["checks", "settings", "writing", "writing-width"]]))
    o.put("kept", json.list([maybe(library.Editors.current()), maybe(library.Editors.previous())]))
    o.done()
}
fn maybe(text: Option<str>) -> json.Value { if text is .Some(t) { json.text(t) } else { json.null() } }
fn texts_of(list: [str]) -> json.Value { json.list([json.text(text) for text in list]) }

fn shown(mut v: view.View<page.Msg>, s: page.State) {
    v.div("their-menu") { mut v => page.own.draw(mut v, s, .Menu) }
    page.draw(s, mut v)
}
/// The places of the element with this class and of all that is in it.
fn part_of(t: view.Tree, class: str) -> (u64, u64) {
    for i in 0..t.nodes.len() { if t.nodes[i].class == class { return (i, t.nodes[i].end.to_u64()) } }
    (0, 0)
}
fn buttons_in(s: page.State, class: str) -> Vec<str> {
    let t = tree_of(s)
    let (from, end) = part_of(t, class)
    [name_of(t, at) for at in from..end if press_of(t, at) is .Some(_)]
}
fn press_in(s: page.State, class: str, name: str) -> Option<page.Msg> {
    let t = tree_of(s)
    let (from, end) = part_of(t, class)
    for at in from..end { if press_of(t, at) is .Some((listener, event)) && name_of(t, at) == name { return .Some(told(s, listener, event)) } }
    .None
}
/// What the warning says, and its buttons.
fn warning_of(s: page.State) -> Vec<str> {
    let t = tree_of(s)
    let (from, end) = part_of(t, "warning")
    if from == end { [] } else { [text_in(t, from)] }
}
/// The frame as HTML.
fn frame_of(start: Start) -> str {
    provide { Tab(start.kept), Database(start.rules), rules.Engine.Told(Map.new()), highlight.Painter.Blank } {
        let s = open(start).s
        view.draw<page.Msg>({ mut v => page.own.draw(mut v, s, .Page) }).to_html()
    }
}
${PERSON}`;
