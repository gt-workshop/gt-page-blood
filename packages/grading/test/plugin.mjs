// The original's plugin in the same made-up world as ours, see world.mjs.
import { mock } from 'node:test';
import { setImmediate } from 'node:timers/promises';
import {
  createAnalyzer,
  grading,
  readYaml,
  state,
  valueRanges,
} from './original.mjs';

/** What the worker does, as soon as somebody wants it. */
class SlowWorker {
  jobs = [];
  analyzer = createAnalyzer((data) => this.onmessage({ data }));
  postMessage(job) {
    this.jobs.push(structuredClone(job));
    this.settings = job.settings ?? this.settings;
  }
  answer() {
    const job = this.jobs.shift();
    if (job?.blocks)
      this.onmessage({
        data: job.blocks.map((block) => valueRanges(block, readYaml)),
      });
    else if (job) this.analyzer.update(job);
  }
  terminate() {}
}
const skip = (text, i, kind) => {
  while (i < text.length && kind.test(text[i])) i++;
  return i;
};
function passagesIn(text, every) {
  const out = [];
  for (let i = 0; i < text.length; ) {
    const start = skip(text, i, /\s/);
    let end = start;
    for (let n = 0; n < every; n++)
      end = skip(text, skip(text, end, /\s/), /\S/);
    const length = end - start;
    if (length % 3 === 0 && length)
      out.push({
        type: 'review.passage',
        start,
        end,
        ...(length % 2 === 0 && { advice: `${length}` }),
      });
    i = end;
  }
  return out;
}
const matchesIn = (text) =>
  [...text.matchAll(/\S+/g)]
    .filter(([word]) => word.endsWith('e'))
    .map(({ 0: word, index }) => ({
      type: word.length % 2 ? 'custom.odd' : 'custom.even',
      start: index,
      end: index + word.length,
    }));

/** An editor with the plugin, without a page. */
export class World {
  constructor(doc, settings) {
    this.worker = new SlowWorker();
    globalThis.Worker = class {
      constructor() {
        return worker;
      }
    };
    const { worker } = this;
    this.plugin = grading.createGradingPlugin(
      settings,
      (report, doc, settings) => (this.graded = { report, doc, settings }),
      (text) =>
        new Promise(
          (resolve, reject) => (this.ruling = { text, resolve, reject })
        )
    );
    this.view = {
      state: state.EditorState.create({ doc, plugins: [this.plugin] }),
      dispatch: (tr) => {
        const before = this.view.state;
        this.view.state = before.apply(tr);
        this.mounted.update(this.view, before);
      },
    };
    this.mounted = this.plugin.spec.view(this.view);
  }
  end() {
    this.mounted.destroy();
  }
  get own() {
    return this.plugin.getState(this.view.state);
  }
  /** What people see: a finding whose fix was accepted isn't shown any more. */
  get findings() {
    const mended = grading.resolvedIssue(this.view.state);
    return this.graded?.report.issues.filter((issue) => issue !== mended);
  }

  get isStale() {
    return (
      this.graded?.doc !== this.view.state.doc ||
      this.graded.settings !== this.own.settings
    );
  }

  edit(tr, mends) {
    this.view.dispatch(mends ? grading.resolveIssue(tr, mends) : tr);
  }
  wait(ms) {
    mock.timers.tick(ms);
  }
  answer() {
    this.worker.answer();
  }
  fail() {
    this.hasFailed = true;
    this.worker.jobs = [];
    this.worker.onerror();
  }
  choose(settings) {
    grading.updateGrading(this.view, settings);
  }
  dismiss(finding) {
    grading.dismissIssue(this.view, finding);
  }
  serve(on) {
    let isKnown = false;
    this.scan = undefined;
    const check = {
      rule: { id: 'review.passage', color: '#ba8453' },
      recheckAfterEdit: 2000,
      plan: ({ text }) =>
        isKnown
          ? { kept: passagesIn(text, 4), pending: passagesIn(text, 5) }
          : { kept: [], pending: [] },
      run: ({ text }, signal) =>
        new Promise((resolve) => {
          const scan = (this.scan = {
            text,
            end: () => {
              isKnown = true;
              resolve(passagesIn(text, 3));
            },
          });
          signal.addEventListener(
            'abort',
            () => this.scan === scan && (this.scan = undefined)
          );
        }),
    };
    grading.updateExternalCheck(this.view, on ? check : undefined);
  }
  scanned() {
    const { scan } = this;
    this.scan = undefined;
    scan?.end();
  }
  ruled(works) {
    const { ruling } = this;
    this.ruling = undefined;
    if (works)
      ruling?.resolve({ issues: matchesIn(ruling.text), ruleErrors: [] });
    else ruling?.reject(new Error('stopped'));
  }
  /** Lets everything happen that doesn't need more time. Without a worker, the plugin loads code. */
  async rest() {
    for (let i = 0; i < 20; i++) await undefined;
    if (this.hasFailed) for (let i = 0; i < 3; i++) await setImmediate();
  }

  seen() {
    const { report } = this.graded ?? {};
    const { decorations, issues, pending } = this.own;
    const { findings } = this;
    const marks = decorations
      .find()
      .map(({ from, to, type: { attrs }, spec }) => {
        const index = findings.indexOf(issues[spec.issue]);
        const name = `${attrs.class.replace('gt-issue gt-', '')} ${attrs.style?.replace('--mark:', '') ?? ''}`;
        return { from, to, name, index: index < 0 ? undefined : index };
      });
    const found = report && {
      score: report.score,
      words: report.counts.words,
      findings: findings.map(
        ({ type: check, from, to, text, advice, spans = [] }) => ({
          check,
          from,
          to,
          text,
          advice,
          spans,
        })
      ),
      failed: report.ruleErrors ?? [],
      service: report.external?.rule.id,
    };
    return plain({
      ...found,
      marks: marks.sort((a, b) => a.from - b.from || a.to - b.to),
      waiting: pending?.map(({ from, to }) => ({ from, to })),
      jobs: this.worker.jobs.map(order),
      isStale: this.isStale,
      isAbout: this.graded?.doc === this.view.state.doc,
      ruling: this.ruling?.text,
      scan: this.scan?.text,
    });
  }
}
const plain = (value) => JSON.parse(JSON.stringify(value));
function order({ blocks, id, settings, edit, text, opaque }) {
  if (blocks) return `read ${blocks.length}`;
  if (edit) return `edit ${id} ${edit.insert}`;
  return `${settings ? 'open' : 'all'} ${id} ${opaque.length} ${text}`;
}
