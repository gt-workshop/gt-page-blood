import { countLetters } from './letters.js';
import { errorMessage } from './errors.js';
import { validRange } from './range.js';
import type {
  Analysis,
  GradedWord,
  PluginContext,
  Scope,
  ScoredSentence,
  TextRange,
} from './contract.js';

// Detach a retained slice from the previous document, preserving lone surrogates.
export function ownText(text: string): string {
  return JSON.parse(JSON.stringify(text)) as string;
}

function* unitSpans(scope: Scope, analysis: Analysis): Iterable<TextRange> {
  if (typeof scope === 'function') {
    for (const { start, end } of scope(analysis)) {
      if (!validRange(analysis.text, start, end))
        throw new RangeError(errorMessage('invalidRange', 'scope'));
      yield { start, end };
    }
  } else if (scope === 'document')
    yield { start: 0, end: analysis.text.length };
  else if (scope === 'paragraph') {
    for (const match of analysis.text.matchAll(
      /[^\r\n\v\f\u0085\u2028\u2029]+/gu
    ))
      yield { start: match.index!, end: match.index! + match[0].length };
  } else if (scope === 'sentence') yield* analysis.sentences;
  else {
    // Never look up or send an opaque word on its own.
    for (const { words } of analysis.sentences)
      for (const word of words) if (!word.opaque) yield word;
  }
}

function localWord(word: GradedWord, offset: number) {
  return Object.freeze({
    ...word,
    start: word.start - offset,
    end: word.end - offset,
  });
}

function localSentence(
  sentence: ScoredSentence,
  start: number,
  end: number
): ScoredSentence {
  // Custom ranges may clip a sentence. Keep its original score and only words
  // whose complete UTF-16 spans are within this unit.
  const words = [];
  for (const word of sentence.words)
    if (word.start >= start && word.end <= end)
      words.push(localWord(word, start));
  return Object.freeze({
    start: Math.max(start, sentence.start) - start,
    end: Math.min(end, sentence.end) - start,
    words: Object.freeze(words),
    score: sentence.score,
  });
}

function localAnalysis(
  analysis: Analysis,
  text: string,
  start: number,
  end: number
) {
  if (!start && end === analysis.text.length) return analysis;
  const sentences: ScoredSentence[] = [];
  let words = 0,
    low = 0,
    high = analysis.sentences.length;
  // A custom scope may return overlapping or out-of-order passages.
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (analysis.sentences[mid]!.end <= start) low = mid + 1;
    else high = mid;
  }
  for (let i = low; i < analysis.sentences.length; i++) {
    const s = analysis.sentences[i]!;
    if (s.start >= end) break;
    const relative = localSentence(s, start, end);
    if (!relative.words.length) continue;
    words += relative.words.length;
    sentences.push(relative);
  }
  return {
    counts: Object.freeze({
      letters: countLetters(text.normalize('NFC')),
      words,
      sentences: sentences.length,
    }),
    sentences: Object.freeze(sentences),
  };
}

/** Share the same immutable, unit-relative input between plugins of a scope. */
export function* contexts(
  scope: Scope,
  analysis: Analysis
): Iterable<{ offset: number; context: PluginContext }> {
  for (const span of unitSpans(scope, analysis)) {
    const { start, end } = span;
    let text = analysis.text.slice(start, end);
    if (analysis.text.length > 2048 && analysis.text.length > text.length * 4)
      text = ownText(text);
    const range = Object.freeze({ start: 0, end: text.length });
    const details =
      scope === 'word'
        ? { word: localWord(span as GradedWord, start) }
        : scope === 'sentence'
          ? { sentence: localSentence(span as ScoredSentence, start, end) }
          : localAnalysis(analysis, text, start, end);
    yield {
      offset: start,
      context: Object.freeze({
        ...details,
        text,
        locale: analysis.locale,
        range,
      }),
    };
  }
}

// Equal text can have different normalized forms, segmentation or scores
// under a custom language or scoring hook. Compare once per scope on a hit.
export function sameInput(a: PluginContext, b: PluginContext) {
  if ('word' in a) return 'word' in b && a.word.form === b.word.form;
  if ('sentence' in a)
    return 'sentence' in b && sameSentence(a.sentence, b.sentence);
  return (
    'sentences' in b &&
    a.sentences.length === b.sentences.length &&
    a.sentences.every((s, i) => sameSentence(s, b.sentences[i]!))
  );
}
function sameSentence(a: ScoredSentence, b: ScoredSentence) {
  return (
    a.start === b.start &&
    a.end === b.end &&
    a.score === b.score &&
    a.words.length === b.words.length &&
    a.words.every(({ start, end, form, opaque }, i) => {
      const word = b.words[i]!;
      return (
        word.start === start &&
        word.end === end &&
        word.form === form &&
        word.opaque === opaque
      );
    })
  );
}
