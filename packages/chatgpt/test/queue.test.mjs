// The fixes of a document, compared with the original's: random texts, edits, reports, clicks, answers and times.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { UserError } from '../../../apps/page/src/editor/locale.ts';
import { build } from '../../../tools/bloodjs/test/build.mjs';
import { Screen, Writing, cardOf, rulesOf, someDraft } from './documents.mjs';
import { fixSession } from './original.mjs';
import { below, pick, seed } from './random.mjs';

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
  const screen = new Screen();
  let cards = new Map();
  let theirs = session((next) => (cards = next));
  const ours = version.start();
  let timer;

  function tell(name, ...input) {
    const asks = [];
    const needsClock = name !== 'pause';
    version[name](ours, ...input, asks, ...(needsClock ? [clock] : []));
    for (const ask of asks) {
      if (ask.$ === 'After') timer = clock.ms + ask.ms;
      else if (ask.$ === 'Forget') timer = undefined;
      else if (ask.$ === 'Try')
        tell('tried', ask.id, screen.tryOut(ask.trials));
      else assert.fail(ask.$);
    }
  }
  return {
    report(saved, { doc, issues, settings }) {
      screen.show({ doc, issues, settings });
      theirs.update(doc, issues, settings);
      tell('report', screen.report(), saved);
    },
    pause() {
      theirs.pause();
      tell('pause');
    },
    want(mark) {
      cards.get(screen.issues[mark])?.retry();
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
      timer = undefined;
      screen.close();
    },
    close: () => theirs.stop(),
    batch: () => version.batch(ours),
    cards: () => [
      screen.issues.map((issue) => cardOf(cards.get(issue)?.fix)),
      screen.issues.map((_, id) => {
        const card = version.card(ours, id);
        if (card?.$ === 'Failed') return { error: 'Offline' };
        return card?.$ === 'Fix' ? card.draft : card;
      }),
    ],
  };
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
    for (let run = 0; run < 12; run += 1) {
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
      const writing = new Writing(below(6) === 0);
      let isPaused = true;
      let note;
      const report = (issues = writing.issues) => {
        isPaused = false;
        queues.report(saved, { ...writing, issues });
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
        seen.fixes += theirs.filter((card) => card?.replacement).length;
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
          reject(new UserError('Offline'));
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
                rulesOf(writing.settings),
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

      report();
      for (let step = 0; step < 80; step += 1) {
        note = `seed ${seed}, run ${run}, step ${step}`;
        await compare();
        const kind = below(20);
        if (kind < 8 && request) await answer();
        else if (kind < 11) await pass(pick([1, 300, 900, 2000, 5000, 31_000]));
        else if (kind < 14) {
          queues.pause();
          isPaused = true;
          writing.edit();
          if (below(3)) await pass(pick([0, 1, 40, 700]));
          if (request && !below(3)) await answer();
          writing.check();
          if (!below(4)) {
            // The findings of a long text come in parts. The original tries
            // drafts again right away only when it has time between them.
            const { issues } = writing;
            report(issues.slice(0, below(issues.length + 1)));
            await compare();
          }
          report();
        } else if (kind < 16) {
          const marks = [...writing.issues.keys()];
          if (marks.length && !isPaused) {
            queues.want(pick(marks));
            seen.clicks += 1;
          }
        } else if (kind === 16) {
          writing.dismiss();
          report();
        } else if (kind === 17 && !below(3)) {
          writing.adjust();
          queues.pause();
          writing.check();
          report();
        } else if (kind === 18 && !below(3)) {
          queues.reopen();
          request = undefined;
          if (below(2)) writing.edit();
          writing.check();
          report();
        }
        await compare();
      }
      queues.close();
    }
    const { requests, reviews, fixes, clicks, aborted } = seen;
    assert.ok(
      requests > 50 && reviews > 15 && fixes > 50 && clicks > 15 && aborted > 0,
      `seed ${seed}: ${JSON.stringify(seen)}`
    );
  });
