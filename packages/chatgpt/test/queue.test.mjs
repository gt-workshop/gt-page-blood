// The fixes of a document, compared with the original's: random texts, edits, reports, clicks, answers and times.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { build } from '../../../tools/bloodjs/test/build.mjs';
import {
  analyze,
  fixPassage,
  fixSession,
  projectWith,
  reviewProblems,
  schema,
  textChanges,
} from './original.mjs';
import { below, pick, rarely, seed } from './random.mjs';

const { EditorState } = createRequire(
  new URL('../../../apps/page/package.json', import.meta.url)
)('prosemirror-state');

const built = await build(
  `
pub fn start() -> chatgpt.Queue { chatgpt.Queue.new() }
pub fn turn_to_another(mut q: chatgpt.Queue) { q.turn_to_another() }
pub fn empty() -> chatgpt.Cache { chatgpt.Cache {} }
pub fn keep(mut c: chatgpt.Cache, p: chatgpt.Passage, r: chatgpt.Rules, fix: Option<chatgpt.Draft>) needs { std.sys.Clock } {
    c.put(chatgpt.key_of(p, r.text()), fix.clone())
}
pub fn report(mut q: chatgpt.Queue, r: chatgpt.Report, mut c: chatgpt.Cache, mut asks: Vec<chatgpt.Ask>) needs { std.sys.Clock } {
    q.report(r, mut c, mut asks)
}
pub fn pause(mut q: chatgpt.Queue, mut asks: Vec<chatgpt.Ask>) { q.pause(mut asks) }
pub fn calm_down(mut q: chatgpt.Queue, mut asks: Vec<chatgpt.Ask>) needs { std.sys.Clock } { q.calm_down(mut asks) }
pub fn want(mut q: chatgpt.Queue, mark: u32, mut asks: Vec<chatgpt.Ask>) needs { std.sys.Clock } { q.want(mark, mut asks) }
pub fn tried(mut q: chatgpt.Queue, id: u32, found: Vec<Option<Vec<str>>>, mut asks: Vec<chatgpt.Ask>) needs { std.sys.Clock } {
    q.tried(id, found, mut asks)
}
pub fn answered(mut q: chatgpt.Queue, id: u32, replies: Vec<chatgpt.Reply>, mut asks: Vec<chatgpt.Ask>) needs { std.sys.Clock } {
    q.answered(id, .Ok(replies.clone()), mut asks)
}
pub fn failed(mut q: chatgpt.Queue, id: u32, mut asks: Vec<chatgpt.Ask>) needs { std.sys.Clock } { q.answered(id, .Err(.Connection), mut asks) }
pub fn batch(q: chatgpt.Queue) -> Option<chatgpt.Batch> { q.batch() }
pub fn card(q: chatgpt.Queue, mark: u32) -> Option<chatgpt.Card> { q.card(mark) }`,
  ['chatgpt']
);

const sentences = [
  'We quickly left.',
  'They quickly left.',
  'It is a very small bridge.',
  'The bridge was built by the town.',
  'We utilize a pencil.',
  'I think we can perhaps leave.',
  'She really liked the quiet walk.',
  'The team met on Friday.',
  'He carefully read the long letter.',
  'When the village council met on Friday to discuss the construction of a very small bridge over the river that divides the village into two separate neighborhoods, the members decided to ask the county for additional funding.',
];
const paragraph = (text) =>
  text
    ? schema.node('paragraph', null, schema.text(text))
    : schema.node('paragraph');
const someText = (most) =>
  Array.from({ length: 1 + below(most) }, () => pick(sentences)).join(' ');
const filler = (size) =>
  schema.node('code_block', null, schema.text('x'.repeat(size)));

/** The blocks of another version of a text. Those that stay the same are the same nodes. */
function edited(blocks) {
  const next = [...blocks];
  const at = below(next.length);
  const text = next[at].textContent;
  const kind = below(8);
  if (kind === 0) next.splice(at, 0, paragraph(someText(2)));
  else if (kind === 1 && next.length > 1) next.splice(at, 1);
  else if (kind === 2) next.push(next.splice(at, 1)[0]);
  else if (kind === 3) next[at] = paragraph(pick(sentences) + ' ' + text);
  else if (kind === 4) next[at] = paragraph(text + ' ' + pick(sentences));
  else if (kind === 5) next[at] = paragraph(text.replace(/\w+/, 'Perhaps'));
  else if (kind === 6) next[at] = paragraph(text.replace(/ \S+$/, ''));
  else next[at] = paragraph(text + 's');
  return next;
}

const defaults = { target: { hard: 10, veryHard: 14 }, disabled: [] };
const someSettings = () =>
  pick([
    defaults,
    { ...defaults, disabled: ['english.adverb'] },
    { target: { hard: 1, veryHard: 2 }, disabled: [] },
  ]);

/** A draft that ChatGPT could write for a passage, or a quote that doesn't fit. */
function someDraft({ text, before, after }) {
  const word = pick(['', '', 'slowly', 'now', 'small', 'We left', 'was made']);
  const source = before + text + after;
  const from = before.length - (before.match(/\S* ?$/)?.[0].length ?? 0);
  const to = before.length + text.length + after.match(/^ ?\S*/)[0].length;
  const quote = rarely(8, source.slice(from, to), [source, before, 'nowhere']);
  if (below(3) && word !== text) return { replacement: word };
  return { replacement: word || 'so', original: quote || text };
}

/** What the original's app answers for a question, and what ours does. */
function someReply({ passage, review }, isClean) {
  const nothing = { replacement: null, approved: false };
  if (!review) {
    if (!below(4))
      return [{ replacement: null }, { $: 'Nothing', isDecided: true }];
  } else if (isClean && below(3)) {
    return [
      { ...review.draft, approved: true },
      { $: 'Approved', draft: review.draft },
    ];
  } else if (below(2)) {
    const isDecided = !!below(3);
    return [
      { ...nothing, ...(isDecided && { declined: true }) },
      { $: 'Nothing', isDecided },
    ];
  }
  const draft = someDraft(passage);
  return [draft, { $: 'Change', draft }];
}

/** Both versions with the same document in front of them. */
function bothQueues(version, clock, session) {
  const numbers = new WeakMap();
  let paragraphs = 0;
  const numberOf = (node) => {
    if (!numbers.has(node)) numbers.set(node, (paragraphs += 1));
    return numbers.get(node);
  };
  let [doc, issues, settings, versions] = [undefined, [], defaults, 0];
  let cards = new Map();
  let theirs = session((next) => (cards = next));
  let ours = version.start();
  let timer;

  function tryIt({ mark, edit }) {
    const issue = issues[mark];
    const from = issue.from - edit.before;
    const to = issue.to + edit.after;
    const { tr } = EditorState.create({ doc });
    const text = doc.textBetween(from, to);
    if (!edit.replacement) tr.delete(from, to);
    else
      for (const { at, end, ...old } of textChanges(
        text,
        edit.replacement
      ).reverse())
        tr.insertText(
          edit.replacement.slice(at, end),
          from + old.from,
          from + old.to
        );
    return reviewProblems(tr, issue, settings);
  }
  function tell(name, ...input) {
    const asks = [];
    const needsClock = name !== 'pause';
    version[name](ours, ...input, asks, ...(needsClock ? [clock] : []));
    for (const ask of asks) {
      if (ask.$ === 'After') timer = clock.ms + ask.ms;
      else if (ask.$ === 'Forget') timer = undefined;
      else if (ask.$ === 'Try') tell('tried', ask.id, ask.trials.map(tryIt));
      else assert.fail(ask.$);
    }
  }
  return {
    report(saved, next) {
      if (next.doc !== doc) versions += 1;
      ({ doc, issues, settings } = next);
      theirs.update(doc, issues, settings);
      const marks = issues.flatMap((issue, id) => {
        const found = fixPassage(doc, issue);
        if (!found) return [];
        const { type: check, sentenceKey: sentence, ...passage } = found;
        const start = doc.resolve(issue.from);
        const place = {
          paragraph: numberOf(start.parent),
          at: start.parentOffset,
        };
        return [{ id, passage: { ...passage, check, sentence }, ...place }];
      });
      const size = doc.content.size;
      tell(
        'report',
        { version: versions, size, rules: rulesOf(settings), marks },
        saved
      );
    },
    pause() {
      theirs.pause();
      tell('pause');
    },
    want(mark) {
      cards.get(issues[mark])?.retry();
      tell('want', mark);
    },
    answered: (id, replies) => tell('answered', id, replies),
    failed: (id) => tell('failed', id),
    /** When ours does something by itself, if that is before `end`. */
    due: (end) => (timer !== undefined && timer <= end ? timer : undefined),
    wake() {
      timer = undefined;
      tell('calmDown');
    },
    reopen() {
      theirs.stop();
      theirs = session((next) => (cards = next));
      version.turnToAnother(ours);
      [timer, doc] = [undefined, undefined];
    },
    close: () => theirs.stop(),
    batch: () => version.batch(ours),
    cards: () => [
      issues.map((issue) => cardOf(cards.get(issue)?.fix)),
      issues.map((_, id) => {
        const card = version.card(ours, id);
        return card?.$ === 'Fix' ? card.draft : (card?.$ ?? card);
      }),
    ],
  };
}
const rulesOf = ({ target, disabled }) => ({ ...target, disabled });
function cardOf(fix) {
  if (!fix) return undefined;
  if ('manual' in fix) return 'Manual';
  if ('queued' in fix) return 'Queued';
  if ('error' in fix) return 'Failed';
  if ('replacement' in fix) return fix.replacement === null ? 'Nothing' : fix;
  assert.ok(!fix.saved);
  return fix.waiting ? 'Waiting' : fix.reviewing ? 'Reviewing' : 'Drafting';
}

const plain = (value) => JSON.parse(JSON.stringify(value));
const rounds = async (most) => {
  for (let i = 0; i < most; i += 1) await new Promise(setImmediate);
};

for (const name of ['fast', 'checked'])
  test(`a document gets the same fixes at the same times, ${name}`, async (t) => {
    const started = 1e12;
    t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: started });
    const clock = {
      get ms() {
        return Date.now();
      },
      now: () => (Date.now() - started) * 1e6,
      wall: () => ({ ns: Date.now() * 1e6 }),
      sleep() {},
    };
    const version = built[name];
    const seen = { requests: 0, reviews: 0, fixes: 0, clicks: 0, aborted: 0 };
    for (let run = 0; run < 25; run += 1) {
      const saved = version.empty();
      const decisions = new Map();
      const keyOf = (config, { type, text, before, after, sentenceKey }) =>
        JSON.stringify([config, type, text, before, after, sentenceKey]);
      let request;
      const session = fixSession(
        (issues, signal, config) =>
          new Promise((resolve, reject) => {
            assert.ok(!request || request.signal.aborted, 'one at a time');
            request = { issues, signal, config, resolve, reject };
          }),
        async (issues, _, config) => {
          // The app's other process answers later than the local checks. In
          // the other order the original leaves these fixes for the timer.
          await rounds(4);
          return issues.flatMap(({ id, ...passage }) => {
            const fix = decisions.get(keyOf(config, passage));
            return fix ? [{ id, ...fix }] : [];
          });
        }
      );
      const queues = bothQueues(version, clock, session);
      const isLarge = below(6) === 0;
      let blocks = Array.from({ length: 1 + below(4) }, () =>
        paragraph(someText(3))
      );
      if (isLarge)
        blocks.push(
          pick([
            filler(40_000),
            paragraph(Array(45).fill('We quickly left.').join(' ')),
          ])
        );
      let settings = defaults;
      let [doc, all, isPaused] = [undefined, [], true];
      let note;
      const grade = () => {
        doc = schema.node('doc', null, blocks);
        all = analyze({
          snapshot: projectWith(doc, () => []),
          settings,
        }).issues;
      };
      const report = (issues) => {
        isPaused = false;
        queues.report(saved, { doc, issues, settings });
      };
      /** Compares what both want to know now, and what they show. */
      const compare = async () => {
        // Time for two lookups and the local checks after them.
        await rounds(16);
        if (request?.signal.aborted) {
          request = undefined;
          seen.aborted += 1;
        }
        const batch = queues.batch();
        const wanted = request?.issues.map(({ id: _, review, ...passage }) => {
          const { type: check, sentenceKey: sentence, ...rest } = passage;
          const { problems, copiesContext: __, ...draft } = review ?? {};
          return {
            passage: {
              ...rest,
              check,
              ...(sentence !== undefined && { sentence }),
            },
            ...(review && { review: { draft, problems } }),
          };
        });
        assert.deepEqual(
          batch && plain(batch.questions),
          wanted && plain(wanted),
          note
        );
        if (isPaused) return;
        const [theirs, ours] = queues.cards();
        assert.deepEqual(plain(ours), plain(theirs), note);
        seen.fixes += theirs.filter((card) => typeof card === 'object').length;
      };
      /** Lets time pass. Ours says when it wants to do something, and the original has to agree. */
      const pass = async (ms) => {
        const end = Date.now() + ms;
        for (let at = queues.due(end); at !== undefined; at = queues.due(end)) {
          if (at - 1 > Date.now()) {
            t.mock.timers.tick(at - 1 - Date.now());
            await compare();
          }
          t.mock.timers.tick(at - Date.now());
          queues.wake();
          await compare();
        }
        t.mock.timers.tick(end - Date.now());
        await compare();
      };
      const answer = async () => {
        const { issues, config, resolve, reject } = request;
        const { id, questions } = queues.batch();
        request = undefined;
        if (!below(8)) {
          reject(new Error('Offline'));
          queues.failed(id);
          return compare();
        }
        const replies = questions.map((question, i) => {
          const { review } = issues[i];
          const isClean =
            review && !review.problems.length && !review.copiesContext;
          const [theirs, ours] = someReply(question, isClean);
          // The app keeps what is decided before the page hears of it.
          if (!review?.problems.length) {
            const draft = ours.$ === 'Approved' ? ours.draft : undefined;
            if (draft || ours.isDecided) {
              const fix = draft
                ? { ...draft, approved: true }
                : { replacement: null };
              decisions.set(keyOf(config, issues[i]), fix);
              version.keep(
                saved,
                question.passage,
                rulesOf(settings),
                draft,
                clock
              );
            }
          }
          return [{ id: i, ...theirs }, ours];
        });
        seen.requests += 1;
        if (questions[0].review) seen.reviews += 1;
        resolve(replies.map(([theirs]) => theirs).reverse());
        queues.answered(
          id,
          replies.map(([, ours]) => ours)
        );
        await compare();
      };

      grade();
      report(all);
      for (let step = 0; step < 90; step += 1) {
        note = `seed ${seed}, run ${run}, step ${step}`;
        await compare();
        const kind = below(20);
        if (kind < 8 && request) await answer();
        else if (kind < 11) await pass(pick([1, 300, 900, 2000, 5000, 31_000]));
        else if (kind < 14) {
          queues.pause();
          isPaused = true;
          blocks = edited(blocks);
          if (below(3)) await pass(pick([0, 1, 40, 700]));
          if (request && !below(3)) await answer();
          grade();
          if (!below(4)) {
            // The findings of a long text come in parts. The original tries
            // drafts again right away only when it has time between them.
            report(all.slice(0, below(all.length + 1)));
            await compare();
          }
          report(all);
        } else if (kind < 16) {
          const marks = [...all.keys()];
          if (marks.length && !isPaused) {
            queues.want(pick(marks));
            seen.clicks += 1;
          }
        } else if (kind === 16) {
          // Somebody dismisses a comment.
          all = all.filter(() => below(6));
          report(all);
        } else if (kind === 17 && !below(3)) {
          settings = someSettings();
          queues.pause();
          grade();
          report(all);
        } else if (kind === 18 && !below(3)) {
          queues.reopen();
          request = undefined;
          if (below(2)) blocks = edited(blocks);
          grade();
          report(all);
        }
        await compare();
      }
      queues.close();
    }
    const { requests, reviews, fixes, clicks, aborted } = seen;
    assert.ok(
      requests > 150 &&
        reviews > 50 &&
        fixes > 100 &&
        clicks > 50 &&
        aborted > 3,
      `seed ${seed}: ${JSON.stringify(seen)}`
    );
  });
