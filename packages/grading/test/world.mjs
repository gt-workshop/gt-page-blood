// The part of our test program that keeps a document graded in a made-up world: its time stands still until a question
// says otherwise, and every answer comes when the question wants it.

export const world = `
/// Somebody writes a document, in a world where time and answers wait for the question.
struct World {
    p: doc.Pool
    d: doc.Node
    s: grading.State
    analyzer: grading.Analyzer = grading.Analyzer.new()
    /// What the worker has to do, and whether it broke. Then the page does it at once.
    jobs: Vec<grading.Job> = []
    is_alone: bool = false
    now: u64 = 0
    due: Option<Timer> = .None
    timers: u64 = 0
    ruling: Option<(u32, str)> = .None
    scan: Scan = .{}
    /// The document that the report is about.
    graded: doc.Node
    /// The report before, and what was wrong with the numbers of this one.
    before: Vec<grading.Finding> = []
    was: doc.Node
    trouble: Option<str> = .None
}
@derive(Copy)
struct Timer { at: u64, order: u64 }
/// A service that checks the text once it has been still for two seconds.
struct Scan { is_on: bool = false, is_known: bool = false, due: Option<Timer> = .None, text: Option<str> = .None }

fn state(q: json.Value) -> str fails { json.Bad } {
    let p = doc.Pool.new()
    let d = node_in(q, mut p)?
    let w = World { p, d, graded: d, was: d, s: grading.State.new(settings_in(json.field<json.Value>(q, "settings")?)?) }
    let asks: Vec<grading.Ask> = []
    w.s.open(w.p, w.d, mut asks)
    w.obey(asks)
    let out: Vec<Seen> = []
    for event in json.field<Vec<json.Value>>(q, "events")? {
        w.live(event)?
        out.push(w.seen())
    }
    json.encode(out)
}
fn settings_in(v: json.Value) -> grading.Settings fails { json.Bad } {
    grading.Settings {
        hard: json.field<u32>(v, "hard")?, very_hard: json.field<u32>(v, "veryHard")?, disabled: json.field<Vec<str>>(v, "disabled")?
        rules: [grading.Rule { id: id.clone(), name: id.clone(), description: "", color: "red" } for id in json.field<Vec<str>>(v, "rules")?]
    }
}

fn World.live(mut w: World, event: json.Value) -> () fails { json.Bad } {
    match json.field<str>(event, "do")? {
        "edit" => w.edit(json.field<Vec<json.Value>>(event, "steps")?, json.optional<u64>(event, "mends")?)?
        "wait" => w.wait(json.field<u64>(event, "ms")?)
        "answer" => w.answer()
        "fail" => {
            w.jobs = []
            w.is_alone = true
            w.tell(.Done(.Failed))
        }
        "choose" => w.tell(.Choose(settings_in(json.field<json.Value>(event, "settings")?)?))
        "dismiss" => if w.finding(json.field<u64>(event, "index")?) is .Some(id) { w.tell(.Dismiss(id)) }
        "service" => w.serve(json.field<bool>(event, "on")?)
        "scanned" => if w.scan.text.take() is .Some(text) {
            w.scan.is_known = true
            w.tell(.Tell(grading.Opinion { passages: passages_in(text, 3), waiting: .None }))
        }
        "ruled" => if w.ruling.take() is .Some((id, text)) {
            let answer: Option<grading.Ruling> = if json.field<bool>(event, "works")? { .Some(grading.Ruling { matches: matches_in(text) }) } else { .None }
            w.tell(.Ruled { id, answer })
        }
        kind => fail json.Bad { wanted: "an event, not $kind" }
    }
    while w.is_alone && !w.jobs.is_empty() { w.answer() }
    if !w.s.is_stale { w.graded = w.d }
    w.check_numbers()
}
/// Every finding has a number of its own, and keeps it while the document stays as it is.
fn World.check_numbers(mut w: World) {
    let .Some(report) = w.s.report else { return }
    let known: Set<u32> = Set.new()
    for f in report.findings { if !known.insert(f.id) { w.trouble = .Some("two findings have the number \${f.id}") } }
    if w.was == w.graded {
        for f in report.findings {
            let was = w.before.find_index { b => b.from == f.from && b.to == f.to && b.check == f.check } ?? continue
            if w.before[was].id != f.id { w.trouble = .Some("\${f.check} at \${f.from} was \${w.before[was].id} and is \${f.id}") }
        }
    }
    w.was = w.graded
    w.before = report.findings.clone()
}
fn World.edit(mut w: World, steps: Vec<json.Value>, mends: Option<u64>) -> () fails { json.Bad } {
    let tr = doc.Transaction.new(w.p, w.d)
    for s in steps {
        let step = step_in(s, mut w.p, tr.doc)?
        tr.step(mut w.p, step) ?? fail json.Bad { wanted: "a step that fits" }
    }
    if mends is .Some(i) && w.finding(i) is .Some(id) { w.s.mend(.Some(id)) }
    w.d = tr.doc
    let asks: Vec<grading.Ask> = []
    w.s.edit(w.p, tr, mut asks)
    if w.scan.is_on {
        w.scan.text = .None
        w.scan.due = .Some(w.timer(2000))
    }
    w.obey(asks)
}
fn World.finding(w: World, i: u64) -> Option<u32> {
    let .Some(report) = w.s.report else { return .None }
    if i < report.findings.len() { .Some(report.findings[i].id) } else { .None }
}

fn World.tell(mut w: World, move msg: grading.Msg) {
    let asks: Vec<grading.Ask> = []
    w.s.on(msg, w.p, w.d, mut asks)
    w.obey(asks)
}
fn World.obey(mut w: World, move asks: Vec<grading.Ask>) {
    for ask in move asks {
        match move ask {
            .Do(job) => w.jobs.push(job)
            .Wake(ms) => w.due = .Some(w.timer(ms.to_u64()))
            .Sleep => w.due = .None
            .Rule { id, text } => w.ruling = .Some((id, text))
            .Read => if w.scan.is_on {
                if w.scan.is_known && w.s.text() is .Some(read) {
                    let text = read.text.clone()
                    w.tell(.Tell(grading.Opinion { passages: passages_in(text, 4), waiting: .Some([grading_range(r) for r in passages_in(text, 5)]) }))
                }
                w.start_scan()
            }
        }
    }
}
fn grading_range(p: grading.Passage) -> grader.core.TextRange { .{ start: p.start, end: p.end } }
fn World.timer(mut w: World, ms: u64) -> Timer {
    w.timers += 1
    Timer { at: w.now + ms, order: w.timers }
}
fn World.answer(mut w: World) { if w.jobs.try_remove(0) is .Some(job) { w.tell(.Done(w.analyzer.perform(job))) } }

fn World.wait(mut w: World, ms: u64) {
    let end = w.now + ms
    loop {
        let is_scan = if w.scan.due is .Some(scan) { if w.due is .Some(own) { scan.at < own.at || scan.at == own.at && scan.order < own.order } else { true } } else { false }
        let next = if is_scan { w.scan.due } else { w.due }
        let .Some(timer) = next else { break }
        if timer.at > end { break }
        w.now = timer.at
        if is_scan {
            w.scan.due = .None
            w.start_scan()
        } else {
            w.due = .None
            w.tell(.Due)
        }
    }
    w.now = end
}

fn World.serve(mut w: World, is_on: bool) {
    w.scan = Scan { is_on }
    w.tell(.Ask(if is_on { .Some(grading.Rule { id: "review.passage", name: "", description: "", color: "#ba8453" }) } else { .None }))
    if is_on { w.start_scan() }
}
fn World.start_scan(mut w: World) {
    if w.scan.text is .Some(_) || w.scan.due is .Some(_) { return }
    if w.s.text() is .Some(read) { w.scan.text = .Some(read.text.clone()) }
}
fn is_solid(c: u32) -> bool { c != chars.END && !chars.is_space(c) }
/// Every so many words make a passage, without the space before them.
fn passages_in(text: str, every: u64) -> Vec<grading.Passage> {
    let out: Vec<grading.Passage> = []
    let i: u64 = 0
    while i < text.len() {
        let start = chars.skip(text, i, chars.is_space)
        let end = start
        for _ in 0..every { end = chars.skip(text, chars.skip(text, end, chars.is_space), is_solid) }
        let length = chars.units(text[start..end])
        if length % 3 == 0 && length > 0 { out.push(grading.Passage { start, end, advice: if length % 2 == 0 { .Some("$length") } else { .None } }) }
        i = end
    }
    out
}
/// Words that end in "e", and "we" with what comes after it.
fn matches_in(text: str) -> Vec<grading.Match> {
    let out: Vec<grading.Match> = []
    let i: u64 = 0
    while i < text.len() {
        let start = chars.skip(text, i, chars.is_space)
        let end = chars.skip(text, start, is_solid)
        if end > start && text.byte(end - 1) == 'e' { out.push(grading.Match { check: if chars.units(text[start..end]) % 2 == 0 { "custom.even" } else { "custom.odd" }, start, end }) }
        i = end
    }
    out
}

/// What the page would show now, and what the worker has to do.
fn World.seen(w: World) -> Seen {
    let ruling: Option<str> = if w.ruling is .Some((_, text)) { .Some(text.clone()) } else { .None }
    let scan = w.scan.text.clone()
    let .Some(report) = w.s.report else { return Seen { jobs: w.orders(), marks: [], waiting: w.spans(w.s.waiting), ruling, scan } }
    let marks = [Mark {
        from: w.p.to_units(w.d, m.from)
        to: w.p.to_units(w.d, m.to)
        name: if m.look is .Issue { name, color } { "$name \${color ?? ""}" } else { "" }
        index: report.findings.find_index({ f => f.id == m.number })
    } for m in w.s.marks.all()]
    marks.sort_by { a, b => a.from.cmp(b.from).then(a.to.cmp(b.to)) }
    Seen {
        score: .Some(report.score)
        words: .Some(report.counts.words)
        findings: .Some([w.show_finding(f) for f in report.findings])
        failed: .Some(report.failed.clone())
        service: if report.service is .Some(rule) { .Some(rule.id.clone()) } else { .None }
        trouble: w.trouble.clone()
        marks
        waiting: w.spans(w.s.waiting)
        jobs: w.orders()
        is_stale: w.s.is_stale
        is_about: w.s.is_about(w.d)
        ruling
        scan
    }
}
@derive(json.Json)
struct Seen {
    score: Option<u64> = .None, words: Option<u64> = .None, findings: Option<Vec<Finding>> = .None, failed: Option<Vec<str>> = .None, marks: Vec<Mark>
    service: Option<str> = .None, trouble: Option<str> = .None
    waiting: Option<Vec<Span>> = .None, jobs: Vec<str>, is_stale: bool = true, is_about: bool = false
    /// The texts that the rules and the service look at.
    ruling: Option<str> = .None, scan: Option<str> = .None
}
@derive(json.Json)
struct Mark { from: u64, to: u64, name: str, index: Option<u64> }
@derive(json.Json)
struct Span { from: u64, to: u64 }
@derive(json.Json)
struct Finding { check: str, from: u64, to: u64, text: str, advice: Option<str>, spans: Vec<Span> }

fn World.show_finding(w: World, f: grading.Finding) -> Finding {
    let spans = [w.span(w.graded, s) for s in f.spans]
    let Span { from, to } = w.span(w.graded, grading.Span { from: f.from, to: f.to })
    Finding { check: f.check.clone(), from, to, text: f.text.clone(), advice: f.advice.clone(), spans }
}
fn World.span(w: World, d: doc.Node, s: grading.Span) -> Span { Span { from: w.p.to_units(d, s.from), to: w.p.to_units(d, s.to) } }
fn World.spans(w: World, spans: Option<Vec<grading.Span>>) -> Option<Vec<Span>> {
    let .Some(list) = spans else { return .None }
    .Some([w.span(w.d, s) for s in list])
}
/// The jobs as text.
fn World.orders(w: World) -> Vec<str> {
    [match job {
        .Read(blocks) => "read \${blocks.len()}"
        .Grade { id, text: .Open { text, opaque, .. } } => "open $id \${opaque.len()} $text"
        .Grade { id, text: .All { text, opaque } } => "all $id \${opaque.len()} $text"
        .Grade { id, text: .Edit(e) } => "edit $id \${e.insert}"
        .Try { id, .. } => "try $id"
    } for job in w.jobs]
}
`;
