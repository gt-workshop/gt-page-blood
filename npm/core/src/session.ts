import type {
  Analysis,
  CoreIssue,
  Counts,
  GradedSentence,
  GradingSession,
  SessionOptions,
  SessionSnapshot,
  TextRange,
} from './contract.js';
import {
  blockPositions,
  type BlockEditor,
  type BlockPosition,
  type BlockInput,
  type BlockText,
} from './blocks.js';
import { ownText } from './contexts.js';
import { errorMessage, failureMessage } from './errors.js';
import {
  checkOpaque,
  editRanges,
  noRanges,
  outsideOpaque,
  readOptions,
  sameRanges,
  shiftRanges,
  type SourceText,
} from './opaque.js';
import {
  compareIssues,
  type LocalPlugin,
  type RegisteredUnitPlugin,
} from './issues.js';
import {
  moveIssue,
  createUnitCache,
  type Occurrence,
  type RankedIssue,
} from './units.js';

type SessionPlan = {
  analyze(
    source: SourceText,
    spans?: GradedSentence[]
  ): { analysis: Analysis; total: number };
  local: readonly LocalPlugin[];
  scoped: RegisteredUnitPlugin[];
  edit?: BlockEditor | undefined;
  throwScoringErrors?: boolean;
  dependencies: ReadonlySet<string>;
  document?: ((analysis: Analysis, issues: CoreIssue[]) => number) | undefined;
};

type SessionBlock = BlockText &
  BlockPosition & {
    counts: Counts;
    total: number;
    findings: RankedIssue[];
    links: Occurrence[];
    analysis: Analysis | undefined;
  };

export function createGradingSession(
  plan: SessionPlan,
  {
    historyBytes = 8 * 1024 * 1024,
    concurrency = 4,
    onListenerError,
  }: SessionOptions = {}
): GradingSession {
  if (
    !Number.isSafeInteger(concurrency) ||
    concurrency < 1 ||
    !Number.isSafeInteger(historyBytes) ||
    historyBytes < 0
  )
    throw new RangeError(errorMessage('invalidScheduling'));

  if (onListenerError !== undefined && typeof onListenerError !== 'function')
    throw new TypeError(errorMessage('invalidListener'));

  type Snapshot = SessionSnapshot;
  type Block = SessionBlock;
  const listeners = new Set<(snapshot: Snapshot) => unknown>();
  const waiting = new Set<{
    resolve: (snapshot: Snapshot) => void;
    reject: (error: Error) => void;
  }>();
  const cache = createUnitCache(
    plan.scoped,
    historyBytes,
    concurrency,
    publish
  );
  const omitted = new Set(
    plan.scoped
      .filter(
        ({ plugin }) =>
          plugin.mode === 'async' && !plan.dependencies.has(plugin.name)
      )
      .map(({ index }) => index)
  );
  let blocks: Block[] = [];
  const positions = blockPositions();
  let revision = 0;
  let disposed = false;
  let score: number | null = 0;
  let scoringFailure: string | undefined;
  let total = 0;
  const markedBlocks = new Set<Block>();
  const opaqueBlocks = new Set<Block>();
  const counts: Counts = { letters: 0, words: 0, sentences: 0 };

  function assertOpen() {
    if (disposed) throw new Error(errorMessage('disposed'));
  }

  function snapshot(): Snapshot {
    const pending = cache.pending();
    const errors = cache.failures();
    let ranked: RankedIssue[] = [];
    for (const block of markedBlocks) {
      const base = positions.start(block);
      for (const issue of block.findings) ranked.push(moveIssue(issue, base));
    }
    cache.append(ranked, positions.start);
    ranked.sort((a, b) => compareIssues(a, b) || a.index - b.index);
    if (opaqueBlocks.size) {
      const ranges: TextRange[] = [];
      for (const block of opaqueBlocks)
        for (const range of shiftRanges(block.opaque, positions.start(block)))
          ranges.push(range);
      ranges.sort((a, b) => a.start - b.start);
      ranked = outsideOpaque(ranked, ranges);
    }
    const issues = ranked.map(({ index: _index, ...issue }) => issue);
    if (
      scoringFailure === undefined &&
      score === null &&
      plan.document &&
      !pending.some((p) => plan.dependencies.has(p)) &&
      !errors.some((e) => plan.dependencies.has(e.plugin))
    ) {
      const included = omitted.size
        ? issues.filter((_, i) => !omitted.has(ranked[i]!.index))
        : issues;
      try {
        score = plan.document(blocks[0]!.analysis!, included);
      } catch (cause) {
        // One-shot synchronous grade() preserves the caller's exception.
        // Sessions must settle flush() even if the scorer runs before any await.
        if (plan.throwScoringErrors) throw cause;
        scoringFailure = failureMessage(cause);
      }
    }
    if (scoringFailure !== undefined)
      errors.push({ plugin: 'scoring', message: scoringFailure });
    return {
      revision,
      result: { score, counts: { ...counts }, issues },
      pending,
      errors,
    };
  }

  async function listenerFailed(cause: unknown) {
    // An observer (including its error handler) cannot reject a grading job.
    try {
      await onListenerError?.(cause);
    } catch {
      // The optional diagnostic callback has no further error channel.
    }
  }

  function publish() {
    const state = snapshot();
    if (!state.pending.length) {
      for (const waiter of waiting) waiter.resolve(state);
      waiting.clear();
    }
    for (const listener of listeners) {
      try {
        const returned = listener(state);
        if (returned && typeof returned === 'object' && 'then' in returned)
          void Promise.resolve(returned).catch(listenerFailed);
      } catch (cause) {
        void listenerFailed(cause);
      }
    }
    return state;
  }

  function prepare(
    { text, opaque, spans, separator }: BlockInput,
    start: number
  ): Block {
    const { analysis, total } = plan.analyze({ text, opaque }, spans);
    const findings: RankedIssue[] = [];
    for (const [index, plugin] of plan.local.entries()) {
      for (const issue of plugin(analysis)) findings.push({ ...issue, index });
    }
    return {
      text,
      opaque,
      separator,
      offset: start,
      total,
      counts: analysis.counts,
      links: [],
      findings,
      analysis,
    };
  }

  function account(block: Block, sign: 1 | -1) {
    counts.words += sign * block.counts.words;
    counts.sentences += sign * block.counts.sentences;
    counts.letters += sign * block.counts.letters;
    total += sign * block.total;
    if (sign === -1) {
      markedBlocks.delete(block);
      opaqueBlocks.delete(block);
      return;
    }
    if (block.findings.length) markedBlocks.add(block);
    if (block.opaque.length) opaqueBlocks.add(block);
  }

  const alwaysRun = plan.scoped.some(({ plugin }) => plugin.cache === false);
  function finishEdit() {
    revision++;
    cache.start();
    return publish();
  }

  function replace(begin: number, end: number, source: SourceText): Snapshot {
    const refresh = cache.prepareRefresh();
    if (
      !refresh &&
      !alwaysRun &&
      end === begin + 1 &&
      blocks[begin]!.text === source.text &&
      blocks[begin]!.opaque.length === source.opaque.length &&
      sameRanges(source.opaque, 0, blocks[begin]!.opaque, 0)
    )
      return finishEdit();
    const { first, after, parts } = plan.edit
      ? plan.edit(blocks, begin, end, source)
      : { first: begin, after: end, parts: [{ ...source, separator: '' }] };
    let start = blocks[first] ? positions.start(blocks[first]) : 0;
    const added: Block[] = [];
    try {
      for (const part of parts) {
        // A slice from a full snapshot must not keep an old document alive.
        if (parts.length > 1 || first > 0 || after < blocks.length)
          part.text = ownText(part.text);
        const block = prepare(part, start);
        added.push(block);
        start += block.text.length + 1;
        // Acquire before releasing. Moving a sentence keeps its request alive.
        // The analysis is retained only when document scoring needs it.
        cache.attach(block.analysis!, block, block.links);
        if (!plan.document) block.analysis = undefined;
      }
      refresh?.apply(new Set(blocks.slice(first, after)));
    } catch (cause) {
      for (const block of added) cache.release(block.links, true);
      throw cause;
    }
    for (let i = first; i < after; i++) {
      cache.release(blocks[i]!.links, refresh?.obsolete);
      account(blocks[i]!, -1);
    }
    if (!counts.words) total = 0;
    for (const block of added) account(block, 1);
    positions.replace(blocks, first, after, added, start);
    if (added.length === after - first) {
      for (let i = 0; i < added.length; i++) blocks[first + i] = added[i]!;
    } else blocks = blocks.slice(0, first).concat(added, blocks.slice(after));
    scoringFailure = undefined;
    score = !counts.words
      ? 0
      : plan.document
        ? null
        : Math.round(total / counts.words);
    return finishEdit();
  }

  return {
    update(text, options) {
      assertOpen();
      const opaque = readOptions(text, options);
      if (blocks.length < 2) return replace(0, blocks.length, { text, opaque });
      // A snapshot has no edit range. Compare complete blocks from both
      // sides, including their separators, without rebuilding the old text.
      let first = 0;
      let last = blocks.length - 1;
      let firstRange = 0;
      let afterRange = opaque.length;
      while (first < last) {
        const block = blocks[first]!;
        const next = blocks[first + 1]!;
        const delimiter = positions.start(next) - 1;
        const start = positions.start(block);
        if (
          text[delimiter] !== next.separator ||
          text.slice(start, delimiter) !== block.text
        )
          break;
        const nextRange = firstRange + block.opaque.length;
        // Another range can start in this block or cover the separator.
        if (
          nextRange > firstRange &&
          !sameRanges(opaque, firstRange, block.opaque, start)
        )
          break;
        if (nextRange < opaque.length && opaque[nextRange]!.start <= delimiter)
          break;
        firstRange = nextRange;
        first++;
      }
      const start = positions.start(blocks[first]!);
      let end = text.length;
      while (last > first) {
        const block = blocks[last]!;
        const delimiter = end - block.text.length - 1;
        const range = afterRange - block.opaque.length;
        if (
          delimiter < start ||
          text[delimiter] !== block.separator ||
          text.slice(delimiter + 1, end) !== block.text ||
          range < firstRange ||
          (range < afterRange &&
            !sameRanges(opaque, range, block.opaque, delimiter + 1)) ||
          (range > firstRange && opaque[range - 1]!.end > delimiter)
        )
          break;
        afterRange = range;
        end = delimiter;
        last--;
      }
      return replace(first, last + 1, {
        text: text.slice(start, end),
        opaque: shiftRanges(opaque.slice(firstRange, afterRange), -start),
      });
    },
    apply({ from, to, insert, opaque }) {
      assertOpen();
      const last = blocks.at(-1);
      const length = last ? positions.start(last) + last.text.length : 0;
      if (
        !Number.isSafeInteger(from) ||
        !Number.isSafeInteger(to) ||
        from < 0 ||
        to < from ||
        to > length ||
        typeof insert !== 'string'
      )
        throw new RangeError(errorMessage('invalidEdit'));
      const inserted =
        opaque === undefined ? undefined : checkOpaque(insert, opaque);
      if (!last)
        return replace(0, 0, { text: insert, opaque: inserted ?? noRanges });
      const first = positions.locate(blocks, from);
      const end = positions.locate(blocks, to);
      const left = blocks[first]!,
        right = blocks[end]!;
      const a = from - positions.start(left),
        b = to - positions.start(right);
      if (
        (left.text.codePointAt(a - 1) ?? 0) > 0xffff ||
        (right.text.codePointAt(b - 1) ?? 0) > 0xffff
      )
        throw new RangeError(errorMessage('invalidEdit'));
      return replace(first, end + 1, {
        text: left.text.slice(0, a) + insert + right.text.slice(b),
        opaque: editRanges(left, a, right, b, insert, inserted),
      });
    },
    subscribe(listener) {
      assertOpen();
      if (typeof listener !== 'function')
        throw new TypeError(errorMessage('invalidListener'));
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    retryFailed() {
      assertOpen();
      return cache.retryFailed() ? publish() : snapshot();
    },
    async flush() {
      assertOpen();
      if (!revision) replace(0, 0, { text: '', opaque: noRanges });
      cache.start(true);
      if (!cache.pending().length) return snapshot();
      return new Promise<Snapshot>((resolve, reject) =>
        waiting.add({ resolve, reject })
      );
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      cache.dispose();
      blocks = [];
      markedBlocks.clear();
      listeners.clear();
      for (const waiter of waiting)
        waiter.reject(new Error(errorMessage('disposed')));
      waiting.clear();
    },
  };
}
