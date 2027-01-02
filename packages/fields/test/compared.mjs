// Plays random sessions in Chrome and in ours, each until both differ.
import { openChrome } from './chrome.mjs';
import { player } from './ours.mjs';
import { randomSession } from './sessions.mjs';

/** Built before the first test begins: on a small Mac, this can wait for the builds of others. */
const playOurs = player();

const LINE_FEEDS = /\n/g;
const lines = (text) => text.match(LINE_FEEDS)?.length ?? 0;
const EMOJI = /\p{Emoji_Presentation}/u;
/** Letters and pictures that our fonts don't have. */
const BORROWED = /[\u1100-\u11ff\u2300-\u27bf\u2e80-\udfff]/;

/** The text that Chrome itself had before its last undo that wasn't done again. */
function textBeforeUndo({ before, seen }) {
  const undone = [];
  before.forEach((step, i) => {
    if (!seen[i + 1]?.hasChanged) return;
    const name = nameOf(step);
    if (name === 'Meta+z') undone.push(seen[i].text);
    else if (name === 'Meta+Shift+z') undone.pop();
    else undone.length = 0;
  });
  return undone.at(-1);
}
/** The place of the last step that one of these names fits. */
const lastOf = (before, names) =>
  before.findLastIndex((step) => names.test(nameOf(step)));
/** Whether somebody put line feeds in with a step, by what the field held before every step. */
const addsLines = (seen, at) =>
  seen[at + 1].hasChanged && lines(seen[at + 1].text) > lines(seen[at].text);
const UP_OR_DOWN = /^(Shift\+)?Arrow(Up|Down)$/;
/** The keys that delete more than one letter at once. */
const DELETES_MORE =
  /^(Alt\+(Backspace|Delete)|Meta\+(Backspace|x)|Control\+k)$/;
/** Burmese and Khmer, where several letters are drawn as one. */
const STACKED = /^[\p{Script=Khmer}\p{Script=Myanmar}]{1,4}$/u;
/** The signs that put the next letter of Burmese or Khmer below the last one. */
const PUTS_BELOW = /[\u1039\u17d2]/;
const characters = new Intl.Segmenter('en', { granularity: 'grapheme' });
/** Whether a place is in the middle of a character, such as an emoji. */
const isInside = (text, at) =>
  at > 0 &&
  at < text.length &&
  characters.segment(text).containing(at).index !== at;

/**
 * What Chrome does differently, each with a reason not to do the same. `is` is asked about the first step that differs. It
 * gets what `differenceOf` makes of that.
 *
 * Chrome keeps every line of a field as a text of its own, and some of what it remembers is a place in one of these.
 */
const KNOWN = [
  {
    name: 'Chrome does something again, and another text is there than before the undo, or the cursor is behind its end',
    is: (found) =>
      found.name === 'Meta+Shift+z' &&
      (found.theirs.text !== textBeforeUndo(found) ||
        found.theirs.to > found.theirs.text.length),
  },
  {
    name: 'Chrome leaves something there when it undoes, such as a line feed that was pasted or typed into an empty field',
    is: ({ name, seen, was, theirs, ours }) => {
      const hasBeen = (text) => seen.some((one) => one.text === text);
      if (name !== 'Meta+z' || !hasBeen(ours.text)) return false;
      const isSame = theirs.hasChanged && theirs.text === was.text;
      const isLost = theirs.text === '' && was.text.startsWith('\n');
      const isBetween = theirs.from === ours.from && theirs.to === ours.to;
      const hasMore = lines(theirs.text) === lines(ours.text) + 1;
      return (
        isSame || isLost || !hasBeen(theirs.text) || (isBetween && hasMore)
      );
    },
  },
  {
    name: 'Chrome finds no word before the start of a line',
    is: ({ name, was, theirs }) =>
      /^(Control\+)?Alt\+(Shift\+)?(ArrowLeft|b)$/.test(name) &&
      [was.from, was.to].some(
        (at) =>
          was.text[at - 1] === '\n' &&
          theirs.from === at &&
          (theirs.to === at || theirs.to === was.to)
      ),
  },
  {
    name: 'Chrome moves an end that a program has put into the middle of a character',
    is: ({ was }) => isInside(was.text, was.from) || isInside(was.text, was.to),
  },
  {
    name: 'Chrome needs two steps for a syllable of Burmese or Khmer in which a letter stands below another',
    is: ({ differs, was, theirs }) => {
      // Where the cursor is, or the end of what a key has deleted, in the text before the step.
      const gone = was.text.length - theirs.text.length;
      const places = gone > 0 ? [theirs.to + gone] : [theirs.from, theirs.to];
      return (
        differs.some((k) => ['text', 'from', 'to'].includes(k)) &&
        places.some((at) => PUTS_BELOW.test(was.text[at - 1]))
      );
    },
  },
  {
    name: 'Chrome puts the cursor too early into a syllable of Burmese or Khmer, because it counts letters that have several signs',
    is: ({ step, was, theirs, ours }) => {
      if (!['press', 'drag', 'release'].includes(step.kind)) return false;
      const between = (a, b) => was.text.slice(Math.min(a, b), Math.max(a, b));
      const apart = [
        between(theirs.from, ours.from),
        between(theirs.to, ours.to),
      ].filter(Boolean);
      return apart.length > 0 && apart.every((text) => STACKED.test(text));
    },
  },
  {
    name: 'Chrome has other widths for some pictures, such as emoji, where the letters are small',
    is: ({ session, differs, was }) =>
      !session.isLong && differs.join() === 'left' && BORROWED.test(was.text),
  },
  {
    name: 'Chrome moves the cursor by the length of a text from an input method that has no room',
    is: ({ step, session, was }) =>
      session.most !== null &&
      was.text.length + 1 >= session.most &&
      (step.kind === 'commit' || (step.kind === 'write' && !step.isTyped)),
  },
  {
    name: 'Chrome finds other words beside emoji, and has other widths for some of them',
    is: ({ step, was }) =>
      EMOJI.test(was.text) && ['press', 'drag'].includes(step.kind),
  },
  {
    name: 'Chrome selects something else after undoing a line feed, because it counts from another line',
    is: ({ name, differs, before, seen, ours }) => {
      if (name !== 'Meta+z' || differs.some((k) => !PLACES.includes(k)))
        return false;
      // The step that is undone began with the text that is there again.
      const start = seen.findLastIndex(({ text }) => text === ours.text);
      const counts = seen.slice(start).map(({ text }) => lines(text));
      return (
        new Set(counts).size > 1 ||
        before.slice(start).some(({ key }) => key === 'Enter')
      );
    },
  },
  {
    name: 'Chrome selects only a part of what it brings back in a line where pasted text meets older text',
    is: ({ name, differs, before, seen }) =>
      name === 'Meta+z' &&
      differs.every((k) => PLACES.includes(k)) &&
      before.some(({ key }, at) => key !== 'Enter' && addsLines(seen, at)),
  },
  {
    name: 'Chrome remembers a place in the line although a line feed was put in there',
    is: ({ name, differs, before, seen }) => {
      if (!UP_OR_DOWN.test(name) || differs.some((k) => !PLACES.includes(k)))
        return false;
      const moves = [...before.entries()].filter(
        ([at]) =>
          seen[at + 1].from !== seen[at].from || seen[at + 1].to !== seen[at].to
      );
      const isVertical = (move) => move && UP_OR_DOWN.test(nameOf(move[1]));
      const last = moves.findLastIndex((move) => !isVertical(move));
      return (
        last > 0 &&
        addsLines(seen, moves[last][0]) &&
        isVertical(moves[last - 1])
      );
    },
  },
  {
    name: 'Chrome keeps a line in sight when a program sets a text, if it has set a shorter one before or the last line feed went away',
    is: ({ step, differs, before, seen, was }) =>
      step.kind === 'set' &&
      differs.join() === 'top' &&
      (before.some(({ kind }) => kind === 'set') ||
        (seen.some(({ text }) => text.endsWith('\n')) &&
          !was.text.endsWith('\n'))),
  },
  {
    name: 'Chrome tells of a change by Backspace that has changed nothing',
    is: ({ name, differs, was, theirs }) =>
      name.endsWith('Backspace') &&
      differs.join() === 'hasChanged' &&
      theirs.text === was.text,
  },
  {
    name: 'Chrome goes on in its own way from several clicks with Shift',
    is: ({ step, before }) => {
      if (step.kind !== 'drag') return false;
      const press = before.findLast(({ kind }) => kind === 'press');
      return press.extends && press.clicks > 1;
    },
  },
  {
    name: 'Chrome loses the first key for what the mouse has selected, if it was pressed where somebody had scrolled to',
    is: ({ step, name, before, was, theirs }) =>
      (step.isTyped || /Backspace|Delete$/.test(name)) &&
      before.at(-1).kind === 'release' &&
      was.to > was.from &&
      theirs.text === was.text &&
      theirs.from === was.from &&
      theirs.to === was.from,
  },
  {
    name: 'Chrome selects what an input method had written before, once somebody has emptied the field and goes back',
    is: ({ session, name, differs, before, seen }) => {
      const emptied = seen.findIndex(
        ({ text, hasChanged }) => text === '' && hasChanged
      );
      return (
        name === 'Meta+z' &&
        session.isLong &&
        differs.join() === 'to' &&
        emptied > 0 &&
        before.slice(emptied).some(({ kind }) => kind === 'mark')
      );
    },
  },
  {
    name: 'Chrome begins to select anew after a press with Shift where a page up has put the cursor, which is before the text',
    is: ({ step, before, seen }) => {
      if (step.kind !== 'drag') return false;
      const at = before.findLastIndex(({ kind }) => kind === 'press');
      const pageUp = lastOf(before.slice(0, at), /PageUp$/);
      return (
        before[at].extends &&
        pageUp >= 0 &&
        seen.slice(pageUp + 1).every(({ from }) => from === 0)
      );
    },
  },
  {
    name: 'Chrome keeps another line where it was while the text changes',
    is: ({ name, session, differs, theirs, ours }) =>
      theirs.hasChanged &&
      differs.every((k) => k === 'left' || k === 'top') &&
      // After these, it does so even if the cursor gets out of sight.
      (name.endsWith('z') ||
        (session.isLong && DELETES_MORE.test(name)) ||
        isShown(session, theirs, ours.cursor)),
  },
];

const PLACES = ['from', 'to', 'way', 'left', 'top'];
/** Whether the cursor is in sight as far as Chrome has scrolled. Only ours tells where its cursor is. */
function isShown({ over, under, width, height }, { left, top }, cursor) {
  const [start, above, end, below] = cursor;
  const isBetween = (from, to, size) => from >= -0.5 && to <= size + 0.5;
  return (
    isBetween(start - left, end - left, width) &&
    isBetween(above + over - top, below + over - top, over + height + under)
  );
}

const HELD = ['text', 'from', 'to', 'way', 'left', 'top'];
/** Scrolling can be a pixel of the screen apart, because both round something else. */
const isNear = (a, b) =>
  a === b || (typeof a === 'number' && Math.abs(a - b) <= 0.5);
/** Which of what two fields hold, and what their program heard, is different. */
const differing = (theirs, ours) =>
  [...HELD, 'hasChanged', 'hasSelected'].filter((name) =>
    name === 'left' || name === 'top'
      ? !isNear(theirs[name], ours[name])
      : theirs[name] !== ours[name]
  );

/**
 * What the two fields do differently with the last step that Chrome has played of a session, or nothing. `theirs` and `ours`
 * is what the fields held after each step.
 */
export function differenceOf(session, theirs, ours) {
  const at = theirs.length - 1;
  const differs = differing(theirs[at], ours[at]);
  if (differs.length === 0) return;
  const { text, steps } = session;
  const start = { text, from: text.length, to: text.length, left: 0, top: 0 };
  // What Chrome's field held before each step.
  const seen = [start, ...theirs.slice(0, at)];
  const found = {
    session,
    at,
    step: steps[at],
    name: nameOf(steps[at]),
    before: steps.slice(0, at),
    seen,
    was: seen[at],
    theirs: theirs[at],
    ours: ours[at],
    differs,
  };
  return { ...found, known: KNOWN.find(({ is }) => is(found))?.name };
}

export const nameOf = ({ kind, key, ctrl, alt, meta, shift }) =>
  kind === 'key'
    ? [ctrl && 'Control', alt && 'Alt', meta && 'Meta', shift && 'Shift', key]
        .filter(Boolean)
        .join('+')
    : kind;

/**
 * Plays a session for every seed, two at a time. Gives how many steps were the same, and every difference with the steps that
 * led to it.
 */
export async function compare(
  seeds,
  { length = 40, atOnce = 2, scripts } = {}
) {
  const sessions = seeds.map((seed) => randomSession(seed, length, scripts));
  const ours = playOurs(sessions);
  const found = { sessions: 0, steps: 0, differences: [] };
  const waiting = [...sessions.entries()];
  const work = async () => {
    const chrome = await openChrome();
    try {
      const page = await chrome.open();
      while (waiting.length > 0) {
        const [n, session] = waiting.shift();
        const theirs = await page.play(
          session,
          (seen, i) => differing(seen, ours[n][i]).length === 0
        );
        const difference = differenceOf(session, theirs, ours[n]);
        found.sessions++;
        found.steps += theirs.length - (difference ? 1 : 0);
        if (difference) found.differences.push(difference);
      }
    } finally {
      await chrome.close();
    }
  };
  await Promise.all(Array.from({ length: atOnce }, work));
  return found;
}
