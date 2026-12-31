import { errorMessage } from './errors.js';
import type { Analysis, AnalyzedSentence, Scope } from './contract.js';

export type PassageSize = { minWords: number; targetWords: number };

// The plugin factories and grader are distributed in independent bundles.
// Only the built-in splitter can promise that a passage boundary resets its state.
export const passageKey = Symbol.for('gt-grader.passages.v1');

export function passageSize(scope: Scope): PassageSize | undefined {
  return (scope as { [passageKey]?: PassageSize })[passageKey];
}

/** Sentence indices where a new passage starts, including the first one. */
export function passageStarts(
  text: string,
  sentences: readonly AnalyzedSentence[],
  { minWords, targetWords }: PassageSize
) {
  const starts = [0];
  let words = 0;
  for (let i = 0; i < sentences.length; i++) {
    const sentence = sentences[i]!;
    if (
      words >= minWords &&
      (words >= targetWords ||
        /[\r\n\v\f\u0085\u2028\u2029]/u.test(
          text.slice(sentences[i - 1]!.end, sentence.start)
        ))
    ) {
      starts.push(i);
      words = 0;
    }
    words += sentence.words.length;
  }
  // A short tail belongs to the previous passage. A short document has none.
  if (words < minWords) starts.pop();
  return starts;
}

// A block may be graded independently only if every passage scope agrees
// on both its edges. Identical configurations share the same boundary scan.
export function passageCuts(sizes: readonly PassageSize[]) {
  return (text: string, sentences: readonly AnalyzedSentence[]) => {
    const shared = new Set(passageStarts(text, sentences, sizes[0]!));
    for (let i = 1; i < sizes.length; i++) {
      const other = new Set(passageStarts(text, sentences, sizes[i]!));
      for (const index of shared) if (!other.has(index)) shared.delete(index);
    }
    return shared;
  };
}

/** Prefer paragraph breaks, merging short runs and keeping sentences intact. */
export function passages({ minWords = 50, targetWords = 150 } = {}) {
  if (
    !Number.isSafeInteger(minWords) ||
    !Number.isSafeInteger(targetWords) ||
    minWords < 1 ||
    targetWords < minWords
  )
    throw new RangeError(errorMessage('invalidPassage'));
  const size = Object.freeze({ minWords, targetWords });
  function scope({ text, sentences }: Analysis) {
    const starts = passageStarts(text, sentences, size);
    // Each returned index starts a nonempty group in this sentence list.
    return starts.map((first, i) => ({
      start: sentences[first]!.start,
      end: sentences[(starts[i + 1] ?? sentences.length) - 1]!.end,
    }));
  }
  return Object.defineProperty(scope, passageKey, { value: size });
}
