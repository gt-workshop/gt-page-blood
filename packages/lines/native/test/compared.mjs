// Says what is different in two layouts of a paragraph: ours, and the one that Chrome made.
import { linesWithMovedSpace } from './moved.mjs';
import { layOut, textOf } from './ours.mjs';

/**
 * Compares numbers on a screen that has `scale` pixels to a CSS pixel. Both programs cut places to 64ths of a pixel of the
 * screen. Some sums of widths are a tiny bit larger or smaller than Chrome's, so a few letters stand one 64th beside it.
 * Chrome's numbers have 32 bits, so where a letter is and how high is less exact the further down it stands.
 */
function rulerFor(scale) {
  const near = (a, b, room = 0, most = Math.abs(a)) =>
    Math.abs(a - b) < 0.001 + room / 64 / scale + most / 2 ** 23;
  const sameRect = (a, b) => {
    const most = Math.max(...a.map(Math.abs));
    return a.every((n, k) => near(n, b[k], k % 2 ? 0 : 1, most));
  };
  const sameRects = (a, b) =>
    a.length === b.length && a.every((rect, i) => sameRect(rect, b[i]));
  return { near, sameRect, sameRects };
}

/** Lays paragraphs out in both, and gives the differences of each. */
export async function compare(program, chrome, paragraphs, scale = 2) {
  const ours = layOut(program, paragraphs, { scale });
  const theirs = await chrome.layOut(paragraphs);
  return paragraphs.map((p, i) => differenceOf(p, ours[i], theirs[i], scale));
}

/** Burmese and Khmer, where letters stand below each other, and vowels beside them. */
const STACKED = /[\p{Script=Khmer}\p{Script=Myanmar}]/u;
const WORDS = new Intl.Segmenter('my', { granularity: 'word' });

/**
 * Whether a word of theirs is wider than its column, so that it has to be broken. Chrome also does that before a vowel,
 * which then stands on a circle instead of its letter. Ours ends the line at another place.
 */
function isTorn(p, { lines }) {
  const text = textOf(p);
  if (!STACKED.test(text)) return false;
  const starts = new Set(Array.from(WORDS.segment(text), (it) => it.index));
  return lines.some(({ from }) => !starts.has(from));
}

/** What differs first, if anything does: what it is, and how it is in both. */
export function differenceOf(p, ours, chrome, scale = 2) {
  if (isTorn(p, ours)) return;
  const ruler = rulerFor(scale);
  const moved = linesWithMovedSpace(p, ours, chrome, ruler.near);
  const isMoved = (at) => moved.some(({ from, to }) => at >= from && at < to);
  return (
    differentLetter(p, ours, chrome, ruler, isMoved) ??
    differentSize(p, ours, chrome, ruler) ??
    (chrome.cuts
      ? differentCut(ours, chrome, ruler)
      : moved.length
        ? undefined
        : differentAnswer(p, ours, chrome, ruler))
  );
}

function differentLetter(p, ours, chrome, { sameRect, sameRects }, isMoved) {
  const own = new Map(ours.chars);
  // What was cut off still has rectangles in Chrome, and a text that ends with three dots has two for the same letter. The
  // last letter before the dots also has the one of a hyphen that was cut off, behind its two.
  const isSeen = ([left, top, width, height]) =>
    width > 0 &&
    left < p.width &&
    left + width > 0 &&
    top + height / 2 < chrome.height;
  for (const [at, all] of chrome.chars) {
    if (isMoved(at)) continue;
    const mine = own.get(at) ?? [];
    if (!chrome.cuts) {
      if (!sameRects(mine, all)) return { what: 'letter', at, mine, all };
      continue;
    }
    const shown = mine.filter(isSeen);
    if (!shown.length) continue;
    const second = all.findIndex((rect, i) =>
      all.slice(0, i).some((other) => sameRect(other, rect))
    );
    const seen = all.slice(0, second < 0 ? undefined : second).filter(isSeen);
    if (!sameRects(shown, seen)) return { what: 'letter', at, mine, all: seen };
  }
}

function differentSize(p, ours, chrome, { near }) {
  for (const k of [0, 1]) {
    // Each text is rounded on its own, so the width of several can be off by more.
    const room = k ? p.parts.length : 2;
    const [mine, all] = [ours.extent[k], chrome.extent[k]];
    if (!near(mine, all, room))
      return { what: k ? 'most width' : 'least width', mine, all };
  }
  if (!near(ours.height, chrome.height))
    return { what: 'height', mine: ours.height, all: chrome.height };
}

/** Compares the texts that are cut off, and where the three dots are. */
function differentCut(ours, chrome, { near, sameRect }) {
  const cuts = chrome.cuts.filter(
    (rect) => rect[1] + rect[3] / 2 < chrome.height
  );
  const has = (list, rect) => list.some((other) => sameRect(rect, other));
  const middle = ([, top, , height]) => top + height / 2;
  for (const [, piece] of ours.cuts) {
    if (!piece || has(cuts, piece)) continue;
    // Without a letter that was cut off, only the whole text is there.
    const isWhole = !cuts.some((rect) =>
      near(middle(rect), middle(piece), 400)
    );
    if (!isWhole || !has(chrome.wholes, piece))
      return { what: 'cut', mine: piece, all: cuts };
  }
  if (cuts.length > ours.cuts.length)
    return { what: 'cut', mine: ours.cuts, all: cuts };
}

// Chrome leaves a line of no height behind a space that is wider than the
// paragraph, and spans have a box there.
const hasSize = ([, , width, height]) => width > 0 || height > 0;

/**
 * In Burmese and Khmer, a click puts Chrome's cursor into the middle of a syllable, and the keys need two steps for what
 * looks like one letter. Ours doesn't copy that.
 */
function differentAnswer(p, ours, chrome, { sameRects }) {
  const isStacked = STACKED.test(textOf(p));
  for (const [k, question] of (p.questions ?? []).entries()) {
    if (isStacked && (question.point || question.moves)) continue;
    const [mine, all] = [ours.answers[k], chrome.answers[k]];
    // Chrome looks elsewhere in the page for a point outside of the paragraph.
    if (all === null) continue;
    const isSame = question.point
      ? mine === all
      : question.moves
        ? mine.join() === all.join()
        : sameRects(mine.filter(hasSize), all.filter(hasSize));
    if (isSame) continue;
    return { what: Object.keys(question)[0], question, mine, all };
  }
}

/** Enough to find out more about a difference. */
export function describe(p, { what, at, question, mine, all }) {
  const text = textOf(p);
  const where =
    at === undefined
      ? JSON.stringify(question ?? '')
      : `${JSON.stringify(text.slice(Math.max(0, at - 12), at))} before ${JSON.stringify(text.slice(at, at + 12))}`;
  return [
    `another ${what} ${where}`,
    `  ours   ${JSON.stringify(mine)}`,
    `  Chrome ${JSON.stringify(all)}`,
    `  in ${JSON.stringify({ ...p, questions: undefined })}`,
  ].join('\n');
}
