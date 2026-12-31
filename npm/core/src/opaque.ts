import { errorMessage } from './errors.js';
import { validRange } from './range.js';
import type {
  CoreIssue,
  GradedSentence,
  GradedWord,
  GradeOptions,
  TextRange,
} from './contract.js';

// The object replacement character has no letters. It gets the flat cost of
// a symbol and matches no vocabulary.
const opaqueForm = '\ufffc';

// Splitters see a capitalized name in place of each range. A full stop before
// it can end a sentence, but nothing inside the range can.
const placeholder = 'Xxxx';

/** Text with the ranges in it that count as one word each. */
export type SourceText = {
  text: string;
  opaque: readonly TextRange[];
};

export const noRanges: readonly TextRange[] = Object.freeze([]);

/** Join ranges with no text between them, such as code with a bold middle. */
export function mergeRanges(
  ranges: readonly TextRange[]
): readonly TextRange[] {
  if (!ranges.length) return noRanges;
  const merged: { start: number; end: number }[] = [];
  for (const { start, end } of ranges) {
    const last = merged.at(-1);
    if (last?.end === start) last.end = end;
    else merged.push({ start, end });
  }
  return merged;
}

/** Validate and copy ranges. A session can outlive the caller's array. */
export function checkOpaque(
  text: string,
  ranges: readonly TextRange[]
): readonly TextRange[] {
  if (!Array.isArray(ranges))
    throw new TypeError(errorMessage('invalidOpaque'));
  let previousEnd = 0;
  for (const range of ranges as readonly TextRange[]) {
    if (!range || !validRange(text, range.start, range.end, previousEnd))
      throw new RangeError(errorMessage('invalidOpaque'));
    previousEnd = range.end;
  }
  return mergeRanges(ranges);
}

export function readOptions(
  text: string,
  options: GradeOptions | undefined
): readonly TextRange[] {
  if (options === undefined) return noRanges;
  // An array callback can pass an index here, as in texts.map(grade).
  if (!options || typeof options !== 'object')
    throw new TypeError(errorMessage('invalidGradeOptions'));
  return checkOpaque(text, options.opaque);
}

/** Copy the ranges of consecutive slices in one pass, relative to each slice. */
export function rangeReader(ranges: readonly TextRange[]) {
  let next = 0;
  return (from: number, end: number): readonly TextRange[] => {
    const first = next;
    while (next < ranges.length && ranges[next]!.end <= end) next++;
    return first === next
      ? noRanges
      : shiftRanges(ranges.slice(first, next), -from);
  };
}

export function shiftRanges(
  ranges: readonly TextRange[],
  offset: number
): readonly TextRange[] {
  return ranges.map(({ start, end }) => ({
    start: start + offset,
    end: end + offset,
  }));
}

/** Compare a run of document ranges with the relative ranges of one block. */
export function sameRanges(
  ranges: readonly TextRange[],
  first: number,
  block: readonly TextRange[],
  offset: number
): boolean {
  return block.every(({ start, end }, i) => {
    const range = ranges[first + i];
    return range?.start === start + offset && range.end === end + offset;
  });
}

/** Offsets of line breaks between lines. A break inside a range is content. */
export function* lineBreaks({ text, opaque }: SourceText): Iterable<number> {
  let next = 0;
  for (const { index } of text.matchAll(/[\r\n\v\f\u0085\u2028\u2029]/gu)) {
    while (next < opaque.length && opaque[next]!.end <= index) next++;
    if (next === opaque.length || index < opaque[next]!.start) yield index;
  }
}

/** Whether the splitter sees at least this many code units between two
 * offsets, given a short placeholder for each range. */
export function hasLength(
  opaque: readonly TextRange[],
  from: number,
  end: number,
  needed: number
): boolean {
  let low = 0;
  let high = opaque.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (opaque[mid]!.start < from) low = mid + 1;
    else high = mid;
  }
  let hidden = 0;
  for (; low < opaque.length; low++) {
    const range = opaque[low]!;
    if (range.start >= end || range.start - from - hidden >= needed) break;
    hidden += Math.max(0, range.end - range.start - placeholder.length);
  }
  return end - from - hidden >= needed;
}

/**
 * Replace text between two offsets. Ranges outside the edit stay in place.
 * Without explicit ranges, text typed inside a range becomes part of it.
 */
export function editRanges(
  left: SourceText,
  from: number,
  right: SourceText,
  to: number,
  insert: string,
  inserted: readonly TextRange[] | undefined
): readonly TextRange[] {
  const ranges: TextRange[] = [];
  for (const { start, end } of left.opaque)
    if (start < from) ranges.push({ start, end: Math.min(end, from) });
  const shift = from + insert.length - to;
  if (inserted) ranges.push(...shiftRanges(inserted, from));
  else if (
    insert &&
    left === right &&
    left.opaque.some(({ start, end }) => start < from && end > to)
  )
    ranges.push({ start: from, end: from + insert.length });
  for (const { start, end } of right.opaque)
    if (end > to)
      ranges.push({ start: Math.max(start, to) + shift, end: end + shift });
  return mergeRanges(ranges);
}

/** Segment around opaque ranges, with every span addressing the original text. */
export function segmentOpaque(
  text: string,
  ranges: readonly TextRange[],
  segment: (text: string) => GradedSentence[]
): GradedSentence[] {
  let source = '';
  let copied = 0;
  // Where each placeholder starts in the text given to the splitter.
  const starts = ranges.map(({ start, end }) => {
    source += text.slice(copied, start);
    const position = source.length;
    source += placeholder;
    copied = end;
    return position;
  });
  source += text.slice(copied);

  // Spans arrive in order, so one cursor covers the document. A boundary
  // inside a placeholder moves outward to the edge of its range.
  let next = 0;
  function original(position: number, isEnd: boolean) {
    while (
      next < starts.length &&
      starts[next]! + placeholder.length < position + (isEnd ? 0 : 1)
    )
      next++;
    if (next < starts.length && starts[next]! < position + (isEnd ? 0 : 1))
      return isEnd ? ranges[next]!.end : ranges[next]!.start;
    return next
      ? position -
          starts[next - 1]! -
          placeholder.length +
          ranges[next - 1]!.end
      : position;
  }

  const sentences: GradedSentence[] = [];
  let cursor = 0;
  for (const sentence of segment(source)) {
    const start = Math.max(cursor, original(sentence.start, false));
    const words: GradedWord[] = [];
    for (const word of sentence.words) {
      // A splitter can divide a placeholder. Its first part takes the range.
      const from = Math.max(cursor, original(word.start, false));
      const opaque = next < starts.length && starts[next]! < word.end;
      const to = original(word.end, true);
      if (from >= to) continue;
      words.push(
        opaque
          ? { start: from, end: to, form: opaqueForm, opaque }
          : { start: from, end: to, form: word.form }
      );
      cursor = to;
    }
    const end = original(sentence.end, true);
    if (words.length) sentences.push({ start, end, words });
    cursor = Math.max(cursor, end);
  }
  return sentences;
}

/** Drop findings that lie entirely inside a range. Both lists are in order. */
export function outsideOpaque<I extends CoreIssue>(
  issues: I[],
  ranges: readonly TextRange[]
): I[] {
  let next = 0;
  return issues.filter(({ range: { start, end } }) => {
    while (next < ranges.length && ranges[next]!.end <= start) next++;
    const range = ranges[next];
    return !range || start < range.start || end > range.end;
  });
}
