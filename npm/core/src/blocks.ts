import type { passageCuts } from './passage.js';
import type {
  GradedSentence,
  IncrementalContext,
  TextRange,
} from './contract.js';
import {
  hasLength,
  lineBreaks,
  rangeReader,
  shiftRanges,
  type SourceText,
} from './opaque.js';

export type BlockText = SourceText & {
  /** Original one-character separator before this block, empty for the first. */
  separator: string;
};
export type BlockInput = BlockText & { spans?: GradedSentence[] };
export type BlockEditor = (
  blocks: readonly BlockText[],
  first: number,
  after: number,
  source: SourceText
) => { first: number; after: number; parts: BlockInput[] };
export type SplitSentences = {
  split(source: SourceText): GradedSentence[];
  context: IncrementalContext;
};

// Group nearby sentences to amortize the cost of offsets and cache links.
// The target size is a tuning choice. Context bounds belong to the splitter.
const targetSize = 384;

function hasContext(
  context: IncrementalContext,
  spans: GradedSentence[],
  first: number,
  end: number,
  opaque: readonly TextRange[]
) {
  if (context === 'line') return false;
  const word = spans[first]?.words[0];
  // The splitter reads a short placeholder in place of each opaque range.
  if (!word || !hasLength(opaque, word.start, end, context.codeUnits))
    return false;
  let words = 0;
  for (let i = first; i < spans.length && spans[i]!.start < end; i++) {
    words += spans[i]!.words.length;
    if (words >= context.words) return true;
  }
  return false;
}

// Copy before growing. The original belongs to a live block.
function growable({ text, opaque }: SourceText) {
  return { text, opaque: opaque.slice() };
}

function append(
  target: ReturnType<typeof growable>,
  separator: string,
  { text, opaque }: SourceText
) {
  const offset = target.text.length + separator.length;
  target.text += separator + text;
  for (const range of shiftRanges(opaque, offset)) target.opaque.push(range);
  return target;
}

function partitionSpans(
  parts: BlockInput[],
  source: SourceText,
  separator: string,
  spans: GradedSentence[],
  context: IncrementalContext,
  cuts?: ReadonlySet<number>,
  allowSpaces = true
) {
  const { text, opaque } = source;
  const ranges = rangeReader(opaque);
  const breaks = cuts ? Array.from(lineBreaks(source)) : [];
  let nextBreak = 0;
  let nextRange = 0;
  let first = 0;
  let from = 0;
  function take(after: number, end: number) {
    const sentences = spans.slice(first, after);
    // The engine owns fresh mutable spans. Rebase them once before
    // analysis, so we never tokenize a block a second time in isolation.
    if (from) {
      for (const sentence of sentences) {
        sentence.start -= from;
        sentence.end -= from;
        for (const word of sentence.words) {
          word.start -= from;
          word.end -= from;
        }
      }
    }
    parts.push({
      text: text.slice(from, end),
      opaque: ranges(from, end),
      separator,
      spans: sentences,
    });
    first = after;
    from = end + 1;
    separator = text.charAt(end);
  }
  for (let i = 1; i < spans.length; i++) {
    const start = spans[i]!.start;
    if (cuts) {
      if (!cuts.has(i)) continue;
      // Prefer line breaks. A short paragraph can be part of a passage
      // spanning several lines, so only cut at a confirmed passage boundary.
      const gap = spans[i - 1]!.end;
      while (nextBreak < breaks.length && breaks[nextBreak]! < gap) nextBreak++;
      const newline = breaks[nextBreak];
      if (newline !== undefined && newline < start) {
        take(i, newline);
        continue;
      }
      if (!allowSpaces || text.length - start < targetSize) continue;
    } else if (text.length - start < targetSize) break;
    // Cut only at an accepted boundary and an ordinary space. Thin and
    // nonbreaking spaces can be part of a single numeric token.
    while (nextRange < opaque.length && opaque[nextRange]!.end < start)
      nextRange++;
    if (
      start - from > targetSize &&
      text[start - 1] === ' ' &&
      // The space can be the last character of an opaque range.
      opaque[nextRange]?.end !== start &&
      hasContext(context, spans, first, start - 1, opaque) &&
      hasContext(context, spans, i, text.length, opaque)
    )
      take(i, start - 1);
  }
  take(spans.length, text.length);
}

/** Rejoin an edited range to unchanged text only at a verified sentence start. */
export function editBlocks(
  blocks: readonly BlockText[],
  first: number,
  after: number,
  source: SourceText,
  splitter?: SplitSentences
) {
  // Include one intact block before the edit. Every nonfinal block has
  // enough context to preserve all decisions before its start.
  if (blocks[first]?.separator === ' ')
    source = append(growable(blocks[--first]!), ' ', source);
  const parts: BlockInput[] = [];
  // Capture separators so edits and original UTF-16 offsets survive mixed
  // line endings, including the empty block between CR and LF.
  const { text } = source;
  const ends = Array.from(lineBreaks(source));
  ends.push(text.length);
  const ranges = rangeReader(source.opaque);
  let from = 0;
  for (const [i, end] of ends.entries()) {
    let line: SourceText = {
      text: text.slice(from, end),
      opaque: ranges(from, end),
    };
    const separator =
      i === 0 ? (blocks[first]?.separator ?? '') : text.charAt(from - 1);
    const last = i === ends.length - 1;
    from = end + 1;
    if (
      !splitter ||
      splitter.context === 'line' ||
      (line.text.length < 2 * targetSize &&
        !(last && blocks[after]?.separator === ' '))
    ) {
      parts.push({ ...line, separator });
      continue;
    }
    let spans: GradedSentence[] | undefined;
    let step = 1;
    while (last && blocks[after]?.separator === ' ') {
      // Use one unchanged block as lookahead. A period may have been
      // removed or become an abbreviation, shifting downstream boundaries.
      const { length } = line.text;
      const scan = splitter.split(append(growable(line), ' ', blocks[after]!));
      const boundary = scan.findIndex((s) => s.start === length + 1);
      if (
        boundary > 0 &&
        hasContext(splitter.context, scan, 0, length, line.opaque)
      ) {
        scan.length = boundary;
        spans = scan;
        break;
      }
      // Grow geometrically if the edit changed how subsequent sentences join.
      const longer = growable(line);
      for (let n = 0; n < step && blocks[after]?.separator === ' '; n++)
        append(longer, ' ', blocks[after++]!);
      line = longer;
      step *= 2;
    }
    partitionSpans(
      parts,
      line,
      separator,
      spans ?? splitter.split(line),
      splitter.context
    );
  }
  return { first, after, parts };
}

/** Regroup just the edited passages and rejoin at an unchanged sentence
 * that also starts a passage for every registered size. */
export function editPassageBlocks(
  blocks: readonly BlockText[],
  first: number,
  after: number,
  source: SourceText,
  splitter: SplitSentences,
  cutsFor: ReturnType<typeof passageCuts>,
  allowSpaces: boolean
) {
  // The splitter may need context to the left within a line. At document
  // end, a newly short tail may need to merge into the previous passage.
  if (first && (blocks[first]!.separator === ' ' || after === blocks.length)) {
    const { separator } = blocks[first]!;
    source = append(growable(blocks[--first]!), separator, source);
  }
  let step = 1;
  for (;;) {
    const next = blocks[after];
    // Include one intact passage for lookahead. Its presence also prevents
    // the grouping rule from treating an interior boundary as document end.
    const { text, opaque } = source;
    const scan = next ? append(growable(source), next.separator, next) : source;
    const spans = splitter.split(scan);
    const cuts = cutsFor(scan.text, spans);
    const boundary = next
      ? spans.findIndex((s) => s.start > text.length)
      : spans.length;
    if (
      !next ||
      (boundary > 0 &&
        cuts.has(boundary) &&
        (next.separator !== ' ' ||
          (spans[boundary]!.start === text.length + 1 &&
            hasContext(splitter.context, spans, 0, text.length, opaque))))
    ) {
      spans.length = boundary;
      const parts: BlockInput[] = [];
      partitionSpans(
        parts,
        source,
        blocks[first]?.separator ?? '',
        spans,
        splitter.context,
        cuts,
        allowSpaces
      );
      return { first, after, parts };
    }
    // A word-count change can shift many subsequent passage boundaries.
    // Double the search window so even a full reflow takes linear work.
    const longer = growable(source);
    for (let n = 0; n < step && after < blocks.length; n++) {
      const block = blocks[after++]!;
      append(longer, block.separator, block);
    }
    source = longer;
    step *= 2;
  }
}

export type BlockPosition = { offset: number };

/** Keep positions on the left relative to the start of the document and
 * positions on the right relative to one past its end. Typing at the same
 * location shifts the whole suffix by changing a single number. */
export function blockPositions() {
  let right = 0;
  let limit = 0;

  function start({ offset }: BlockPosition) {
    return offset < 0 ? limit + offset : offset;
  }

  function locate(blocks: readonly BlockPosition[], offset: number) {
    let low = 0;
    let high = blocks.length;
    while (low + 1 < high) {
      const mid = (low + high) >>> 1;
      if (start(blocks[mid]!) <= offset) low = mid;
      else high = mid;
    }
    return low;
  }

  function replace(
    blocks: readonly BlockPosition[],
    first: number,
    after: number,
    added: BlockPosition[],
    next: number
  ) {
    const delta = next - (blocks[after] ? start(blocks[after]) : limit);
    if (!delta && first >= right) {
      for (const block of added) block.offset -= limit;
      return;
    }
    if (!delta && after <= right) {
      right += added.length - (after - first);
      return;
    }
    // Only blocks crossed when moving the edit point change coordinates.
    for (let i = right; i < first; i++) blocks[i]!.offset += limit;
    for (let i = after; i < right; i++) blocks[i]!.offset -= limit;
    right = first + added.length;
    limit += delta;
  }

  return { start, locate, replace };
}
