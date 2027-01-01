// Measures what grading costs beside the original: the first grade of a document, and one letter that somebody types into it.
//
//   node packages/grading/test/bench.mjs                    1,000, 10,000 and 100,000 words
//   node packages/grading/test/bench.mjs 10000 --runs 9     this size, as often as you like
//
// Times are in ms. "before" is what has to be done before the letter can be painted, "page" is all that the thread of the
// page does, with that, and "worker" what goes on beside it. In JavaScript that includes the messages between the two. Only
// computing counts, not waiting for other programs. Each run has a process of its own, and the middle one counts, as does the
// middle one of the letters. The original prepares its word lists while its code loads, which isn't in its first grade here
// and takes 10 to 14 ms. Ours does that in the first grade.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mock } from 'node:test';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { deserialize, serialize } from 'node:v8';

const SENTENCES = [
  (n) => `The team recorded sample ${n} before the next morning meeting.`,
  (n) => `Room ${n} has two windows and a door to the garden.`,
  (n) => `The report on room ${n} was quickly reviewed by the committee.`,
  (n) => `We met the neighbors of house ${n} at the station.`,
  (n) => `She walked to shop ${n} and bought bread for dinner.`,
];
const LETTERS = ' Then they carefully wrote all of it down.'.repeat(2);
/** So many letters come before those that count. */
const WARM = 20;

/** A document of so many words, and the place in the middle of it where somebody writes. */
function documentOf(words) {
  const count = Math.round(words / 52);
  const lines = Array.from({ length: count }, (_, i) =>
    SENTENCES.map((sentence, k) => sentence(100000 + i * 5 + k)).join(' ')
  );
  const middle = count >> 1;
  const before = lines.slice(0, middle).reduce((n, l) => n + l.length + 2, 0);
  const content = {
    type: 'doc',
    content: lines.map((text) => ({
      type: 'paragraph',
      content: [{ type: 'text', text }],
    })),
  };
  return { content, at: before + 1 + lines[middle].indexOf('. ') + 1 };
}

const rounded = (ms) => (ms < 100 ? Number(ms.toPrecision(2)) : Math.round(ms));
const median = (list) => list.toSorted((a, b) => a - b)[list.length >> 1];
/** The middle one of each number, from many of them by name. */
const medians = (all) =>
  Object.fromEntries(
    Object.keys(all[0]).map((name) => [
      name,
      median(all.map((one) => one[name])),
    ])
  );

/** Takes the time of what the page and the worker do. */
class Watch {
  times = { before: 0, page: 0, worker: 0 };
  time(who, act) {
    const start = process.threadCpuUsage();
    const result = act();
    const { user, system } = process.threadCpuUsage(start);
    this.times[who] += (user + system) / 1000;
    return result;
  }
  /** Hands something from one to the other. */
  send(from, to, value) {
    const bytes = this.time(from, () => serialize(value));
    return this.time(to, () => deserialize(bytes));
  }
  get result() {
    const { before, page, worker } = this.times;
    return { before, page: before + page, worker, all: before + page + worker };
  }
}

/** Lets a version open a document and then type into it. */
function measure({ open, type, work }, at) {
  const first = new Watch();
  first.time('page', open);
  work(first);
  const letters = [...LETTERS].map((letter, i) => {
    const watch = new Watch();
    type(letter, at + i, watch);
    work(watch);
    return watch.result;
  });
  return { first: first.result, letter: medians(letters.slice(WARM)) };
}

// The two versions in JavaScript.

async function original({ content, at }) {
  const { createAnalyzer, grading, schema, state } =
    await import('./original.mjs');
  mock.timers.enable({ apis: ['setTimeout'] });
  const jobs = [];
  globalThis.Worker = class {
    constructor() {
      worker = this;
    }
    postMessage(job) {
      jobs.push(job);
    }
  };
  let worker;
  let report;
  const answers = [];
  const analyzer = createAnalyzer((answer) => answers.push(answer));
  const plugin = grading.createGradingPlugin(
    { target: { hard: 10, veryHard: 14 }, disabled: ['english.adverb'] },
    (found) => (report = found)
  );
  const doc = schema.nodeFromJSON(content);
  const view = {
    state: state.EditorState.create({ doc, plugins: [plugin] }),
    dispatch(tr) {
      const before = view.state;
      view.state = before.apply(tr);
      mounted.update(view, before);
    },
  };
  let mounted;
  const times = measure(
    {
      open: () => (mounted = plugin.spec.view(view)),
      type(letter, pos, watch) {
        const tr = view.state.tr.insertText(letter, pos);
        watch.time('before', () => view.dispatch(tr));
      },
      work(watch) {
        watch.time('page', () => mock.timers.tick(130));
        const job = watch.send('page', 'worker', jobs.pop());
        watch.time('worker', () => analyzer.update(job));
        const answer = watch.send('worker', 'page', answers.pop());
        watch.time('page', () => worker.onmessage({ data: answer }));
      },
    },
    at
  );
  const { score, issues } = report;
  const marks = plugin.getState(view.state).decorations.find().length;
  return { ...times, seen: `${score} ${issues.length} ${marks}` };
}

const SOURCE = `
/// Somebody writes a document, and the bench says when everything happens.
pub struct Bench { p: doc.Pool, d: doc.Node, s: grading.State }
pub fn start(content: str) -> Bench {
    let p = doc.Pool.new()
    let value = json.parse(content) ?? json.null()
    let d = p.from_json(value) ?? p.node(.Doc(.Page), [])
    Bench { p, d, s: grading.State.new(.{}) }
}
pub fn worker() -> grading.Analyzer { grading.Analyzer.new() }
pub fn open(mut b: Bench) {
    let asks: Vec<grading.Ask> = []
    b.s.open(b.p, b.d, mut asks)
}
pub fn letter(mut b: Bench, text: str, at: u64) -> doc.Transaction {
    let tr = doc.Transaction.new(b.p, b.d)
    tr.insert_text_at(mut b.p, text, at, at) ?? ()
    tr
}
pub fn edit(mut b: Bench, tr: doc.Transaction) {
    b.d = tr.doc
    let asks: Vec<grading.Ask> = []
    b.s.edit(b.p, tr, mut asks)
}
/// Time is over, and there is a job.
pub fn due(mut b: Bench) -> Option<grading.Job> {
    let asks: Vec<grading.Ask> = []
    b.s.on(.Due, b.p, b.d, mut asks)
    for ask in move asks { if move ask is .Do(job) { return .Some(job) } }
    .None
}
pub fn perform(mut a: grading.Analyzer, move job: grading.Job) -> grading.Done { a.perform(move job) }
pub fn done(mut b: Bench, move found: grading.Done) {
    let asks: Vec<grading.Ask> = []
    b.s.on(.Done(move found), b.p, b.d, mut asks)
}
pub fn seen(b: Bench) -> str {
    let .Some(report) = b.s.report else { return "" }
    "\${report.score} \${report.findings.len()} \${b.s.marks.all().len()}"
}`;
const USES = ['doc', 'doc.decorations', 'grading', 'json'];

async function ours({ content, at }) {
  const { build } = await import('../../../tools/bloodjs/test/build.mjs');
  const { fast } = await build(SOURCE, USES, { onlyFast: true });
  const bench = fast.start(JSON.stringify(content));
  const worker = fast.worker();
  const times = measure(
    {
      open: () => fast.open(bench),
      type(letter, pos, watch) {
        const tr = fast.letter(bench, letter, pos);
        watch.time('before', () => fast.edit(bench, tr));
      },
      work(watch) {
        const asked = watch.time('page', () => fast.due(bench));
        const job = watch.send('page', 'worker', asked);
        const found = watch.time('worker', () => fast.perform(worker, job));
        const answer = watch.send('worker', 'page', found);
        watch.time('page', () => fast.done(bench, answer));
      },
    },
    at
  );
  return { ...times, seen: fast.seen(bench) };
}

// Ours as a native program. Its threads hand values over as they are.

const NATIVE = `${SOURCE}
@derive(json.Json)
struct Times { before: f64, page: f64, worker: f64, all: f64 }
@derive(json.Json)
struct Result { first: Times, letter: Times, seen: str }

@repr(C) @derive(Copy)
struct Span { seconds: i64, rest: i64 }
extern service System {
    fn clock(kind: i32, mut span: Span) -> i32 = "clock_gettime"
}
/// For how long this thread has been computing, in nanoseconds.
priv fn now() -> u64 needs { System } {
    let span = Span { seconds: 0, rest: 0 }
    let _ = System.clock(${process.platform === 'darwin' ? 16 : 3}, mut span)
    span.seconds.to_u64() * 1000000000 + span.rest.to_u64()
}

priv fn ms(from: u64, to: u64) -> f64 { (to - from).to_f64() / 1000000.0 }
/// Does what is to be done now, after \`before\`.
priv fn work(mut b: Bench, mut a: grading.Analyzer, before: f64) -> Times needs { System } {
    let t0 = now()
    let job = due(mut b)
    let t1 = now()
    let found: Option<grading.Done> = if move job is .Some(own) { .Some(a.perform(move own)) } else { .None }
    let t2 = now()
    if move found is .Some(own) { done(mut b, move own) }
    let t3 = now()
    let page = before + ms(t0, t1) + ms(t2, t3)
    Times { before, page, worker: ms(t1, t2), all: page + ms(t1, t2) }
}
priv fn median(all: Vec<Times>, of: |Times| -> f64) -> f64 {
    let list = [of(t) for t in all]
    list.sort_by { a, b => if a < b { .Less } else if a > b { .Greater } else { .Equal } }
    list[list.len() / 2]
}
/// The question is where to write, the letters, and the document.
pub fn answer(question: str) -> str needs { System } {
    let parts = question.split("\\u{1}")
    let at = std.num.parse_u64(parts[0]) ?? 0
    let b = start(parts[2])
    let a = worker()
    let t0 = now()
    open(mut b)
    let t1 = now()
    let first = work(mut b, mut a, ms(t0, t1))
    let letters: Vec<Times> = []
    for i in 0..parts[1].len() {
        let tr = letter(mut b, parts[1][i..i + 1].clone(), at + i)
        let from = now()
        edit(mut b, tr)
        let to = now()
        let times = work(mut b, mut a, ms(from, to))
        if i >= ${WARM} { letters.push(times) }
    }
    json.encode(Result {
        first: Times { before: 0.0, ..first }
        letter: .{ before: median(letters, { t => t.before }), page: median(letters, { t => t.page }), worker: median(letters, { t => t.worker }), all: median(letters, { t => t.all }) }
        seen: seen(b)
    })
}`;
async function native({ content, at }) {
  const { native } = await import('../../../tools/bloodjs/test/native.mjs');
  const ask = native(NATIVE, USES, ['--release']);
  const [answer] = ask([`${at}\u{1}${LETTERS}\u{1}${JSON.stringify(content)}`]);
  return JSON.parse(answer);
}

const VERSIONS = { original, ours, native };
const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { runs: { type: 'string', default: '5' }, one: { type: 'string' } },
});
if (values.one) {
  const times = await VERSIONS[values.one](documentOf(Number(positionals[0])));
  console.log(`RESULT${JSON.stringify(times)}`);
} else {
  const sizes = positionals.length ? positionals : ['1000', '10000', '100000'];
  for (const words of sizes) {
    console.log(`\n${Number(words).toLocaleString('en-US')} words`);
    const seen = new Set();
    for (const name of Object.keys(VERSIONS)) {
      const runs = Array.from({ length: Number(values.runs) }, () => {
        const said = execFileSync(
          process.execPath,
          [fileURLToPath(import.meta.url), words, '--one', name],
          { encoding: 'utf8', maxBuffer: 1 << 26 }
        );
        return JSON.parse(/RESULT(.*)/.exec(said)[1]);
      });
      for (const run of runs) seen.add(run.seen);
      const inWords = (times) =>
        Object.entries(times)
          .map(([what, ms]) => `${what} ${rounded(ms)}`)
          .join(', ');
      const { first, letter } = {
        first: medians(runs.map((run) => run.first)),
        letter: medians(runs.map((run) => run.letter)),
      };
      delete first.before;
      console.log(`  ${name}`);
      console.log(`    first grade  ${inWords(first)}`);
      console.log(`    one letter   ${inWords(letter)}`);
    }
    assert.equal(seen.size, 1, `They found the same: ${[...seen].join('; ')}`);
    console.log(
      `  ${[...seen][0].replace(/(\d+) (\d+) \d+/, 'grade $1, $2 findings')}`
    );
  }
}
