// A mistake of Chrome that ours doesn't have: it draws the last letter of an Arabic word behind the word, so that لفة looks like ةلف.
//
// That happens when a line starts with the rest of a broken word and ends with a space before text in the other direction. Chrome
// has then measured the line in two parts. It counts them from the left although they are read from the right, and so takes the
// space for a letter of the word. When the space isn't kept at the end of a line, the letter goes with it: لف. If only one
// letter is left then, it has the form that it has alone.
import { textOf } from './ours.mjs';

const BROKEN_WORD = /^\p{scx=Arab}{2}/u;
const numbers = (from, to) =>
  Array.from({ length: Math.max(to - from, 0) }, (_, i) => from + i);
const widthsOf = ({ chars }) =>
  new Map(chars.map(([at, rects]) => [at, rects[0]?.[2] ?? 0]));

/** The lines whose letters are exactly as wide in Chrome as this mistake makes them. */
export function linesWithMovedSpace(p, ours, chrome, near) {
  if (p.rules.rtl) return [];
  const text = textOf(p);
  const [own, theirs] = [widthsOf(ours), widthsOf(chrome)];
  return ours.lines.filter(({ from, to }) => {
    const end = text.slice(0, to).replace(/[ \t]+$/, '').length;
    if (end === to || !BROKEN_WORD.test(text.slice(from - 1))) return false;
    if (numbers(from, to).every((at) => near(own.get(at), theirs.get(at), 2)))
      return false;
    const isKept = own.get(end) > 0;
    const isAlone = end - from === 2;
    /** Whether Chrome shows the letter `at` in the place of the one at `place`. */
    const isSeen = (at, place) => {
      const width = theirs.get(place);
      if (isKept) return near(own.get(at), width, 2);
      return place >= end
        ? width === 0
        : at >= end || isAlone
          ? width > 0
          : near(own.get(at), width, 2);
    };
    // Nobody knows where the two parts start, so all places are tried.
    return numbers(from, end).some((start) =>
      numbers(start + 1, end + 1).some((second) =>
        [
          ...numbers(from, start),
          ...numbers(second, to),
          ...numbers(start, second),
        ].every((at, i) => isSeen(at, from + i))
      )
    );
  });
}
