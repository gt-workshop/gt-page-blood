import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { grade, Grader } from 'gt-grader';
import { adverb, defaultDifficulty } from 'gt-grader/plugins';
import { EditorState, type Transaction } from 'prosemirror-state';
import { Decoration, type EditorView } from 'prosemirror-view';
import { parseMarkdown } from '../src/editor/markdown.ts';
import { schema } from '../src/editor/schema.ts';
import {
  project,
  type ExternalCheck,
  type GradeRequest,
  type GradeResponse,
  type Report,
  type RuleRunner,
  type Settings,
} from '../src/grading/document.ts';
import { analyze, createAnalyzer } from '../src/grading/analyze.ts';
import {
  externalFindings,
  mapReport,
  projectEdit,
  textEdit,
} from '../src/grading/projection.ts';
import {
  defaultSettings,
  loadSettings,
  readSettings,
} from '../src/library/settings.ts';
import {
  createGradingPlugin,
  dismissIssue,
  resolveIssue,
  resolvedIssue,
  updateExternalCheck,
  pendingPassages,
  updateGrading,
} from '../src/grading/index.ts';

// Turn on every check, including the adverbs that are off by default.
const settings: Settings = { ...defaultSettings, disabled: [] };

test('the adverb check is off until a writer turns it on', () => {
  const { target } = defaultSettings;
  const run = (value: Settings) =>
    analyze({
      snapshot: {
        text: 'We quickly left. It was very cold.',
        opaque: [],
        runs: [{ start: 0, pos: 1 }],
      },
      settings: value,
    }).issues.map(({ type }) => type);
  assert.deepEqual(run(defaultSettings), ['english.intensifier']);
  assert.deepEqual(run(settings), ['english.adverb', 'english.intensifier']);

  assert.deepEqual(loadSettings(null, null), defaultSettings);
  // Preferences saved by an earlier version keep their other choices.
  assert.deepEqual(
    loadSettings(null, { target, disabled: ['english.passive'] }),
    { target, disabled: ['english.passive', 'english.adverb'] }
  );
  assert.deepEqual(
    loadSettings(null, { target, disabled: ['english.adverb'] }),
    defaultSettings
  );
  // Once saved, turning the check on lasts.
  assert.deepEqual(loadSettings(settings, defaultSettings), settings);
});

test('read custom thresholds and reject invalid settings before grading', () => {
  const { hard, veryHard } = defaultDifficulty;
  assert.deepEqual(settings.target, { hard, veryHard });
  const saved: Settings = {
    target: { hard: 6, veryHard: 13 },
    disabled: ['english.filler', 'difficulty.hard', 'custom.adverb'],
  };
  assert.deepEqual(readSettings(saved), saved);
  for (const invalid of [
    1,
    'filler',
    'hard',
    'custom-adverb',
    '.adverb',
    'english.',
  ]) {
    assert.equal(
      readSettings({ ...saved, disabled: ['english.passive', invalid] }),
      undefined
    );
  }
  for (const target of [
    'ACCESSIBLE',
    'NORMAL',
    'TECHNICAL',
    { hard: 9, veryHard: 9 },
    { hard: 11, veryHard: 10 },
    { hard: 0, veryHard: 19 },
    { hard: 1, veryHard: 19 },
    { hard: '6', veryHard: 12 },
    { hard: 1.5, veryHard: 7 },
    { hard: 12 },
    null,
  ]) {
    assert.equal(readSettings({ ...saved, target }), undefined);
  }
});

test('the two difficulty controls hide their own findings independently', () => {
  const hard =
    'The museum will offer free admission to all visitors on Saturday morning.';
  const veryHard =
    'The committee unanimously recommended postponing the implementation of the regional development plan.';
  const snapshot = {
    text: hard + '\n' + veryHard,
    opaque: [],
    runs: [{ start: 0, pos: 1 }],
  };
  const target = { hard: 8, veryHard: 11 };
  const report = (disabled: Settings['disabled']) =>
    analyze({ snapshot, settings: { target, disabled } });
  const all = report([]);
  assert.deepEqual(all.counts, grade(snapshot.text).counts);
  assert.equal(
    all.issues.find((i) => i.type === 'difficulty.hard')?.text,
    hard
  );
  assert.equal(
    all.issues.find((i) => i.type === 'difficulty.veryHard')?.text,
    veryHard
  );
  const choices: Settings['disabled'][] = [
    ['difficulty.hard'],
    ['difficulty.veryHard'],
    ['difficulty.hard', 'difficulty.veryHard'],
  ];
  for (const disabled of choices) {
    assert.deepEqual(report(disabled), {
      ...all,
      issues: all.issues.filter((i) => !disabled.includes(i.type)),
    });
  }
});

test('projection preserves distinct plugin, built-in and custom IDs with the same suffix', () => {
  const text = '🌲 We quickly left.';
  const snapshot = { text, opaque: [], runs: [{ start: 0, pos: 3 }] };
  const result = new Grader({ plugins: [adverb()] }).grade(text);
  const builtIn = result.issues[0]!;
  assert.equal(builtIn.type, 'english.adverb');
  const { range } = builtIn;
  const types = ['english.adverb', 'review.adverb', 'custom.adverb'] as const;
  function report(disabled: Settings['disabled']) {
    return mapReport(
      snapshot,
      { ...settings, disabled },
      {
        ...result,
        issues: [builtIn, { type: 'review.adverb', range }],
      },
      { issues: [{ type: 'custom.adverb', ...range }], ruleErrors: [] }
    );
  }
  const all = report([]);
  assert.deepEqual(
    all.issues,
    types.map((type) => ({
      type,
      from: 9,
      to: 16,
      text: 'quickly',
    }))
  );
  for (const type of types) {
    assert.deepEqual(report([type]), {
      ...all,
      issues: all.issues.filter((issue) => issue.type !== type),
    });
  }
});

test('a title alone receives the same grade and suggestions as the same paragraph', () => {
  const text = schema.text(
    'The committee quickly recommended postponing the implementation of the development plan.'
  );
  function report(type: 'title' | 'paragraph') {
    const doc = schema.node('doc', null, schema.node(type, null, text));
    return analyze({ snapshot: project(doc), settings });
  }
  const title = report('title');
  assert.ok(title.score > 0);
  assert.ok(title.issues.some(({ text }) => text === 'quickly'));
  assert.deepEqual(title, report('paragraph'));
});

test('grade the title and body as separate lines and highlight matches in both', () => {
  const title =
    '🌲 The committee quickly recommended postponing the implementation of the development plan';
  const body = 'We quickly left.';
  const page = schema.node('doc', null, [
    schema.node('title', null, schema.text(title)),
    schema.node('paragraph', null, schema.text(body)),
  ]);
  const report = analyze({ snapshot: project(page), settings });
  assert.equal(report.score, grade(title + '\n' + body).score);
  assert.equal(report.counts.sentences, 2);
  const adverbs = report.issues.filter(
    (issue) => issue.type === 'english.adverb'
  );
  assert.deepEqual(
    adverbs.map(({ from, to }) => page.textBetween(from, to)),
    ['quickly', 'quickly']
  );
  assert.equal(page.resolve(adverbs[0]!.from).parent.type, schema.nodes.title);
  assert.equal(
    page.resolve(adverbs[1]!.from).parent.type,
    schema.nodes.paragraph
  );
});

test('skip language-tagged code in the grade and map later suggestions past it', () => {
  const doc = parseMarkdown(
    [
      'Definition:',
      '> ~~~TS title="types.ts"\n> type List = readonly string[]; // 🌳\n> ~~~',
      'We quickly left.',
    ].join('\n\n'),
    'md'
  )!;
  const snapshot = project(doc);
  assert.equal(snapshot.text, 'Definition:\nWe quickly left.');
  const report = analyze({ snapshot, settings });
  assert.equal(report.counts.words, 4);
  assert.equal(report.score, grade(snapshot.text).score);
  assert.deepEqual(
    report.issues.map(({ from, to }) => doc.textBetween(from, to)),
    ['quickly']
  );
});

test('known source languages are excluded and untagged or prose fences stay readable', () => {
  const text = 'We quickly left.';
  function block(info: string) {
    return project(parseMarkdown('~~~' + info + '\n' + text + '\n~~~', 'md')!);
  }
  for (const info of ['typescript', 'js', 'python', 'bash', 'c++']) {
    assert.deepEqual(block(info), { text: '', opaque: [], runs: [] }, info);
  }
  for (const info of [
    '',
    'text',
    'txt',
    'plain',
    'plaintext',
    'example',
    'md',
    'markdown',
    'unknown',
  ]) {
    const snapshot = block(info);
    assert.equal(snapshot.text, text, info);
    assert.equal(
      analyze({ snapshot, settings }).issues[0]?.text,
      'quickly',
      info
    );
  }
});

test('map UTF-16 text through marks, hard breaks, empty blocks and nested blocks', () => {
  const doc = schema.node('doc', null, [
    schema.node('paragraph', null, [
      schema.text('👋 Cafe\u0301 wa'),
      schema.text('s', [schema.mark('strong')]),
      schema.text(' reviewed'),
      schema.node('hard_break'),
      schema.text('was'),
    ]),
    schema.node('paragraph'),
    schema.node('blockquote', null, [
      schema.node('paragraph', null, schema.text('reviewed. It was reviewed.')),
    ]),
  ]);
  const snapshot = project(doc);
  const report = analyze({ snapshot, settings });
  assert.equal(
    snapshot.text,
    '👋 Cafe\u0301 was reviewed\nwas\nreviewed. It was reviewed.'
  );
  for (const issue of report.issues) {
    assert.equal(doc.textBetween(issue.from, issue.to), issue.text);
  }
  const passive = report.issues.filter((i) => i.type === 'english.passive');
  assert.deepEqual(
    passive.map((i) => i.text),
    ['was reviewed', 'was reviewed']
  );
  assert.equal(passive[0]?.from, 1 + '👋 Cafe\u0301 '.length);
});

test('preserve overlapping findings, and change checks without changing the score', () => {
  const text =
    'The report was quickly reviewed by the committee.\n' +
    'The details were discussed by members of the committee over several months.';
  const snapshot = { text, opaque: [], runs: [{ start: 0, pos: 1 }] };
  const before = analyze({ snapshot, settings });
  const after = analyze({
    snapshot,
    settings: {
      target: { hard: 7, veryHard: 12 },
      disabled: ['english.adverb'],
    },
  });
  assert.deepEqual(
    before.issues.slice(0, 2).map((i) => i.text),
    ['was quickly reviewed', 'quickly']
  );
  assert.equal(before.score, after.score);
  assert.equal(
    before.issues.some((i) => i.type === 'difficulty.hard'),
    false
  );
  assert.equal(
    after.issues.some((i) => i.type === 'difficulty.hard'),
    true
  );
  assert.equal(
    after.issues.some((i) => i.type === 'english.adverb'),
    false
  );
});

test('a one-block projection shifts following runs and falls back for structured edits', () => {
  const doc = parseMarkdown(
    'Intro\n\nWe quickly left.\n\n~~~json\n["It was reviewed."]\n~~~',
    'md'
  )!;
  const snapshot = project(doc);
  const state = EditorState.create({ doc });
  const updated = state.tr.insertText('🌲 ', snapshot.runs[1]!.pos).doc;
  const partial = projectEdit({ doc, snapshot }, updated);
  assert.deepEqual(partial?.edit, { from: 6, to: 6, insert: '🌲 ' });
  assert.deepEqual(partial?.snapshot, project(updated));
  const structured = state.tr.insertText('🌲 ', snapshot.runs[2]!.pos).doc;
  assert.equal(projectEdit({ doc, snapshot }, structured), undefined);
  assert.equal(
    projectEdit({ doc, snapshot }, state.tr.split(3).doc),
    undefined
  );
});

test('inline code counts as one word while ordinary edits stay incremental', (t) => {
  const { reports, worker, view } = mountGrading(t);
  worker.respond();
  function show(source: string) {
    const { doc } = view.state;
    const { content } = parseMarkdown(source, 'md')!;
    view.dispatch(view.state.tr.replaceWith(0, doc.content.size, content));
    t.mock.timers.tick(200);
    const job = worker.jobs[0]!;
    worker.respond();
    // Each reply matches a fresh grade with highlights at the same places.
    const report = reports.at(-1)!;
    const fresh = analyze({ snapshot: project(view.state.doc), settings });
    assert.deepEqual(report, fresh);
    return { job, report };
  }
  const plain = show('We utilize it.\n\nThen utilize this.');
  assert.equal(plain.report.issues.length, 2);
  const code = show('We `utilize` it.\n\nThen utilize this.');
  assert.deepEqual(code.job, {
    id: code.job.id,
    text: 'We utilize it.\nThen utilize this.',
    opaque: [{ start: 3, end: 10 }],
  });
  assert.equal(code.report.issues.length, 1);
  // Typing after the code moves its range and sends only the new text.
  const typed = show('We `utilize` it.\n\nThen we utilize this.');
  assert.ok('edit' in typed.job);
  // Typing before it does too.
  const before = show('New.\n\nWe `very.really()` left.');
  assert.deepEqual(before.report.issues, []);
  const earlier = show('Brand new.\n\nWe `very.really()` left.');
  assert.ok('edit' in earlier.job);
  // A paragraph made only of code has a single text node.
  assert.equal(show('utilize').report.issues.length, 1);
  assert.equal(show('`utilize`').report.issues.length, 0);
  // Other formatting can divide a range without adding a word.
  const divided = show('Use `a`**`b`** now.');
  assert.equal(divided.report.counts.words, 3);
});

test('custom rules skip inline code but can still match around it', () => {
  const doc = parseMarkdown('A `b c` d.\n\nThen `e`**`f`** g.', 'md')!;
  const snapshot = project(doc);
  assert.equal(snapshot.text, 'A b c d.\nThen ef g.');
  // Bold divides the second piece of code without splitting its range.
  assert.deepEqual(snapshot.opaque, [
    { start: 2, end: 5 },
    { start: 14, end: 16 },
  ]);
  const matches = (...ranges: [number, number][]) =>
    mapReport(snapshot, settings, grade(snapshot.text, snapshot), {
      issues: ranges.map(([start, end]) => ({
        type: 'custom.any' as const,
        start,
        end,
      })),
      ruleErrors: [],
    }).issues.map(({ text }) => text);
  assert.deepEqual(matches([2, 3], [2, 5], [4, 5], [14, 16]), []);
  assert.deepEqual(matches([0, 1], [0, 3], [4, 7], [6, 7], [9, 13], [14, 18]), [
    'A b',
    'A',
    'c d',
    'd',
    'Then',
    'ef g',
  ]);
});

test('MDX expressions count as one word while task markers do not', () => {
  const read = (source: string) => {
    const snapshot = project(parseMarkdown(source, 'mdx')!);
    const { counts, issues } = analyze({ snapshot, settings });
    return {
      code: snapshot.opaque.map((r) => snapshot.text.slice(r.start, r.end)),
      words: counts.words,
      issues: issues.map(({ text }) => text),
    };
  };
  assert.deepEqual(read('We utilize {props.utilize.name} here.'), {
    code: ['{props.utilize.name}'],
    words: 4,
    issues: ['utilize'],
  });
  assert.deepEqual(read('- [ ] We left.'), { code: [], words: 2, issues: [] });
});

test('HTML tags and comments stay out of the grade without dividing sentences', () => {
  const read = (source: string, format: 'md' | 'mdx' = 'md') =>
    project(parseMarkdown(source, format)!).text;
  for (const [source, text] of [
    ['We left <span class="utilize">the house</span>.', 'We left the house.'],
    ['re<b>mark</b>able', 'remarkable'],
    ['<b><i>We</i></b> left.', 'We left.'],
    ['One.\n\n<b>Two</b>.\n\n<i></i>Three.', 'One.\nTwo.\nThree.'],
    ['A <!-- utilize > this --> b', 'A  b'],
    ['A<br>B<BR/>C<br class="x"><b>D</b>', 'A\nB\nC\nD'],
    ['<!-- utilize this -->', ''],
    ['<!-- utilize\n\nthis -->\n\nHi.', 'Hi.'],
    ['<div title="a > b">Hi <b>you</b></div>', 'Hi you'],
    ['<p>One</p><p>Two</p>', 'One\nTwo'],
    ['<style-guide>Hi</style-guide>', 'Hi'],
    ['<script>\nutilize("it")\n</script>', ''],
    ['<style>\n.utilize { color: red }\n</style>', ''],
    ['<!DOCTYPE html>', ''],
    ['<div>1 < 2 and 3 > 2</div>', '1 < 2 and 3 > 2'],
  ] as const)
    assert.equal(read(source), text, source);
  // MDX writes comments as expressions.
  assert.equal(
    read('{/* utilize */}\n\nHi {/* utilize */}you.', 'mdx'),
    'Hi you.'
  );
  assert.equal(read('Hi {/* a */ name}.', 'mdx'), 'Hi {/* a */ name}.');
  // Code on both sides of a tag is still one word.
  const code = project(parseMarkdown('Use `a`<b>`b`</b> now.', 'md')!);
  assert.deepEqual(code.opaque, [{ start: 4, end: 6 }]);
  assert.deepEqual(
    analyze({
      snapshot: project(
        parseMarkdown('We <a href="/utilize" title="x">left</a> it.', 'md')!
      ),
      settings,
    }).score,
    analyze({
      snapshot: project(parseMarkdown('We left it.', 'md')!),
      settings,
    }).score
  );
});

test('highlights around HTML cover the source of the text they describe', () => {
  const found = (source: string) => {
    const doc = parseMarkdown(source, 'md')!;
    const { issues } = analyze({ snapshot: project(doc), settings });
    return issues.map(({ from, to, text }) => [
      text,
      doc.textBetween(from, to),
    ]);
  };
  assert.deepEqual(found('<b>We</b> uti<i>li</i>ze <u>it</u>.'), [
    ['utilize', 'uti<i>li</i>ze'],
  ]);
  // A match next to a tag leaves the tag out.
  assert.deepEqual(found('We <b class="x">utilize</b> it.'), [
    ['utilize', 'utilize'],
  ]);
  assert.deepEqual(found('It was <b>quickly</b> <i>reviewed</i>.')[0], [
    'was quickly reviewed',
    'was <b>quickly</b> <i>reviewed',
  ]);
  assert.deepEqual(
    found(
      '<div class="utilize">\nWe <b>utilize</b> it.\n</div>\n\nWe utilize it.'
    ),
    [
      ['utilize', 'utilize'],
      ['utilize', 'utilize'],
    ]
  );
});

test('edits to HTML and comments send a complete projection', () => {
  for (const [from, to, format] of [
    ['<div>One</div>', '<div>One two</div>', 'md'],
    ['<b>', '<b><i>', 'md'],
    ['{/* one */}', '{/* one two */}', 'mdx'],
  ] as const) {
    const doc = parseMarkdown(from, format)!;
    const next = parseMarkdown(to, format)!;
    assert.equal(projectEdit({ doc, snapshot: project(doc) }, next), undefined);
  }
  // Paragraphs beside HTML remain incremental.
  const doc = parseMarkdown('We left.\n\nA <b>b</b> c', 'md')!;
  const next = EditorState.create({ doc }).tr.insertText('all ', 4).doc;
  const partial = projectEdit({ doc, snapshot: project(doc) }, next);
  assert.deepEqual(partial?.snapshot, project(next));
});

test('malformed HTML is read in linear time', () => {
  for (const part of [
    '<',
    '<a ',
    '<a "',
    "<a ' ",
    '<!x ',
    '<!--',
    '<script ',
    'a',
    '</',
    '{/*',
  ]) {
    const source = '<div>\n<' + part.repeat(100_000);
    const doc = schema.node('doc', null, [
      schema.node('mdx_block', { html: true }, [schema.text(source)]),
      schema.node('mdx_block', { html: false }, [
        schema.text('{/*' + part.repeat(100_000)),
      ]),
    ]);
    const start = performance.now();
    project(doc);
    assert.ok(performance.now() - start < 1000, part);
  }
});

test('inserting between identical paragraphs is a structural edit', () => {
  const doc = parseMarkdown('Same\n\nSame', 'md')!;
  const added = parseMarkdown('Same\n\nNew\n\nSame', 'md')!;
  assert.equal(projectEdit({ doc, snapshot: project(doc) }, added), undefined);
  assert.equal(
    projectEdit({ doc: added, snapshot: project(added) }, doc),
    undefined
  );
});

test('projected edits keep surrogate pairs intact at both boundaries', () => {
  for (const [before, after] of [
    ['🌲 Tree', '🌴 Tree'],
    ['A 🌲', 'A 𐌲'],
    ['We left.', 'We quickly left.'],
    ['🌲', ''],
    ['Same.', 'Same.'],
  ] as const) {
    const { from, to, insert } = textEdit(before, after);
    assert.equal(before.slice(0, from) + insert + before.slice(to), after);
    assert.ok((before.codePointAt(from - 1) ?? 0) <= 0xffff);
    assert.ok((before.codePointAt(to - 1) ?? 0) <= 0xffff);
  }
});

class FakeWorker {
  readonly jobs: GradeRequest[] = [];
  readonly analyzer: ReturnType<typeof createAnalyzer>;
  onmessage!: (event: { data: GradeResponse }) => void;
  onerror!: () => void;
  constructor(open?: Parameters<typeof createAnalyzer>[1]) {
    this.analyzer = createAnalyzer((data) => this.onmessage({ data }), open);
  }
  postMessage(job: GradeRequest) {
    this.jobs.push(structuredClone(job));
  }
  respond() {
    this.analyzer.update(this.jobs.shift()!);
  }
  terminate() {
    this.analyzer.dispose();
  }
}

function mountGrading(
  t: TestContext,
  current = settings,
  runRules?: RuleRunner,
  open?: Parameters<typeof createAnalyzer>[1]
) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const reports: Report[] = [];
  const worker = new FakeWorker(open);
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'Worker');
  Object.defineProperty(globalThis, 'Worker', {
    value: function () {
      return worker;
    },
    configurable: true,
  });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'Worker', previous);
    else Reflect.deleteProperty(globalThis, 'Worker');
  });

  const plugin = createGradingPlugin(
    current,
    (report) => reports.push(report),
    runRules
  );
  const view = {
    state: EditorState.create({
      doc: schema.nodes.doc.createAndFill()!,
      plugins: [plugin],
    }),
    dispatch(tr: Transaction) {
      const prev = view.state;
      view.state = prev.apply(tr);
      mounted.update?.(view, prev);
    },
  } as EditorView;
  const mounted = plugin.spec.view!(view);
  t.after(() => mounted.destroy?.());
  t.mock.timers.tick(0);
  return { reports, worker, view, plugin, mounted };
}

const review = {
  id: 'review.passage' as const,
  name: 'Review passage',
  description: 'Consider the context.',
  color: '#ba8453',
};

test('dismissal follows one occurrence through edits without changing the grade or document', (t) => {
  const { reports, worker, view, plugin } = mountGrading(t);
  worker.respond();
  const gradeEdit = () => {
    t.mock.timers.tick(130);
    worker.respond();
    return reports.at(-1)!;
  };
  view.dispatch(view.state.tr.insertText('We quickly left. We quickly left.'));
  const initial = gradeEdit();
  const doc = view.state.doc;
  const [first, second] = initial.issues;
  assert.equal(initial.issues.length, 2);
  dismissIssue(view, first!);
  assert.equal(view.state.doc, doc);
  assert.deepEqual(reports.at(-1), { ...initial, issues: [second] });
  assert.deepEqual(
    plugin
      .getState(view.state)!
      .decorations.find()
      .map(({ from, spec }) => [from, spec.issue]),
    [[second!.from, 0]]
  );
  assert.equal(worker.jobs.length, 0);
  const prefix = 'Today ';
  view.dispatch(view.state.tr.insertText(prefix, 1));
  assert.deepEqual(
    gradeEdit().issues.map(({ from }) => from),
    [second!.from + prefix.length]
  );
  view.dispatch(
    view.state.tr.insertText(
      'slowly',
      first!.from + prefix.length,
      first!.to + prefix.length
    )
  );
  assert.deepEqual(
    gradeEdit().issues.map(({ text }) => text),
    ['slowly', 'quickly']
  );
});

test('an accepted fix clears its own highlight at once and regrades without a typing delay', (t) => {
  const { reports, worker, view, plugin } = mountGrading(t);
  worker.respond();
  view.dispatch(view.state.tr.insertText('We quickly left. We quickly left.'));
  t.mock.timers.tick(130);
  worker.respond();
  const [first, second] = reports.at(-1)!.issues;
  // Keep some of the match, so mapping alone would leave a highlight behind.
  const tr = view.state.tr.delete(first!.from, first!.from + 2);
  view.dispatch(resolveIssue(tr, first!));
  assert.equal(resolvedIssue(view.state), first);
  assert.deepEqual(
    plugin
      .getState(view.state)!
      .decorations.find()
      .map(({ from, spec }) => [from, spec.issue]),
    [[second!.from - 2, 1]]
  );
  t.mock.timers.tick(0);
  assert.equal(worker.jobs.length, 1);
  worker.respond();
  assert.ok(
    reports.at(-1)!.issues.some(({ from }) => from === second!.from - 2)
  );
});

test('a fresh external check restores only its own dismissed notes', async (t) => {
  const { reports, worker, view } = mountGrading(t);
  worker.respond();
  view.dispatch(view.state.tr.insertText('We quickly left.'));
  t.mock.timers.tick(130);
  worker.respond();
  let calls = 0;
  const check: ExternalCheck = {
    rule: review,
    async run(snapshot) {
      calls++;
      return [{ type: review.id, start: 0, end: snapshot.text.length }];
    },
  };
  updateExternalCheck(view, check);
  await setImmediate();
  const [external, local] = reports.at(-1)!.issues;
  dismissIssue(view, local!);
  assert.deepEqual(reports.at(-1)?.issues, [external]);
  dismissIssue(view, external!);
  assert.deepEqual(reports.at(-1)?.issues, []);
  assert.equal(calls, 1);
  updateExternalCheck(view, { ...check });
  await setImmediate();
  assert.equal(calls, 2);
  assert.deepEqual(reports.at(-1)?.issues, [external]);
});

function pauseCheck() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

test('a one-shot check augments local findings without delaying grades or repeating on settings changes', async (t) => {
  const { reports, worker, view, plugin } = mountGrading(t);
  worker.respond();
  const text = 'We quickly left.';
  view.dispatch(view.state.tr.insertText(text));
  const task = pauseCheck();
  let calls = 0;
  let invalidated = 0;
  const request: ExternalCheck = {
    rule: review,
    onInvalidate: () => invalidated++,
    async run(snapshot) {
      assert.equal(snapshot.text, text);
      calls++;
      await task.promise;
      return [{ type: review.id, start: 0, end: text.length }];
    },
  };
  updateExternalCheck(view, request);
  t.mock.timers.tick(130);
  worker.respond();
  const local = reports.at(-1)!;
  assert.equal(local.score, grade(text).score);
  assert.deepEqual(
    local.issues.map(({ text }) => text),
    ['quickly']
  );
  task.resolve();
  await setImmediate();
  const merged = reports.at(-1)!;
  assert.equal(merged.score, local.score);
  assert.equal(merged.external?.base, local);
  assert.equal(merged.external?.rule, review);
  assert.deepEqual(
    merged.issues.map(({ text }) => text),
    [text, 'quickly']
  );
  const decorations = () => plugin.getState(view.state)!.decorations.find();
  assert.deepEqual(
    decorations()[0],
    Decoration.inline(
      1,
      text.length + 1,
      {
        class: 'gt-issue gt-review.passage',
        style: '--mark:' + review.color,
        'data-issue': '0',
      },
      { issue: 0 }
    )
  );
  updateExternalCheck(view, request);
  updateGrading(view, { ...settings });
  t.mock.timers.tick(0);
  worker.respond();
  assert.equal(reports.at(-1)?.external?.rule, review);
  assert.equal(calls, 1);
  assert.equal(invalidated, 0);
  view.dispatch(view.state.tr.insertText('Now ', 1));
  assert.equal(invalidated, 1);
  assert.deepEqual(
    decorations().map(({ from, spec }) => [from, spec.issue]),
    [
      [5, 0],
      [8, 1],
    ]
  );
  t.mock.timers.tick(130);
  worker.respond();
  assert.equal(reports.at(-1)?.external, undefined);
  assert.equal(calls, 1);
});

test('automatic checks run immediately, then once after the last edit without delaying local grades', async (t) => {
  const { reports, worker, view, plugin } = mountGrading(t);
  worker.respond();
  view.dispatch(view.state.tr.insertText('We left.'));
  t.mock.timers.tick(130);
  worker.respond();
  const calls: string[] = [];
  const signals: AbortSignal[] = [];
  const onInvalidate = t.mock.fn();
  const check: ExternalCheck = {
    rule: review,
    recheckAfterEdit: 2000,
    onInvalidate,
    async run({ text }, signal) {
      calls.push(text);
      signals.push(signal);
      return [{ type: review.id, start: 0, end: text.length }];
    },
  };
  updateExternalCheck(view, check);
  assert.deepEqual(calls, ['We left.']);
  await setImmediate();
  assert.equal(reports.at(-1)?.external?.rule, review);

  view.dispatch(view.state.tr.insertText('quickly ', 4));
  assert.ok(signals[0]!.aborted);
  // The old highlight lasts only until the next local pass.
  t.mock.timers.tick(1000);
  worker.respond();
  assert.deepEqual(
    plugin
      .getState(view.state)!
      .decorations.find()
      .map(({ from }) => from),
    [4]
  );
  assert.equal(reports.at(-1)?.external, undefined);
  assert.equal(reports.at(-1)?.issues[0]?.text, 'quickly');
  view.dispatch(view.state.tr.insertText('Today ', 1));
  assert.equal(onInvalidate.mock.callCount(), 2);
  t.mock.timers.tick(1999);
  worker.respond();
  assert.deepEqual(calls, ['We left.']);
  t.mock.timers.tick(1);
  assert.deepEqual(calls, ['We left.', 'Today We quickly left.']);
  await setImmediate();
  assert.equal(reports.at(-1)?.issues[0]?.text, calls[1]);

  updateGrading(view, { ...settings });
  t.mock.timers.tick(2000);
  worker.respond();
  assert.equal(calls.length, 2);
  assert.equal(onInvalidate.mock.callCount(), 2);
});

test('unaffected flags stay in place while pending passages follow edits', async (t) => {
  const { reports, worker, view } = mountGrading(t);
  worker.respond();
  view.dispatch(view.state.tr.insertText('One two. Three four.'));
  t.mock.timers.tick(130);
  worker.respond();
  const range = (text: string, part: string) => ({
    type: review.id,
    start: text.indexOf(part),
    end: text.indexOf(part) + part.length,
  });
  updateExternalCheck(view, {
    rule: review,
    recheckAfterEdit: 500,
    plan: ({ text }) =>
      text.startsWith('Now')
        ? { kept: [range(text, 'Three four.')], pending: [range(text, 'One')] }
        : { kept: [], pending: [] },
    run: async ({ text }) => [range(text, 'Three four.')],
  });
  const pending = () =>
    pendingPassages(view.state)?.map(({ from, to }) =>
      view.state.doc.textBetween(from, to)
    );
  const flags = () =>
    reports
      .at(-1)!
      .issues.filter(({ type }) => type === review.id)
      .map(({ text }) => text);
  assert.deepEqual(pending(), []);
  await setImmediate();
  assert.equal(pending(), undefined);
  assert.deepEqual(flags(), ['Three four.']);
  view.dispatch(view.state.tr.insertText('Now ', 1));
  assert.equal(pending(), undefined);
  t.mock.timers.tick(130);
  worker.respond();
  assert.deepEqual(flags(), ['Three four.']);
  assert.deepEqual(pending(), ['One']);
  view.dispatch(view.state.tr.insertText('Now ', 1));
  assert.deepEqual(pending(), ['One']);
  // A dismissed flag stays dismissed when a recheck finds the same text.
  t.mock.timers.tick(130);
  worker.respond();
  dismissIssue(
    view,
    reports.at(-1)!.issues.find(({ type }) => type === review.id)!
  );
  t.mock.timers.tick(500);
  await setImmediate();
  assert.equal(pending(), undefined);
  assert.deepEqual(flags(), []);
});

test('automatic checks wait for a fresh projection and drop scheduled work on replacement, disable or close', (t) => {
  const { worker, view, mounted } = mountGrading(t);
  const calls: string[] = [];
  const check: ExternalCheck = {
    rule: review,
    recheckAfterEdit: 500,
    async run({ text }) {
      calls.push(text);
      return [];
    },
  };
  updateExternalCheck(view, check);
  view.dispatch(view.state.tr.insertText('Draft'));
  // Hold the initial worker response past the deadline.
  t.mock.timers.tick(500);
  assert.deepEqual(calls, ['']);
  worker.respond();
  assert.deepEqual(calls, ['', 'Draft']);
  worker.respond();

  view.dispatch(view.state.tr.insertText(' one'));
  t.mock.timers.tick(130);
  worker.respond();
  updateExternalCheck(view, { ...check });
  assert.equal(calls.at(-1), 'Draft one');
  t.mock.timers.tick(500);
  view.dispatch(view.state.tr.insertText('.'));
  updateExternalCheck(view);
  t.mock.timers.tick(500);
  worker.respond();
  updateExternalCheck(view, check);
  view.dispatch(view.state.tr.insertText(' More.'));
  t.mock.timers.tick(130);
  worker.respond();
  mounted.destroy?.();
  t.mock.timers.tick(500);
  assert.deepEqual(calls, ['', 'Draft', 'Draft one', 'Draft one.']);
});

test('replacing, clearing and editing abort external checks and suppress late results', async (t) => {
  const { reports, worker, view, plugin } = mountGrading(t);
  worker.respond();
  view.dispatch(view.state.tr.insertText('We left.'));
  t.mock.timers.tick(130);
  worker.respond();
  const signals: AbortSignal[] = [];
  const delayed = pauseCheck();
  const request: ExternalCheck = {
    rule: review,
    async run(_, signal) {
      signals.push(signal);
      await delayed.promise;
      return [{ type: review.id, start: 0, end: 2 }];
    },
  };
  updateExternalCheck(view, request);
  updateExternalCheck(view, { ...request });
  updateExternalCheck(view);
  updateExternalCheck(view, { ...request });
  view.dispatch(view.state.tr.insertText('Now ', 1));
  assert.deepEqual(
    signals.map((s) => s.aborted),
    [true, true, true]
  );
  delayed.resolve();
  await setImmediate();
  assert.equal(reports.length, 2);
  t.mock.timers.tick(130);
  worker.respond();
  assert.equal(signals.length, 3);
  assert.equal(reports.at(-1)?.external, undefined);
  updateExternalCheck(view, { ...request });
  await setImmediate();
  assert.equal(reports.at(-1)?.issues[0]?.text, 'No');
  updateExternalCheck(view);
  assert.equal(reports.at(-1)?.external, undefined);
  assert.deepEqual(plugin.getState(view.state)?.decorations.find(), []);
  assert.deepEqual(worker.jobs, []);
});

test('a scan requested between edits can be cancelled before the next projection', (t) => {
  const { worker, view } = mountGrading(t);
  worker.respond();
  const run = t.mock.fn(async () => []);
  const onInvalidate = t.mock.fn();
  view.dispatch(view.state.tr.insertText('First draft'));
  updateExternalCheck(view, { rule: review, run, onInvalidate });
  view.dispatch(view.state.tr.insertText(' changes.'));
  t.mock.timers.tick(130);
  worker.respond();
  assert.equal(run.mock.callCount(), 0);
  assert.equal(onInvalidate.mock.callCount(), 1);
});

test('one external note highlights only projected prose across opaque code, markup and separate paragraphs', () => {
  const doc = parseMarkdown(
    '🌲 Read `inline` prose.\n\n~~~ts\nlet n = 3;\n~~~\n\nThen <b>write</b>.',
    'md'
  )!;
  const snapshot = project(doc);
  const end = snapshot.text.length;
  const type = review.id;
  const findings = externalFindings(snapshot, review, [
    { type, start: 0, end },
    { type, start: 1, end },
    { type, start: 0, end: 1 },
    { type, start: -1, end },
    { type, start: 0, end: end + 1 },
    { type, ...snapshot.opaque[0]! },
    { type: 'english.adverb', start: 0, end: 2 },
  ]);
  assert.equal(findings.length, 1);
  const [note] = findings;
  assert.ok(note?.spans);
  assert.equal(note.from, note.spans[0]?.from);
  assert.equal(note.to, note.spans.at(-1)?.to);
  assert.deepEqual(
    note.spans.map(({ from, to }) => doc.textBetween(from, to)),
    ['🌲 Read', 'prose.', 'Then', 'write', '.']
  );
  assert.doesNotMatch(note.text, /inline|let n|<b>/);
  assert.match(note.text, /Then write\.$/);
});

test('bulk edits grade immediately and short bursts send a single incremental edit', (t) => {
  const { worker, view, reports } = mountGrading(t);
  worker.respond();
  const text = 'This report was quickly reviewed by the editor.';
  view.dispatch(view.state.tr.insertText(text));
  t.mock.timers.tick(0);
  assert.equal(worker.jobs.length, 1);
  worker.respond();
  assert.equal(reports.at(-1)?.score, grade(text).score);
  view.dispatch(view.state.tr.insertText(' A'));
  t.mock.timers.tick(40);
  view.dispatch(view.state.tr.insertText('B'));
  t.mock.timers.tick(40);
  assert.equal(worker.jobs.length, 0);
  t.mock.timers.tick(20);
  assert.deepEqual(worker.jobs, [
    {
      id: 3,
      edit: { from: text.length, to: text.length, insert: ' AB' },
    },
  ]);
});

test('discard stale worker responses, coalesce typing, and remap decorations during edits', (t) => {
  const { reports, worker, view, plugin } = mountGrading(t);
  const { jobs } = worker;
  assert.deepEqual(jobs[0], { id: 1, settings, text: '', opaque: [] });
  view.dispatch(view.state.tr.insertText('We '));
  view.dispatch(view.state.tr.insertText('quickly left.'));
  t.mock.timers.tick(200);
  assert.equal(jobs.length, 1);
  worker.respond();
  assert.equal(reports.length, 0);
  assert.deepEqual(jobs[0], {
    id: 2,
    text: 'We quickly left.',
    opaque: [],
  });
  const next: Settings = { ...settings, target: { hard: 12, veryHard: 18 } };
  updateGrading(view, next);
  worker.respond();
  assert.equal(reports.length, 0);
  t.mock.timers.tick(0);
  assert.deepEqual(jobs[0], {
    id: 3,
    settings: next,
    text: 'We quickly left.',
    opaque: [],
  });
  worker.respond();
  assert.equal(reports[0]?.score, grade('We quickly left.').score);
  assert.equal(reports[0]?.issues[0]?.text, 'quickly');
  assert.equal(reports[0]?.issues[0]?.type, 'english.adverb');
  assert.deepEqual(plugin.getState(view.state)?.decorations.find(), [
    Decoration.inline(
      4,
      11,
      {
        class: 'gt-issue gt-english.adverb',
        'data-issue': '0',
      },
      { issue: 0 }
    ),
  ]);
  const start = () => plugin.getState(view.state)?.decorations.find()[0]?.from;
  updateGrading(view, next);
  assert.equal(start(), 4);
  view.dispatch(view.state.tr.insertText('Now ', 1));
  assert.equal(start(), 8);
  t.mock.timers.tick(130);
  assert.deepEqual(jobs[0], {
    id: 4,
    edit: { from: 0, to: 0, insert: 'Now ' },
  });
  worker.onmessage({ data: { id: 3, result: grade('Old.') } });
  assert.equal(reports.length, 1);
  worker.respond();
  assert.equal(reports[1]?.issues[0]?.from, 8);
});

test('a delayed sentence result follows the text across edits without a second request', async (t) => {
  const calls: string[] = [];
  let finish!: () => void;
  const delayed = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const grader = new Grader({
    plugins: [
      {
        name: 'mock-review',
        mode: 'async',
        scope: 'sentence',
        async run({ text, range }) {
          calls.push(text);
          if (text !== 'Keep.') return [];
          await delayed;
          return [{ type: 'possibleAI', range }];
        },
      },
    ],
  });
  const { worker, reports, view, plugin } = mountGrading(
    t,
    settings,
    undefined,
    () => grader.createSession()
  );
  worker.respond();
  view.dispatch(view.state.tr.insertText('Keep.'));
  t.mock.timers.tick(130);
  worker.respond();
  await setImmediate();
  assert.equal(reports.at(-1)?.issues.length, 0);
  view.dispatch(view.state.tr.insertText('Wait. ', 1));
  t.mock.timers.tick(130);
  worker.respond();
  await setImmediate();
  assert.deepEqual(calls, ['Keep.', 'Wait.']);
  assert.equal(reports.at(-1)?.counts.words, 2);
  finish();
  await setImmediate();
  assert.equal(reports.at(-1)?.issues[0]?.type, 'mock-review.possibleAI');
  assert.equal(reports.at(-1)?.issues[0]?.text, 'Keep.');
  assert.equal(plugin.getState(view.state)?.decorations.find()[0]?.from, 7);
});

test('a worker failure restarts the session with an entire snapshot before resuming edits', async (t) => {
  const { worker, reports, view } = mountGrading(t);
  worker.respond();
  view.dispatch(view.state.tr.insertText('We quickly left.'));
  t.mock.timers.tick(130);
  worker.onerror();
  await setImmediate();
  assert.deepEqual(
    reports.at(-1),
    analyze({ snapshot: project(view.state.doc), settings })
  );
  view.dispatch(view.state.tr.insertText('🌲 ', 1));
  t.mock.timers.tick(130);
  assert.deepEqual(
    reports.at(-1),
    analyze({ snapshot: project(view.state.doc), settings })
  );
});

test('slow sandbox rules never delay local grades or publish stale highlights', async (t) => {
  const rule = {
    id: 'custom.start' as const,
    name: 'Start',
    description: 'Opening',
    color: 'red',
  };
  const calls: string[] = [];
  let finish!: () => void;
  const { worker, reports, view } = mountGrading(
    t,
    { ...settings, rules: [rule] },
    (text) => {
      calls.push(text);
      return new Promise((resolve) => {
        finish = () =>
          resolve({
            issues: [{ type: rule.id, start: 0, end: 2 }],
            ruleErrors: [],
          });
      });
    }
  );
  worker.respond();
  for (const part of ['We ', 'quickly left.']) {
    view.dispatch(view.state.tr.insertText(part));
    t.mock.timers.tick(130);
    worker.respond();
  }
  assert.deepEqual(
    reports.map((r) => r.counts.words),
    [0, 1, 3]
  );
  assert.deepEqual(calls, ['']);
  finish();
  await setImmediate();
  assert.deepEqual(calls, ['', 'We quickly left.']);
  assert.equal(reports.length, 3);
  finish();
  await setImmediate();
  assert.deepEqual(
    reports[2]?.issues.map((i) => i.text),
    ['quickly']
  );
  assert.deepEqual(
    reports[3]?.issues.map((i) => i.text),
    ['We', 'quickly']
  );
});
