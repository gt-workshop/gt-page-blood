// Plays sessions in Chrome and in our window, each until both differ.
import { compareCopied } from '../../../../tools/compare/native/copied.mjs';
import { differ } from '../../../../tools/compare/picture.mjs';
import { openChrome } from './chrome.mjs';
import { player } from './ours.mjs';

/** Places can be a part of a pixel apart, because both round something else. */
const NEAR = 0.51;
/** Round edges are smoothed in another way in Chrome, by so much of 255 at most. */
const SMOOTHED = 24;
/**
 * Both programs are built before the first test begins, the one for Chrome in chrome.mjs. A Mac with little memory builds one
 * at a time, and a test that waits for its turn would look like one that hangs.
 */
const playOurs = player();

/**
 * What is different between two looks at the same step, as a list of sentences. `near` says how far places can be apart, where
 * a session allows more than usual.
 */
export function differences(theirs, ours, step, near = NEAR) {
  const out = [];
  const say = (what, a, b) => {
    if (JSON.stringify(a) !== JSON.stringify(b))
      out.push(
        `${what}: ${JSON.stringify(a)} in Chrome, ${JSON.stringify(b)} here`
      );
  };
  if (step.action === 'Copy') {
    if (theirs.copied !== null) say('copied', theirs.copied, ours.copied);
    return out;
  }
  say('focus', theirs.focus, ours.focus);
  say('focus-visible', theirs.isShown, ours.isShown);
  say('wrong', theirs.wrong, ours.wrong);
  say('open', theirs.open, ours.open);
  say('log', heard(theirs.log, step), heard(ours.log, step));
  say('fields', theirs.fields, ours.fields);
  if (theirs.selected !== null) say('selected', theirs.selected, ours.selected);
  if (step.isMoving) return out;
  for (const kind of ['places', 'scrolled']) {
    const all = new Map(ours[kind].map((one) => [one.id, one]));
    for (const one of theirs[kind]) {
      const other = all.get(one.id);
      all.delete(one.id);
      // Nobody sees where something without a height is.
      if (other && one.h === 0 && other.h === 0) continue;
      if (
        !other ||
        ['x', 'y', 'w', 'h'].some((n) => Math.abs(one[n] - other[n]) > near)
      )
        out.push(
          `${kind} of ${one.id}: ${placeOf(one)} in Chrome, ${placeOf(other)} here`
        );
    }
    for (const one of all.values())
      out.push(`${kind} of ${one.id}: nothing in Chrome, ${placeOf(one)} here`);
  }
  const seen = theirs.picture && differ(theirs.picture, ours.picture);
  if (seen && (seen.sizes || seen.most > SMOOTHED)) {
    const { left, top, right, bottom } = seen.box;
    out.push(
      `picture: ${seen.clear} pixels from ${left} ${top} to ${right} ${bottom}, by ${seen.most} of 255 at most`
    );
  }
  return out;
}
const scrolls = (line) => / Scroll /.test(line);
/**
 * What somebody hears after a step. Chrome can say twice in a row how far something is scrolled, and ours once. It says so with
 * its next picture, which on a busy computer comes before a button goes up that went down in the same step. While a finger
 * scrolls, both say it as often as they paint. For a movement, and for a menu that a finger asks for, Chrome has a number that
 * stands for no button.
 */
const heard = (log, step) =>
  log
    .filter((line, i) => !scrolls(line) || line !== log[i - 1])
    .filter((line) => step.kind !== 'touch' || !scrolls(line))
    .map((line) => line.replace(/^(\S+ \w+) -1 /, '$1 0 '))
    .toSorted((a, b) => (step.what === 'press' ? scrolls(a) - scrolls(b) : 0));
const placeOf = (one) =>
  one ? `${one.x} ${one.y} ${one.w} x ${one.h}` : 'nothing';

/**
 * Where whoever pastes what was copied as HTML gets something else. Chrome copies whole addresses, and a window has none of its
 * own. A page says to a dialog with an attribute where it begins, which means nothing elsewhere.
 */
const compareMarkup = (theirs, ours, open) =>
  compareCopied(
    { 'text/html': theirs.markup?.replaceAll(' autofocus=""', '') },
    {
      'text/html': ours.markup?.replaceAll(
        ' href="#',
        ' href="http://localhost/#'
      ),
    },
    open
  );

/** What a step is, in a few words. */
export function nameOf(step) {
  const held = ['ctrl', 'alt', 'meta', 'shift'].filter((name) => step[name]);
  switch (step.kind) {
    case 'key':
      return `${[...held, step.key].join('+')}${step.phase === 'press' ? '' : ` ${step.phase}`}`;
    case 'mouse':
      return `${[...held, step.what].join('+')} ${step.at} ${step.x} ${step.y}${step.button ? ` button ${step.button}` : ''}${step.clicks > 1 ? ` click ${step.clicks}` : ''}`;
    case 'touch':
      return `finger ${step.what} ${step.at} ${step.x} ${step.y} after ${step.ms} ms`;
    case 'show':
      return `show ${step.lines.length}`;
    case 'edit':
      return step.action;
    case 'ask':
      return `ask ${JSON.stringify(step.want)}`;
    case 'swap':
      return `show ${step.lines.length} and ask ${JSON.stringify(step.want)}`;
    default:
      return JSON.stringify(step);
  }
}

/**
 * Plays every session, and gives how many steps were the same and the first difference of each. `isKnown` says whether we
 * know a difference already, from its sentence, the step, and what Chrome shows after that step and before it. The session
 * ends there as well, because all that follows can come from it.
 */
export async function compare(
  sessions,
  { atOnce = 4, isKnown = () => false } = {}
) {
  const ours = playOurs(sessions);
  const found = { sessions: 0, steps: 0, differences: [] };
  const waiting = [...sessions.entries()];
  const chrome = await openChrome({
    bars: sessions.some((one) => one.bars),
    fingers: sessions.some((one) => one.fingers),
    pixels: sessions[0].pixels,
  });
  const work = async () => {
    const page = await chrome.open();
    while (waiting.length > 0) {
      const [n, session] = waiting.shift();
      let different = [];
      let before;
      const theirs = await page.play(session, async (seen, i) => {
        const step = session.steps[i];
        // By now Chrome has gone on with this by itself.
        if (step.goesOn) return true;
        // Where nothing is a stop, Tab stays in Chrome's own toolbar, and an app has none.
        if (seen.isOut && seen.focus === '') return false;
        const all = differences(seen, ours[n][i], step, session.near);
        if (step.action === 'Copy' && seen.copied)
          all.push(...(await compareMarkup(seen, ours[n][i], chrome.blank)));
        different = all.filter((what) => !isKnown(what, step, seen, before));
        before = seen;
        return all.length === 0;
      });
      found.sessions++;
      found.steps += theirs.length;
      if (different.length === 0) continue;
      found.steps--;
      const at = theirs.length - 1;
      found.differences.push({
        ...{ n, session, at, different },
        theirs: theirs[at],
        ours: ours[n][at],
      });
    }
  };
  try {
    await Promise.all(Array.from({ length: atOnce }, work));
  } finally {
    await chrome.close();
  }
  return found;
}

/** Says what is different, with the steps that led there. */
export const report = ({ n, session, at, different }) =>
  [
    `session ${session.name ?? n}, step ${at}: ${nameOf(session.steps[at])}`,
    ...different.map((what) => `  ${what}`),
    `  after ${session.steps.slice(0, at).map(nameOf).join(', ')}`,
  ].join('\n');
