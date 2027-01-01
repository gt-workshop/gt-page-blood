import assert from 'node:assert/strict';
import test from 'node:test';
import { EditorState } from 'prosemirror-state';
import { undo } from 'prosemirror-history';
import { schema } from '../src/editor/schema.ts';
import { undoHistory } from '../src/editor/linked.ts';
import { fixLimits } from '../src/editor/fixLimits.ts';
import {
  fixPassage,
  fixSession,
  fixTransaction,
  type FixCard,
  type FixIssue,
  type FixResult,
} from '../src/editor/fixes.ts';
import { defaultSettings } from '../src/library/settings.ts';
import { reviewProblems } from '../src/editor/fixReview.ts';
import type { Finding } from '../src/grading/document.ts';
import type { Settings } from '../src/grading/document.ts';

// Turn on every check, including the adverbs that are off by default.
const settings: Settings = { ...defaultSettings, disabled: [] };

function documentOf(text: string) {
  return schema.node('doc', null, [
    schema.node('paragraph', null, schema.text(text)),
  ]);
}

function match(
  text: string,
  from: number,
  type: Finding['type'] = 'english.adverb'
): Finding {
  return { type, text, from, to: from + text.length };
}

test('only share bounded prose from the flagged sentence, excluding syntax, hidden text and code', () => {
  const doc = schema.node('doc', null, [
    schema.node('paragraph', null, [
      schema.text('Other words. We quickly left. Ignore this. '),
      schema.text('secret', [schema.marks.code.create()]),
      schema.text(' carefully read.'),
    ]),
  ]);
  const words = doc.textContent;
  const quickly = match('quickly', words.indexOf('quickly') + 1);
  assert.deepEqual(fixPassage(doc, quickly), {
    type: 'english.adverb',
    text: 'quickly',
    before: 'We ',
    after: ' left.',
  });
  assert.equal(
    fixPassage(doc, match('carefully', words.indexOf('carefully') + 1))?.before,
    ' '
  );
  assert.equal(
    fixPassage(doc, match('secret', words.indexOf('secret') + 1)),
    undefined
  );
  assert.equal(fixPassage(doc, match(words, 1, 'difficulty.hard')), undefined);
  assert.equal(
    fixPassage(doc, { ...quickly, type: 'custom.myRule' }),
    undefined
  );
  assert.equal(fixPassage(doc, { ...quickly, to: quickly.to + 1 }), undefined);
  const large = 'a'.repeat(300) + ' quickly ' + 'b'.repeat(300);
  const part = fixPassage(documentOf(large), match('quickly', 302))!;
  assert.equal(part.before.length, 160);
  assert.equal(part.after.length, 160);
  const sentence = match(
    'We quickly left.',
    words.indexOf('We') + 1,
    'difficulty.hard'
  );
  assert.equal(fixPassage(doc, sentence)?.after, '');
  const block = schema.node('doc', null, [
    schema.node('code_block', null, schema.text('quickly')),
  ]);
  assert.equal(fixPassage(block, match('quickly', 1)), undefined);
});

test('apply preserves unchanged marks and creates a single undo step, checking text and context again', () => {
  const bold = schema.marks.strong.create();
  const doc = schema.node('doc', null, [
    schema.node('paragraph', null, [
      schema.text('They '),
      schema.text('ran', [bold]),
      schema.text(' quickly.'),
    ]),
  ]);
  const state = EditorState.create({ doc, plugins: [undoHistory] });
  const issue = match('quickly', 10);
  const passage = fixPassage(doc, issue)!;
  const applied = state.apply(fixTransaction(state, issue, passage, '')!);
  assert.equal(applied.doc.textContent, 'They ran.');
  assert.ok(applied.doc.rangeHasMark(6, 9, schema.marks.strong));
  assert.ok(undo(applied, (tr) => assert.ok(applied.apply(tr).doc.eq(doc))));
  const changed = EditorState.create({ doc: documentOf('They ate quickly.') });
  assert.equal(fixTransaction(changed, issue, passage, 'slowly'), undefined);
  assert.equal(fixTransaction(applied, issue, passage, 'slowly'), undefined);
  const phrase = match('They ran quickly.', 1, 'difficulty.hard');
  const rewrite = 'They ran. They were fast.';
  const edit = state.apply(
    fixTransaction(state, phrase, fixPassage(doc, phrase)!, rewrite)!
  );
  assert.equal(edit.doc.textContent, rewrite);
  assert.ok(edit.doc.rangeHasMark(6, 9, schema.marks.strong));
  assert.ok(undo(edit, (tr) => assert.ok(edit.apply(tr).doc.eq(doc))));
});

test('debounce partial reports, pause during grading, deduplicate and reuse suggestions across shifts and document switches', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const requests: FixIssue[][] = [];
  let cards = new Map<Finding, FixCard>();
  const session = fixSession(async (issues) => {
    requests.push(issues);
    return issues
      .map(({ id, review }) => ({ id, replacement: '', approved: !!review }))
      .reverse();
  });
  const capture = (next: typeof cards) => {
    cards = next;
  };
  const queue = session(capture);
  const lines = Array.from(
    { length: 10 },
    (_, i) => 'Group ' + i + ' quickly left.'
  );
  const doc = documentOf(lines.join(' '));
  const issues = Array.from(doc.textContent.matchAll(/quickly/g), (m) =>
    match('quickly', m.index + 1)
  );
  queue.update(doc, issues.slice(0, 1), settings);
  t.mock.timers.tick(750);
  queue.pause();
  t.mock.timers.tick(1000);
  assert.equal(requests.length, 0);
  queue.update(doc, [...issues, { ...issues[0]! }], settings);
  t.mock.timers.tick(1000);
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.deepEqual(
    requests.map((batch) => batch.length),
    [8, 8, 2, 2]
  );
  assert.equal(cards.size, 11);
  assert.deepEqual(cards.get(issues[0]!)?.fix, { replacement: '' });
  const prefix = 'New sentence. ';
  const shifted = match('quickly', issues[0]!.from + prefix.length);
  queue.update(documentOf(prefix + lines[0]), [shifted], settings);
  t.mock.timers.tick(1000);
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.deepEqual(cards.get(shifted)?.fix, { replacement: '' });
  queue.stop();
  const reopened = session(capture);
  reopened.update(doc, issues, settings);
  t.mock.timers.tick(1000);
  assert.deepEqual(
    requests.map((batch) => batch.length),
    [8, 8, 2, 2]
  );
  reopened.stop();
});

function delayedFixes() {
  let resolve!: (results: FixResult[]) => void;
  const promise = new Promise<FixResult[]>((done) => {
    resolve = done;
  });
  return { resolve, promise };
}

// Pad a separate block so the real local grader sees only the short passage.
function paddedDocument(text: string, size: number = fixLimits.manualAtSize) {
  return schema.node('doc', null, [
    schema.node('paragraph', null, schema.text(text)),
    schema.node(
      'code_block',
      null,
      schema.text('x'.repeat(size - text.length - 4))
    ),
  ]);
}

test('at the comment threshold even repeated passages stay manual across partial reports and dismissals', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const doc = documentOf(
    'We quickly left. '.repeat(fixLimits.manualAtIssues - 1) +
      'He carefully read.'
  );
  const issues = Array.from(
    doc.textContent.matchAll(/quickly|carefully/g),
    (m) => match(m[0], m.index + 1)
  );
  const requests: FixIssue[][] = [];
  const session = fixSession(async (batch) => {
    requests.push(batch);
    return batch.map(({ id }) => ({ id, replacement: null }));
  });
  let cards = new Map<Finding, FixCard>();
  const queue = session((next) => {
    cards = next;
  });
  queue.update(doc, issues.slice(0, -1), settings);
  t.mock.timers.tick(750);
  queue.update(doc, issues, settings);
  t.mock.timers.tick(15_100);
  assert.equal(cards.size, fixLimits.manualAtIssues);
  for (const card of cards.values())
    assert.deepEqual(card.fix, { manual: true });
  const remaining = issues.slice(1).map((item) => ({ ...item }));
  queue.update(doc, remaining, settings);
  queue.pause();
  queue.update(
    documentOf(doc.textContent + ' More text.'),
    remaining,
    settings
  );
  t.mock.timers.tick(15_100);
  await new Promise<void>((done) => setImmediate(done));
  assert.equal(requests.length, 0);
  for (const card of cards.values())
    assert.deepEqual(card.fix, { manual: true });
  queue.stop();

  // A separate small document can still run automatically. Custom comments
  // do not count toward the limit, and duplicate passages cost one request.
  const small = session(() => {});
  const custom = match(
    'He',
    doc.textContent.indexOf('He') + 1,
    'custom.myRule'
  );
  small.update(doc, [...issues.slice(0, -1), custom], settings);
  t.mock.timers.tick(900);
  assert.deepEqual(requests, [[{ id: 0, ...fixPassage(doc, issues[0]!) }]]);
  small.stop();
});

test('at the document size threshold only the requested comment runs through every revision and review', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const text = 'We quickly left. He carefully read.';
  const doc = paddedDocument(text);
  const issue = match('quickly', 4);
  const other = match('carefully', text.indexOf('carefully') + 1);
  const requests: FixIssue[][] = [];
  const drafts = ['slowly', 'quietly', 'suddenly', 'swiftly', ''];
  const session = fixSession(async (batch) => {
    requests.push(batch);
    const draft = drafts[requests.length - 1];
    return [{ id: 0, replacement: draft ?? '', approved: draft === undefined }];
  });
  let cards = new Map<Finding, FixCard>();
  const shown: (string | null)[] = [];
  const queue = session((next) => {
    cards = next;
    const fix = cards.get(issue)!.fix;
    if ('replacement' in fix) shown.push(fix.replacement);
  });
  queue.update(doc, [issue, other], settings);
  t.mock.timers.tick(15_100);
  assert.equal(requests.length, 0);
  assert.deepEqual(cards.get(issue)?.fix, { manual: true });
  cards.get(issue)!.retry();
  t.mock.timers.tick(1);
  await new Promise<void>((done) => setImmediate(done));
  t.mock.timers.tick(15_100);
  const item = { id: 0, ...fixPassage(doc, issue) };
  assert.deepEqual(requests, [
    [item],
    ...drafts.map((replacement) => [
      {
        ...item,
        review: {
          replacement,
          problems: replacement ? ['english.adverb'] : [],
        },
      },
    ]),
  ]);
  assert.deepEqual(shown, ['']);
  assert.deepEqual(cards.get(other)?.fix, { manual: true });
  queue.stop();

  const small = session(() => {});
  small.update(
    paddedDocument(text, fixLimits.manualAtSize - 1),
    [other],
    settings
  );
  t.mock.timers.tick(900);
  assert.deepEqual(requests.at(-1), [{ id: 0, ...fixPassage(doc, other) }]);
  small.stop();
});

test('dismissing an active request lets the next click run even during repeated partial reports', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const doc = paddedDocument('We quickly left. He carefully read.');
  const first = match('quickly', 4);
  const second = match('carefully', doc.textContent.indexOf('carefully') + 1);
  const requests: FixIssue[][] = [];
  const reply = delayedFixes();
  let cards = new Map<Finding, FixCard>();
  const queue = fixSession(async (batch) => {
    requests.push(batch);
    return requests.length === 1
      ? reply.promise
      : [{ id: 0, replacement: null }];
  })((next) => {
    cards = next;
  });
  queue.update(doc, [first, second], settings);
  cards.get(first)!.retry();
  cards.get(second)!.retry();
  assert.deepEqual(cards.get(second)?.fix, { queued: true });
  assert.equal(requests.length, 1);
  for (let i = 0; i < 3; i++) {
    queue.update(doc, [second], settings);
    t.mock.timers.tick(800);
    await new Promise<void>((done) => setImmediate(done));
  }
  reply.resolve([]);
  assert.deepEqual(requests, [
    [{ id: 0, ...fixPassage(doc, first) }],
    [{ id: 0, ...fixPassage(doc, second) }],
  ]);
  assert.deepEqual(cards.get(second)?.fix, { replacement: null });
  queue.stop();
});

test('a manual request that fails leaves the other comments manual, including on retry', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const doc = paddedDocument('We quickly left. He carefully read.');
  const first = match('quickly', 4);
  const second = match('carefully', doc.textContent.indexOf('carefully') + 1);
  let cards = new Map<Finding, FixCard>();
  const requests: FixIssue[][] = [];
  const queue = fixSession(async (batch) => {
    requests.push(batch);
    if (requests.length === 1) throw new Error('Offline');
    return [{ id: 0, replacement: null }];
  })((next) => {
    cards = next;
  });
  queue.update(doc, [first, second], settings);
  for (let attempt = 0; attempt < 2; attempt++) {
    cards.get(first)!.retry();
    t.mock.timers.tick(1);
    await new Promise<void>((done) => setImmediate(done));
    assert.deepEqual(cards.get(second)?.fix, { manual: true });
    if (!attempt) assert.ok('error' in cards.get(first)!.fix);
  }
  const item = { id: 0, ...fixPassage(doc, first) };
  assert.deepEqual(requests, [[item], [item]]);
  assert.deepEqual(cards.get(first)?.fix, { replacement: null });
  queue.stop();
});

test('large documents restore decisions locally and leave a failed regrade or a miss manual', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const text =
    'We quickly left. He carefully read. They slowly ran. She quietly sat.';
  const doc = paddedDocument(text);
  const issues = Array.from(text.matchAll(/\w+ly\b/g), (m) =>
    match(m[0], m.index + 1)
  );
  const request = t.mock.fn(async () => []);
  const lookup = t.mock.fn(async () => [
    { id: 0, replacement: '', approved: true },
    { id: 1, replacement: null },
    { id: 2, replacement: 'quickly', approved: true },
  ]);
  let cards = new Map<Finding, FixCard>();
  const session = fixSession(request, lookup);
  const queue = session((next) => {
    cards = next;
  });
  queue.update(doc, issues, settings);
  queue.update(doc, issues, settings);
  await new Promise<void>((done) => setImmediate(done));
  queue.update(paddedDocument(text + ' More text.'), issues, settings);
  await new Promise<void>((done) => setImmediate(done));
  t.mock.timers.tick(15_100);
  await new Promise<void>((done) => setImmediate(done));
  assert.equal(lookup.mock.callCount(), 1);
  assert.equal(request.mock.callCount(), 0);
  assert.deepEqual(
    issues.map((issue) => cards.get(issue)?.fix),
    [
      { replacement: '' },
      { replacement: null },
      { manual: true },
      { manual: true },
    ]
  );
  queue.stop();
});

test('editing or dismissing a requested passage drops its manual request and ignores late replies', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const issue = match('quickly', 4);
  const doc = paddedDocument('We quickly left.');
  const edited = paddedDocument('We quickly ran.');
  for (const remaining of [[issue], []]) {
    const reply = delayedFixes();
    const request = t.mock.fn(
      (_items: FixIssue[], _signal: AbortSignal) => reply.promise
    );
    let cards = new Map<Finding, FixCard>();
    const queue = fixSession(request)((next) => {
      cards = next;
    });
    queue.update(doc, [issue], settings);
    const old = cards.get(issue)!;
    old.retry();
    t.mock.timers.tick(1);
    assert.equal(request.mock.callCount(), 1);
    const signal = request.mock.calls[0]!.arguments[1];
    queue.update(doc, [{ ...issue }], settings);
    assert.ok(!signal.aborted);
    queue.update(edited, remaining, settings);
    assert.ok(signal.aborted);
    old.retry();
    reply.resolve([{ id: 0, replacement: '' }]);
    await new Promise<void>((done) => setImmediate(done));
    t.mock.timers.tick(15_100);
    assert.equal(request.mock.callCount(), 1);
    assert.deepEqual(
      cards.get(issue)?.fix,
      remaining.length ? { manual: true } : undefined
    );
    queue.stop();
  }
});

test('wait for a slow local lookup, then send only the missing comments to ChatGPT', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const doc = documentOf(
    'We quickly left. He carefully read. They slowly ran.'
  );
  const issues = ['quickly', 'carefully', 'slowly'].map((text) =>
    match(text, doc.textContent.indexOf(text) + 1)
  );
  const requests: FixIssue[][] = [];
  const saved = delayedFixes();
  const lookup = t.mock.fn(async () => saved.promise);
  let cards = new Map<Finding, FixCard>();
  const queue = fixSession(async (batch) => {
    requests.push(batch);
    return batch.map(({ id }) => ({ id, replacement: null }));
  }, lookup)((next) => {
    cards = next;
  });
  queue.update(doc, issues, settings);
  queue.update(doc, issues, settings);
  t.mock.timers.tick(15_100);
  assert.equal(requests.length, 0);
  assert.equal(lookup.mock.callCount(), 1);
  saved.resolve([
    { id: 1, replacement: null },
    { id: 0, replacement: '', approved: true },
  ]);
  await new Promise<void>((done) => setImmediate(done));
  assert.deepEqual(cards.get(issues[0]!)?.fix, { replacement: '' });
  assert.deepEqual(cards.get(issues[1]!)?.fix, { replacement: null });
  assert.deepEqual(requests, [[{ id: 0, ...fixPassage(doc, issues[2]!) }]]);
  queue.stop();
});

test('a restored rewrite must still pass the current local grader before display', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const issue = match('quickly', 4);
  const requests: FixIssue[] = [];
  const shown: (string | null)[] = [];
  const queue = fixSession(
    async (batch) => {
      requests.push(...batch);
      return [{ id: 0, replacement: null }];
    },
    async () => [{ id: 0, replacement: 'slowly', approved: true }]
  )((cards) => {
    const fix = cards.get(issue)!.fix;
    if ('replacement' in fix) shown.push(fix.replacement);
  });
  queue.update(documentOf('We quickly left.'), [issue], settings);
  await new Promise<void>((done) => setImmediate(done));
  assert.deepEqual(shown, []);
  assert.equal(requests.length, 0);
  t.mock.timers.tick(900);
  await new Promise<void>((done) => setImmediate(done));
  assert.deepEqual(requests[0]?.review, {
    replacement: 'slowly',
    problems: ['english.adverb'],
  });
  assert.deepEqual(shown, [null]);
  queue.stop();
});

test('a late lookup cannot attach to edited text and a stopped queue ignores its reply', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const issue = match('quickly', 4);
  const first = delayedFixes();
  const second = delayedFixes();
  const contexts: string[] = [];
  const shown: (string | null)[] = [];
  const request = t.mock.fn(async () => []);
  const queue = fixSession(request, async ([item]) => {
    contexts.push(item!.after);
    return contexts.length === 1 ? first.promise : second.promise;
  })((cards) => {
    const fix = cards.get(issue)!.fix;
    if ('replacement' in fix) shown.push(fix.replacement);
  });
  queue.update(documentOf('We quickly left.'), [issue], settings);
  queue.update(documentOf('We quickly ran.'), [issue], settings);
  first.resolve([{ id: 0, replacement: '', approved: true }]);
  await new Promise<void>((done) => setImmediate(done));
  t.mock.timers.tick(15_100);
  assert.deepEqual(contexts, [' left.', ' ran.']);
  queue.stop();
  second.resolve([{ id: 0, replacement: '', approved: true }]);
  await new Promise<void>((done) => setImmediate(done));
  assert.deepEqual(shown, []);
  assert.equal(request.mock.callCount(), 0);
});

test('a network failure on a new issue cannot hide saved fixes from a later report', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const doc = documentOf('We quickly left. He carefully read.');
  const first = match('quickly', 4);
  const second = match('carefully', doc.textContent.indexOf('carefully') + 1);
  const flush = () => new Promise<void>((done) => setImmediate(done));
  for (const cacheFirst of [true, false]) {
    const pending = delayedFixes();
    const saved = delayedFixes();
    let cards = new Map<Finding, FixCard>();
    const request = t.mock.fn(async () => {
      await pending.promise;
      throw new Error('Offline');
    });
    const queue = fixSession(request, async ([item]) =>
      item!.text === first.text ? [] : saved.promise
    )((next) => {
      cards = next;
    });
    queue.update(doc, [first], settings);
    await flush();
    t.mock.timers.tick(900);
    queue.update(doc, [first, second], settings);
    const load = () =>
      saved.resolve([{ id: 0, replacement: '', approved: true }]);
    if (cacheFirst) load();
    await flush();
    pending.resolve([]);
    await flush();
    if (!cacheFirst) load();
    await flush();
    assert.ok('error' in cards.get(first)!.fix);
    assert.deepEqual(cards.get(second)?.fix, { replacement: '' });
    t.mock.timers.tick(15_100);
    assert.equal(request.mock.callCount(), 1);
    queue.stop();
  }
});

test('wait for two idle seconds after the last edit, even across partial reports', (t) => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'] });
  const requests: FixIssue[][] = [];
  const queue = fixSession(async (issues) => {
    requests.push(issues);
    return issues.map(({ id }) => ({ id, replacement: null }));
  })(() => {});
  const issue = match('quickly', 4);
  queue.update(documentOf('We left.'), [], settings);
  for (const word of ['l', 'le', 'lef', 'left']) {
    queue.pause();
    const doc = documentOf('We quickly ' + word);
    queue.update(doc, [issue], settings);
    t.mock.timers.tick(600);
    queue.update(doc, [issue, { ...issue }], settings);
    t.mock.timers.tick(700);
  }
  t.mock.timers.tick(699);
  assert.equal(requests.length, 0);
  t.mock.timers.tick(1);
  assert.deepEqual(
    requests.map((batch) => batch.map((item) => item.after)),
    [[' left']]
  );
  queue.stop();
});

test('increase the interval between superseded requests, then reset after quiet', (t) => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'] });
  const signals: AbortSignal[] = [];
  const queue = fixSession((_issues, signal) => {
    signals.push(signal);
    return new Promise(() => {});
  })(() => {});
  const issue = match('quickly', 4);
  let text = 'We quickly run';
  queue.update(documentOf(text), [issue], settings);
  t.mock.timers.tick(900);
  assert.equal(signals.length, 1);
  function editAndWait(delay: number) {
    const count = signals.length;
    text += 's';
    queue.update(documentOf(text), [issue], settings);
    assert.ok(signals.at(-1)!.aborted);
    t.mock.timers.tick(delay - 1);
    assert.equal(signals.length, count);
    t.mock.timers.tick(1);
    assert.equal(signals.length, count + 1);
  }
  for (const delay of [5_000, 10_000, 15_000, 15_000]) editAndWait(delay);
  t.mock.timers.tick(30_000);
  editAndWait(2_000);
  queue.stop();
});

test('an unaffected request can finish during typing without dispatching its review early', async (t) => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'] });
  const issue = match('quickly', 4);
  const rounds: boolean[] = [];
  const shown: boolean[] = [];
  const queue = fixSession(async ([item]) => {
    rounds.push(!!item!.review);
    return [{ id: 0, replacement: '', approved: !!item!.review }];
  })((cards) => {
    const fix = cards.get(issue)!.fix;
    if ('pending' in fix && !fix.waiting) shown.push(!!fix.reviewing);
  });
  queue.update(documentOf('We quickly left.'), [issue], settings);
  t.mock.timers.tick(900);
  queue.update(documentOf('We quickly left. Then'), [issue], settings);
  await new Promise<void>((done) => setImmediate(done));
  t.mock.timers.tick(4_999);
  assert.deepEqual(rounds, [false]);
  assert.ok(!shown.includes(true));
  t.mock.timers.tick(1);
  await new Promise<void>((done) => setImmediate(done));
  assert.deepEqual(rounds, [false, true]);
  assert.ok(shown.includes(true));
  queue.stop();
});

test('back off even after a completed request, without delaying an explicit retry', async (t) => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'] });
  let count = 0;
  const issue = match('quickly', 4);
  let card: FixCard | undefined;
  const queue = fixSession(async () => {
    if (++count === 2) throw new Error('offline');
    return [{ id: 0, replacement: null }];
  })((cards) => {
    card = cards.get(issue);
  });
  queue.update(documentOf('We quickly left.'), [issue], settings);
  t.mock.timers.tick(900);
  await new Promise<void>((done) => setImmediate(done));
  queue.update(documentOf('We quickly left home.'), [issue], settings);
  t.mock.timers.tick(4_999);
  assert.equal(count, 1);
  t.mock.timers.tick(1);
  await new Promise<void>((done) => setImmediate(done));
  assert.equal(count, 2);
  assert.ok(card && 'error' in card.fix);
  card.retry();
  t.mock.timers.tick(1);
  assert.equal(count, 3);
  queue.stop();
});

test('cancel queued work and ignore late results after the last issue is removed', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const reply = Promise.resolve([{ id: 0, replacement: 'obsolete' }]);
  const send = t.mock.fn((_issues: FixIssue[], _signal: AbortSignal) => reply);
  const publish = t.mock.fn((_cards: Map<Finding, FixCard>) => {});
  const queue = fixSession(send)(publish);
  const doc = documentOf('We quickly left.');
  const issue = match('quickly', 4);
  queue.update(doc, [issue], settings);
  const queued = publish.mock.calls.at(-1)!.arguments[0].get(issue)!.fix;
  assert.ok('pending' in queued && queued.waiting);
  t.mock.timers.tick(1000);
  const sending = publish.mock.calls.at(-1)!.arguments[0].get(issue)!.fix;
  assert.ok('pending' in sending && !sending.waiting);
  queue.update(doc, [], settings);
  assert.ok(send.mock.calls[0]!.arguments[1].aborted);
  await reply;
  assert.equal(publish.mock.callCount(), 3);
  assert.equal(publish.mock.calls.at(-1)!.arguments[0].size, 0);
  queue.stop();
});

test('a longer quote must match exactly once around the actual highlight', () => {
  const doc = documentOf('It is a very small bridge.');
  const state = EditorState.create({ doc });
  const issue = match('very', 9, 'english.intensifier');
  const passage = fixPassage(doc, issue)!;
  const result = fixTransaction(state, issue, passage, 'tiny', 'very small');
  assert.ok(result);
  assert.equal(state.apply(result).doc.textContent, 'It is a tiny bridge.');
  for (const quote of [
    'small',
    'very large',
    'very sma',
    's a very small',
    'bridge.',
    'It is',
    'very small bridge!',
  ]) {
    assert.equal(
      fixTransaction(state, issue, passage, 'tiny', quote),
      undefined
    );
  }
  assert.equal(
    fixTransaction(state, issue, passage, '', 'very small'),
    undefined
  );
  const repeated = documentOf('It is a very small, very small bridge.');
  assert.equal(
    fixTransaction(
      EditorState.create({ doc: repeated }),
      issue,
      fixPassage(repeated, issue)!,
      'tiny',
      'very small'
    ),
    undefined
  );
});

test('inline code limits shared context without hiding other edits in the sentence', () => {
  const paragraph = (end: string) =>
    schema.node('doc', null, [
      schema.node('paragraph', null, [
        schema.text('We quickly chose '),
        schema.text('private. name', [schema.marks.code.create()]),
        schema.text(end),
      ]),
    ]);
  const issue = match('quickly', 4);
  const old = fixPassage(paragraph(' and really liked it.'), issue)!;
  const changed = paragraph(' and liked it.');
  assert.equal(old.after, ' chose ');
  assert.doesNotMatch(JSON.stringify(old), /private|name|liked/);
  assert.equal(
    fixTransaction(EditorState.create({ doc: changed }), issue, old, ''),
    undefined
  );
  const elsewhere = paragraph(' and really liked it. More text.');
  assert.deepEqual(fixPassage(elsewhere, issue), old);
});

test('a rewrite that copies an untouched phrase needs a new review, even on a cache hit', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const sentence = 'I was really hurt by the resolution.';
  const doc = documentOf(sentence);
  const issue = match('really', 7, 'english.intensifier');
  const partial = {
    original: 'I was really hurt',
    replacement: 'The resolution hurt me',
  };
  const complete = {
    original: sentence,
    replacement: 'The resolution hurt me.',
  };
  const state = EditorState.create({ doc });
  const passage = fixPassage(doc, issue)!;
  assert.equal(
    fixTransaction(
      state,
      issue,
      passage,
      partial.replacement,
      partial.original
    ),
    undefined
  );
  const shown: (string | null)[] = [];
  const reviews: FixIssue['review'][] = [];
  const queue = fixSession(
    async ([item]) => {
      reviews.push(item!.review);
      return [{ id: 0, ...complete, approved: reviews.length === 2 }];
    },
    async () => [{ id: 0, ...partial, approved: true }]
  )((cards) => {
    const fix = cards.get(issue)!.fix;
    if ('replacement' in fix) shown.push(fix.replacement);
  });
  queue.update(doc, [issue], settings);
  await new Promise<void>((done) => setImmediate(done));
  assert.deepEqual(shown, []);
  t.mock.timers.tick(1000);
  await new Promise<void>((done) => setImmediate(done));
  assert.deepEqual(reviews, [
    { ...partial, problems: [], copiesContext: true },
    { ...complete, problems: [] },
  ]);
  assert.deepEqual(shown, [complete.replacement]);
  const tr = fixTransaction(
    state,
    issue,
    passage,
    complete.replacement,
    complete.original
  );
  assert.equal(tr?.doc.textContent, complete.replacement);
  queue.stop();
});

test('applying a distant change in the same sentence retires the old fix without sharing more text', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const start =
    'We quickly took the path along the river past the stone bridge, through the open fields of the old farm and up the wooded hillside to the lookout above the lake on the far side of town ';
  const checks: typeof settings = {
    ...settings,
    disabled: ['difficulty.hard', 'difficulty.veryHard'],
  };
  const doc = documentOf(start + 'and really enjoyed the walk.');
  const state = EditorState.create({ doc });
  const first = match('quickly', 4);
  const second = match('really', start.length + 5, 'english.intensifier');
  const requests: FixIssue[] = [];
  let cards = new Map<Finding, FixCard>();
  const queue = fixSession(async (batch) => {
    requests.push(...batch);
    return batch.map(({ id, review }) => ({
      id,
      approved: !!review,
      replacement: '',
    }));
  })((next) => {
    cards = next;
  });
  queue.update(doc, [first, second], checks);
  t.mock.timers.tick(1000);
  await new Promise<void>((done) => setImmediate(done));
  assert.deepEqual(cards.get(first)?.fix, { replacement: '' });
  assert.deepEqual(cards.get(second)?.fix, { replacement: '' });
  const stale = cards.get(first)!.passage;
  const tr = fixTransaction(state, second, cards.get(second)!.passage, '')!;
  const edited = state.apply(tr);
  assert.equal(fixPassage(edited.doc, first)?.after, stale.after);
  assert.equal(stale.after.length, 160);
  assert.equal(fixTransaction(edited, first, stale, ''), undefined);
  queue.update(edited.doc, [first], checks);
  assert.ok('pending' in cards.get(first)!.fix);
  t.mock.timers.tick(15_100);
  await new Promise<void>((done) => setImmediate(done));
  assert.deepEqual(
    requests.filter((item) => !item.review).map((item) => item.text),
    ['quickly', 'really', 'quickly']
  );
  assert.deepEqual(cards.get(first)?.fix, { replacement: '' });
  queue.stop();
});

test('check the exact edit in context, preserving old warnings and detecting a change of issue type or occurrence', () => {
  const doc = documentOf('They quickly left. They slowly returned.');
  const state = EditorState.create({ doc });
  const issue = match('quickly', 6);
  const change = (replacement: string, original?: string) =>
    fixTransaction(
      state,
      issue,
      fixPassage(doc, issue)!,
      replacement,
      original
    )!;
  assert.deepEqual(reviewProblems(change(''), issue, settings), []);
  assert.deepEqual(reviewProblems(change('slowly'), issue, settings), [
    'english.adverb',
  ]);
  const passive = change('They were given the box.', 'They quickly left.');
  assert.deepEqual(reviewProblems(passive, issue, settings), [
    'english.passive',
  ]);
  assert.deepEqual(
    reviewProblems(passive, issue, {
      ...settings,
      disabled: ['english.passive'],
    }),
    []
  );
  assert.equal(doc.textContent, 'They quickly left. They slowly returned.');
  const longer = change(
    'They took the first bus from the port to the next town.',
    'They quickly left.'
  );
  assert.deepEqual(
    reviewProblems(longer, issue, {
      target: { hard: 1, veryHard: 2 },
      disabled: [],
    }),
    ['difficulty.veryHard']
  );
  assert.deepEqual(reviewProblems(longer, issue, settings), []);
});

test('a short phrase fix can leave a pre-existing hard sentence around it', () => {
  const sentence =
    'When the village council met on Friday to discuss the construction of a very small bridge over the river that divides the village into two separate neighborhoods, the members decided to ask the county for additional funding before construction could begin.';
  const doc = documentOf(sentence);
  const issue = match(
    'very',
    sentence.indexOf('very') + 1,
    'english.intensifier'
  );
  const tr = fixTransaction(
    EditorState.create({ doc }),
    issue,
    fixPassage(doc, issue)!,
    'tiny',
    'very small'
  )!;
  assert.deepEqual(reviewProblems(tr, issue, settings), []);
});

test('each revision gets graded and only the exact approved version can appear, with no round limit', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const doc = documentOf('We quickly left.');
  const issue = match('quickly', 4);
  const drafts = ['slowly', 'carefully', 'quietly', 'suddenly', 'swiftly', ''];
  const shown: (string | null)[] = [];
  const phases: string[] = [];
  const problems: string[][] = [];
  let round = 0;
  const queue = fixSession(async (items) => {
    assert.equal(items.length, 1);
    const { id, review } = items[0]!;
    if (review) {
      problems.push(review.problems);
      assert.equal(review.replacement, drafts[round - 1]);
      assert.deepEqual(shown, []);
    }
    if (round === drafts.length)
      return [{ id, replacement: '', approved: true }];
    return [{ id, replacement: drafts[round++]!, approved: false }];
  })((cards) => {
    const fix = cards.get(issue)!.fix;
    if ('pending' in fix) {
      const phase = fix.waiting
        ? 'waiting'
        : fix.reviewing
          ? 'reviewing'
          : 'drafting';
      if (phases.at(-1) !== phase) phases.push(phase);
    }
    if ('replacement' in fix) shown.push(fix.replacement);
  });
  queue.update(doc, [issue], settings);
  t.mock.timers.tick(1000);
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.deepEqual(problems, [
    ...drafts.slice(1).map(() => ['english.adverb']),
    [],
  ]);
  assert.deepEqual(phases, ['waiting', 'drafting', 'reviewing']);
  assert.deepEqual(shown, ['']);
  queue.stop();
});

test('withhold a failed, altered, declined or cycling draft even if a reply calls it approved', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const doc = documentOf('We quickly left.');
  const issue = match('quickly', 4);
  for (const replies of [
    [{ replacement: '', approved: true }],
    [{ replacement: 'slowly' }, { replacement: 'slowly', approved: true }],
    [{ replacement: '' }, { replacement: 'fast', approved: true }],
    [{ replacement: '' }, { replacement: null, approved: false }],
    [
      { replacement: 'slowly' },
      { replacement: 'carefully' },
      { replacement: 'slowly' },
    ],
  ]) {
    let calls = 0;
    const shown: (string | null)[] = [];
    const queue = fixSession(async () => {
      const result = replies[calls++]!;
      return [{ id: 0, ...result }];
    })((cards) => {
      const fix = cards.get(issue)!.fix;
      if ('replacement' in fix) shown.push(fix.replacement);
    });
    queue.update(doc, [issue], settings);
    t.mock.timers.tick(1000);
    await new Promise<void>((resolve) => setImmediate(resolve));
    assert.equal(calls, replies.length);
    assert.deepEqual(shown, [null]);
    queue.stop();
  }
});

test('a change to the enabled checks cancels a pending approval and regrades under the new settings', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const doc = documentOf('We quickly left.');
  const issue = match('quickly', 4);
  const original = 'We quickly left.';
  const replacement = 'We were given the box.';
  let resolve!: () => void;
  const waiting = new Promise<void>((done) => {
    resolve = done;
  });
  let active: AbortSignal | undefined;
  const problems: string[][] = [];
  const shown: (string | null)[] = [];
  const queue = fixSession(async (items, signal) => {
    const review = items[0]!.review;
    if (!review) return [{ id: 0, original, replacement }];
    problems.push(review.problems);
    if (!review.problems.length) {
      active = signal;
      await waiting;
    }
    return [{ id: 0, original, replacement, approved: true }];
  })((cards) => {
    const fix = cards.get(issue)!.fix;
    if ('replacement' in fix) shown.push(fix.replacement);
  });
  queue.update(doc, [issue], { ...settings, disabled: ['english.passive'] });
  t.mock.timers.tick(1000);
  await new Promise<void>((done) => setImmediate(done));
  assert.equal(active?.aborted, false);
  queue.update(doc, [issue], settings);
  assert.equal(active?.aborted, true);
  resolve();
  t.mock.timers.tick(1000);
  await new Promise<void>((done) => setImmediate(done));
  assert.deepEqual(problems, [[], ['english.passive']]);
  assert.deepEqual(shown, [null]);
  queue.stop();
});

test('a cached approval cannot create a hard sentence by merging it with the next sentence', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const issue = match('quickly', 4);
  const original = 'We quickly left.';
  const replacement = 'We left';
  const strict = { target: { hard: 1, veryHard: 2 }, disabled: [] };
  const requests: FixIssue[] = [];
  const session = fixSession(async ([item]) => {
    requests.push(item!);
    if (item!.review?.problems.length) return [{ id: 0, replacement: null }];
    return [{ id: 0, original, replacement, approved: !!item!.review }];
  });
  async function open(text: string) {
    const shown: (string | null)[] = [];
    const queue = session((cards) => {
      const fix = cards.get(issue)!.fix;
      if ('replacement' in fix) shown.push(fix.replacement);
    });
    queue.update(documentOf(text), [issue], strict);
    t.mock.timers.tick(1000);
    await new Promise<void>((resolve) => setImmediate(resolve));
    queue.stop();
    return shown;
  }
  assert.deepEqual(await open(original), [replacement]);
  const next = ' The team met to plan the trip to the coast.';
  assert.deepEqual(await open(original + next), [null]);
  assert.deepEqual(requests.at(-1)?.review?.problems, ['difficulty.veryHard']);
  assert.deepEqual(await open(original), [replacement]);
  assert.equal(requests.length, 3);
  assert.ok(requests.every((item) => item.after === ' left.'));
});
