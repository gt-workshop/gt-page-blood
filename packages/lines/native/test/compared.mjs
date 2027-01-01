// Says what is different in two layouts of a paragraph: ours, and the one that Chrome made.
import { layOut, textOf } from './ours.mjs';

/**
 * Kerning is rounded in another way here. So a place may be off by a 64th of a pixel of the screen, and a width by two.
 */
const ROOM = [1, 0, 2, 0];

/** Compares numbers on a screen that has `scale` pixels to a CSS pixel. */
function rulerFor(scale) {
  const near = (a, b, room = 0) => Math.abs(a - b) < 0.001 + room / 64 / scale;
  const sameRect = (a, b) => a.every((n, k) => near(n, b[k], ROOM[k]));
  const sameRects = (a, b) =>
    a.length === b.length && a.every((rect, i) => sameRect(rect, b[i]));
  return { near, sameRect, sameRects };
}

/** Lays paragraphs out in both, and gives the differences of each. */
export async function compare(program, chrome, paragraphs, scale = 2) {
  const ours = layOut(program, paragraphs, scale);
  const theirs = await chrome.layOut(paragraphs);
  return paragraphs.map((p, i) => differenceOf(p, ours[i], theirs[i], scale));
}

/** What differs first, if anything does: what it is, and how it is in both. */
export function differenceOf(p, ours, chrome, scale = 2) {
  const ruler = rulerFor(scale);
  const moved = linesWithMovedSpace(p, ours, chrome, ruler);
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

/**
 * The lines in which Chrome draws the last letter of an Arabic word behind the word, لفة as ةلف. This happens when the line starts
 * with the rest of a broken word and ends with a space before text in the other direction. Chrome has then measured the line in two
 * parts, counts them from the left although they are read from the right, and so takes the space for a letter of the word. We don't
 * copy this mistake, but know how wide each letter gets by it.
 */
function linesWithMovedSpace(p, ours, chrome, { near }) {
  if (p.rules.rtl) return [];
  const text = textOf(p);
  const widthsOf = ({ chars }) =>
    new Map(chars.map(([at, rects]) => [at, rects[0]?.[2] ?? 0]));
  const [own, theirs] = [widthsOf(ours), widthsOf(chrome)];
  const isMoved = ({ from, to }) => {
    const spaces = to - text.slice(0, to).replace(/[ \t]+$/, '').length;
    if (!spaces || !/^\p{scx=Arab}{2}/u.test(text.slice(from - 1)))
      return false;
    if (numbers(from, to).every((at) => near(own.get(at), theirs.get(at), 2)))
      return false;
    return numbers(from, to - 2 * spaces + 1).some((start) => {
      const seen = [
        ...numbers(from, start),
        ...numbers(start + spaces, to),
        ...numbers(start, start + spaces),
      ];
      return seen.every((at, i) => near(own.get(at), theirs.get(from + i), 2));
    });
  };
  return ours.lines.filter(isMoved);
}

const numbers = (from, to) =>
  Array.from({ length: Math.max(to - from, 0) }, (_, i) => from + i);

function differentLetter(p, ours, chrome, { sameRect, sameRects }, isMoved) {
  const own = new Map(ours.chars);
  // What was cut off still has rectangles in Chrome, and a text that ends with three dots has two for the same letter.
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
    const seen = all.filter(
      (rect, i) =>
        isSeen(rect) && !all.slice(0, i).some((other) => sameRect(other, rect))
    );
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
  for (const [, piece] of ours.cuts) {
    if (!piece || has(cuts, piece)) continue;
    // Without a letter that was cut off, only the whole text is there.
    const isWhole = !cuts.some((rect) => near(rect[1], piece[1], 400));
    if (!isWhole || !has(chrome.wholes, piece))
      return { what: 'cut', mine: piece, all: cuts };
  }
  if (cuts.length > ours.cuts.length)
    return { what: 'cut', mine: ours.cuts, all: cuts };
}

function differentAnswer(p, ours, chrome, { sameRects }) {
  for (const [k, question] of (p.questions ?? []).entries()) {
    const [mine, all] = [ours.answers[k], chrome.answers[k]];
    // Chrome looks elsewhere in the page for a point outside of the paragraph.
    if (all === null) continue;
    const isSame = question.point
      ? mine === all
      : question.moves
        ? mine.join() === all.join()
        : sameRects(mine, all);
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
