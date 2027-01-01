// ChatGPT for both versions: they have to ask it the same, and it answers both the same.
import { someDraft } from '../../../../chatgpt/test/documents.mjs';
import { below } from '../../../../chatgpt/test/random.mjs';
import { OFFLINE, STOPPED } from './ours.mjs';
import { UserError, fixSession } from './theirs.mjs';

/** How long the original's app waits for an answer, outside of the page (`apps/desktop/src/chatgpt.ts`). */
const PATIENCE_MS = 120_000;

const keyOf = (config, { type, text, before, after, sentenceKey }) =>
  JSON.stringify([config, type, text, before, after, sentenceKey]);

export class ChatGPT {
  /** What is decided, which the original's app keeps outside of the page. Ours does that itself. */
  #decisions = new Map();
  #request;
  /** For the original's page. */
  session = fixSession(
    (issues, signal, config) =>
      new Promise((resolve, reject) => {
        const request = { issues, signal, config, resolve, reject };
        this.#request = request;
        setTimeout(() => this.#giveUp(request), PATIENCE_MS);
      }),
    async (issues, _, config) => {
      // The app's other process answers later than the local checks. In the other order the original leaves these fixes for
      // the timer.
      for (let i = 0; i < 50; i++) await undefined;
      return issues.flatMap(({ id, ...passage }) => {
        const fix = this.#decisions.get(keyOf(config, passage));
        return fix ? [{ id, ...fix }] : [];
      });
    }
  );

  #giveUp(request) {
    if (this.#request !== request) return;
    this.#request = undefined;
    request.reject(new UserError(STOPPED));
  }
  /** What the original asks now, in the words of ours. */
  asked() {
    if (this.#request?.signal.aborted) this.#request = undefined;
    return this.#request?.issues.map(({ id: _, review, ...passage }) => {
      const { type: check, sentenceKey: sentence, ...rest } = passage;
      const { problems, copiesContext: __, ...draft } = review ?? {};
      return {
        passage: { ...rest, check, sentence },
        review: review && { draft, problems },
      };
    });
  }
  /** Answers both, or can't be reached. */
  answer(ours) {
    const { issues, config, resolve, reject } = this.#request;
    const questions = this.asked();
    this.#request = undefined;
    if (!below(8)) {
      reject(new UserError(OFFLINE));
      return ours.answer();
    }
    const replies = issues.map((issue, i) => {
      const [fix, reply] = someReply(issue, questions[i]);
      // What is decided is kept before the page hears of it, unless a check had something against the draft.
      const isFinal =
        fix.approved || fix.declined || !(issue.review || fix.replacement);
      if (isFinal && !issue.review?.problems.length)
        this.#decisions.set(keyOf(config, issue), fix);
      return [{ id: i, ...fix }, reply];
    });
    resolve(replies.map(([fix]) => fix).reverse());
    ours.answer(replies.map(([, reply]) => reply));
  }
}

/** What the original's app makes of an answer, and what ours does. */
function someReply({ review }, question) {
  const isClean = review && !review.problems.length && !review.copiesContext;
  if (isClean && below(2)) {
    const { draft } = question.review;
    return [
      { ...draft, approved: true },
      { $: 'Approved', draft },
    ];
  }
  if (!below(review ? 3 : 6)) {
    const isDecided = !review || !!below(3);
    return [
      { replacement: null, ...(review && isDecided && { declined: true }) },
      { $: 'Nothing', isDecided },
    ];
  }
  const draft = someDraft(question.passage);
  return [draft, { $: 'Change', draft }];
}
